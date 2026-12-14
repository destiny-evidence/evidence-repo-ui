import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildVocabularyData,
  displayVocabularyUrl,
  fetchVocabulary,
  getCachedVocabulary,
  publishedVocabularyId,
  schemeDisplayDescription,
  _resetVocabularyCache,
} from "@/services/vocabulary/vocabularyService";

const SAMPLE_VOCABULARY = {
  "@context": {
    skos: "http://www.w3.org/2004/02/skos/core#",
    esea: "https://vocab.esea.education/",
  },
  "@graph": [
    {
      "@id": "https://vocab.esea.education/DocumentTypeScheme/C00008",
      "@type": ["skos:Concept", "esea:DocumentTypeConcept"],
      "skos:prefLabel": "Journal Article",
      "skos:inScheme": { "@id": "esea:DocumentTypeScheme" },
    },
    {
      "@id": "https://vocab.esea.education/EducationLevelScheme/C00002",
      "@type": ["skos:Concept", "esea:EducationLevelConcept"],
      "skos:prefLabel": "Primary Education",
      "skos:inScheme": { "@id": "esea:EducationLevelScheme" },
    },
    {
      "@id": "https://vocab.esea.education/EducationThemeScheme/C00022",
      "@type": ["skos:Concept", "esea:EducationThemeConcept"],
      "skos:prefLabel": "School Organization",
    },
    {
      "@id": "https://vocab.esea.education/EducationThemeScheme/C00074",
      "@type": ["skos:Concept", "esea:EducationThemeConcept"],
      "skos:prefLabel": "Literacy and Reading Interventions",
      "skos:broader": "https://vocab.esea.education/EducationThemeScheme/C00022",
    },
    {
      "@id": "https://vocab.esea.education/EducationThemeScheme/C00075",
      "@type": ["skos:Concept", "esea:EducationThemeConcept"],
      "skos:prefLabel": "Class Size",
      "skos:broader": {
        "@id": "https://vocab.esea.education/EducationThemeScheme/C00022",
      },
    },
    {
      "@id": "esea:DocumentTypeScheme",
      "@type": "skos:ConceptScheme",
      "dct:title": "Document Type",
      "dct:description": "Types of publications.",
      "skos:hasTopConcept": [
        {
          "@id": "https://vocab.esea.education/DocumentTypeScheme/C00008",
        },
      ],
    },
    {
      "@id": "esea:EducationThemeScheme",
      "@type": "skos:ConceptScheme",
      "rdfs:label": "Education Theme Scheme",
      "skos:hasTopConcept": {
        "@id": "https://vocab.esea.education/EducationThemeScheme/C00022",
      },
    },
    {
      "@id": "esea:EducationLevelCodingAnnotation",
      "@type": "owl:Class",
      "rdfs:label": "Education Level Coding Annotation",
    },
  ],
};

describe("publishedVocabularyId", () => {
  it.each([
    "https://vocab.example/published/019d3e6a-04d6-76e9-9f7a-b8b26c1e0976/2.3/vocabulary.jsonld",
    "https://vocab.staging.example/published/019d3e6a-04d6-76e9-9f7a-b8b26c1e0976/0.0.1/vocabulary.ttl",
  ])("returns the published ID of %s", (url) => {
    expect(publishedVocabularyId(url)).toBe(
      "019d3e6a-04d6-76e9-9f7a-b8b26c1e0976",
    );
  });

  it.each([
    "not a url",
    "https://missing.published.segment/vocabulary.jsonld",
    "https://missing.version/published/019d3e6a/vocabulary.jsonld",
    "https://not.vocabulary.file/published/019d3e6a/2.3/context.jsonld",
    "https://published.not.at.root/prefix/published/019d3e6a/2.3/vocabulary.jsonld",
  ])("throws naming %s when it is not a published vocabulary URL", (url) => {
    expect(() => publishedVocabularyId(url)).toThrow(url);
  });
});

describe("displayVocabularyUrl", () => {
  const url = (id: string, version: string, ext = "jsonld") =>
    `https://vocab.example/published/${id}/${version}/vocabulary.${ext}`;

  it.each([
    ["an older version", "1.1", "1.3.0", "configured"],
    ["an older version with fewer parts", "1.3", "1.3.1", "configured"],
    ["the configured version", "1.3.0", "1.3.0", "configured"],
    ["a longer spelling of the configured version", "1.3.0", "1.3", "configured"],
    ["a pre-release of the configured version", "1.3.0-pre2", "1.3.0", "configured"],
    ["a newer version", "1.4.0", "1.3.0", "coded"],
    ["a newer version with a two-digit part", "1.10", "1.9", "coded"],
  ])("displays a coding from %s (%s against %s) with the %s version", (_, coded, configured, shows) => {
    const codedUrl = url("esea-id", coded, "ttl");
    const configuredUrl = url("esea-id", configured);
    expect(displayVocabularyUrl(codedUrl, configuredUrl)).toBe(
      shows === "configured" ? configuredUrl : codedUrl,
    );
  });

  it("displays a coding from a different vocabulary with its own", () => {
    const other = url("other-id", "2.0", "ttl");
    expect(displayVocabularyUrl(other, url("esea-id", "1.3.0"))).toBe(other);
  });
});

describe("buildVocabularyData", () => {
  it("extracts labels for skos:Concept entries only", () => {
    const { labels } = buildVocabularyData(SAMPLE_VOCABULARY);

    expect(labels.get("https://vocab.esea.education/DocumentTypeScheme/C00008")).toBe(
      "Journal Article",
    );
    expect(labels.get("https://vocab.esea.education/EducationLevelScheme/C00002")).toBe(
      "Primary Education",
    );

    // ConceptScheme and owl:Class should not be included
    expect(labels.has("esea:DocumentTypeScheme")).toBe(false);
    expect(labels.has("esea:EducationLevelCodingAnnotation")).toBe(false);
  });

  it("extracts broader relationships between concepts", () => {
    const { broader } = buildVocabularyData(SAMPLE_VOCABULARY);

    expect(
      broader.get("https://vocab.esea.education/EducationThemeScheme/C00074"),
    ).toBe("https://vocab.esea.education/EducationThemeScheme/C00022");

    // Concepts without broader are not in the map
    expect(
      broader.has("https://vocab.esea.education/DocumentTypeScheme/C00008"),
    ).toBe(false);
  });

  it("handles broader values as objects with @id", () => {
    const { broader } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:child",
          "@type": "skos:Concept",
          "skos:prefLabel": "Child",
          "skos:broader": { "@id": "u:parent" },
        },
      ],
    });
    expect(broader.get("u:child")).toBe("u:parent");
  });

  it("extracts skos:definition for concepts that have it", () => {
    const { definitions } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:journal",
          "@type": "skos:Concept",
          "skos:prefLabel": "Journal Article",
          "skos:definition":
            "Peer-reviewed publication presenting original research or reviews.",
        },
        {
          "@id": "u:book",
          "@type": "skos:Concept",
          "skos:prefLabel": "Book",
        },
      ],
    });
    expect(definitions.get("u:journal")).toBe(
      "Peer-reviewed publication presenting original research or reviews.",
    );
    expect(definitions.has("u:book")).toBe(false);
  });

  it("builds concept schemes with uri, label, and top concepts", () => {
    const { schemes } = buildVocabularyData(SAMPLE_VOCABULARY);

    const docType = schemes.find(
      (s) => s.uri === "https://vocab.esea.education/DocumentTypeScheme",
    );
    expect(docType).toEqual({
      uri: "https://vocab.esea.education/DocumentTypeScheme",
      label: "Document Type",
      description: "Types of publications.",
      topConcepts: [
        {
          uri: "https://vocab.esea.education/DocumentTypeScheme/C00008",
          label: "Journal Article",
        },
      ],
    });

    // Accepts a single (non-array) skos:hasTopConcept and rdfs:label fallback.
    const theme = schemes.find(
      (s) => s.uri === "https://vocab.esea.education/EducationThemeScheme",
    );
    expect(theme?.label).toBe("Education Theme Scheme");
    expect(theme && "description" in theme).toBe(false);
    expect(theme?.topConcepts[0]?.uri).toBe(
      "https://vocab.esea.education/EducationThemeScheme/C00022",
    );
  });

  it("skips ConceptScheme entries with no title", () => {
    const { schemes } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:scheme",
          "@type": "skos:ConceptScheme",
        },
      ],
    });
    expect(schemes).toEqual([]);
  });

  it("nests narrower concepts under their broader parent, alphabetized", () => {
    const { schemes } = buildVocabularyData(SAMPLE_VOCABULARY);
    const theme = schemes.find(
      (s) => s.uri === "https://vocab.esea.education/EducationThemeScheme",
    );
    const top = theme?.topConcepts[0];

    expect(top?.uri).toBe(
      "https://vocab.esea.education/EducationThemeScheme/C00022",
    );
    // Source order is C00074 then C00075; the build sorts siblings by label, so
    // "Class Size" leads "Literacy and Reading Interventions".
    expect(top?.narrower).toEqual([
      {
        uri: "https://vocab.esea.education/EducationThemeScheme/C00075",
        label: "Class Size",
      },
      {
        uri: "https://vocab.esea.education/EducationThemeScheme/C00074",
        label: "Literacy and Reading Interventions",
      },
    ]);
  });

  it("orders siblings alpha-numerically (e.g. age ranges, not lexically)", () => {
    const ages = ["21+ years", "9–14 years", "0–8 years", "15–20 years"];
    const { schemes } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:targetPopulation",
          "@type": "skos:ConceptScheme",
          "dct:title": "Target Population",
          "skos:hasTopConcept": ages.map((_, i) => ({ "@id": `u:age${i}` })),
        },
        ...ages.map((label, i) => ({
          "@id": `u:age${i}`,
          "@type": "skos:Concept",
          "skos:prefLabel": label,
        })),
      ],
    });
    expect(schemes[0]?.topConcepts.map((c) => c.label)).toEqual([
      "0–8 years",
      "9–14 years",
      "15–20 years",
      "21+ years",
    ]);
  });

  it('strips the "Z_" sort prefix from labels but keeps it sorting last', () => {
    // The published vocabulary prefixes catch-all concepts with "Z_" purely to
    // pin them below their siblings. Stripping must not resurface them mid-list.
    const designs = [
      "Z_Other study design",
      "Qualitative designs",
      "Mixed-methods",
    ];
    const { schemes, labels } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:methods",
          "@type": "skos:ConceptScheme",
          "dct:title": "Methods",
          "skos:hasTopConcept": { "@id": "u:primary" },
        },
        {
          "@id": "u:primary",
          "@type": "skos:Concept",
          "skos:prefLabel": "1. Primary research",
        },
        ...designs.map((label, i) => ({
          "@id": `u:design${i}`,
          "@type": "skos:Concept",
          "skos:prefLabel": label,
          "skos:broader": "u:primary",
        })),
      ],
    });

    expect(
      schemes[0]?.topConcepts[0]?.narrower?.map((c) => c.label),
    ).toEqual(["Mixed-methods", "Qualitative designs", "Other study design"]);
    expect(labels.get("u:design0")).toBe("Other study design");
  });

  it('strips the "Z_" sort prefix from top concepts too', () => {
    const { schemes, labels } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:weather",
          "@type": "skos:ConceptScheme",
          "dct:title": "Extreme Weather",
          "skos:hasTopConcept": [{ "@id": "u:unspec" }, { "@id": "u:flood" }],
        },
        {
          "@id": "u:unspec",
          "@type": "skos:Concept",
          "skos:prefLabel": "Z_(Unspecified) extreme weather events",
        },
        {
          "@id": "u:flood",
          "@type": "skos:Concept",
          "skos:prefLabel": "Flooding",
        },
      ],
    });

    expect(schemes[0]?.topConcepts.map((c) => c.label)).toEqual([
      "Flooding",
      "(Unspecified) extreme weather events",
    ]);
    expect(labels.get("u:unspec")).toBe(
      "(Unspecified) extreme weather events",
    );
  });

  it("leaves labels that merely contain Z_ or start with Z alone", () => {
    const { labels } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:cobenefits",
          "@type": "skos:Concept",
          "skos:prefLabel": "Co-Benefits",
        },
        {
          "@id": "u:zoonoses",
          "@type": "skos:Concept",
          "skos:prefLabel": "Zoonotic diseases",
        },
        {
          "@id": "u:inner",
          "@type": "skos:Concept",
          "skos:prefLabel": "Study Z_design",
        },
      ],
    });
    expect(labels.get("u:cobenefits")).toBe("Co-Benefits");
    expect(labels.get("u:zoonoses")).toBe("Zoonotic diseases");
    expect(labels.get("u:inner")).toBe("Study Z_design");
  });

  it("attaches skos:definition to concepts that have one", () => {
    const { schemes } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:scheme",
          "@type": "skos:ConceptScheme",
          "dct:title": "Scheme",
          "skos:hasTopConcept": { "@id": "u:journal" },
        },
        {
          "@id": "u:journal",
          "@type": "skos:Concept",
          "skos:prefLabel": "Journal Article",
          "skos:definition": "Peer-reviewed publication.",
        },
      ],
    });
    expect(schemes[0]?.topConcepts[0]).toEqual({
      uri: "u:journal",
      label: "Journal Article",
      definition: "Peer-reviewed publication.",
    });
  });

  it("attaches skos:altLabel to concepts, whether one label or several", () => {
    const { schemes } = buildVocabularyData({
      "@graph": [
        {
          "@id": "u:scheme",
          "@type": "skos:ConceptScheme",
          "dct:title": "Scheme",
          "skos:hasTopConcept": [{ "@id": "u:tutoring" }, { "@id": "u:mixed" }],
        },
        {
          "@id": "u:tutoring",
          "@type": "skos:Concept",
          "skos:prefLabel": "Peer tutoring",
          "skos:altLabel": "Peer mentoring",
        },
        {
          "@id": "u:mixed",
          "@type": "skos:Concept",
          "skos:prefLabel": "Mixed methods",
          "skos:altLabel": ["Multi-method study", "Combined designs"],
        },
      ],
    });
    expect(schemes[0]?.topConcepts).toEqual([
      {
        uri: "u:mixed",
        label: "Mixed methods",
        altLabels: ["Multi-method study", "Combined designs"],
      },
      { uri: "u:tutoring", label: "Peer tutoring", altLabels: ["Peer mentoring"] },
    ]);
  });

  it("maps each concept to its scheme via skos:inScheme", () => {
    const { inScheme } = buildVocabularyData(SAMPLE_VOCABULARY);

    expect(
      inScheme.get("https://vocab.esea.education/DocumentTypeScheme/C00008"),
    ).toBe("https://vocab.esea.education/DocumentTypeScheme");

    // Concepts with no skos:inScheme are absent (C00022 is a top concept but
    // carries no inScheme of its own).
    expect(
      inScheme.has("https://vocab.esea.education/EducationThemeScheme/C00022"),
    ).toBe(false);
  });

  it("reads skos:inScheme directly, even for a concept absent from any scheme tree", () => {
    // C00002 has skos:inScheme but no scheme tree entry; derive-from-tree would lose it.
    const { inScheme, schemes } = buildVocabularyData(SAMPLE_VOCABULARY);

    expect(
      inScheme.get("https://vocab.esea.education/EducationLevelScheme/C00002"),
    ).toBe("https://vocab.esea.education/EducationLevelScheme");
    expect(schemes.some((s) => s.uri === "esea:EducationLevelScheme")).toBe(false);
  });
});

describe("fetchVocabulary", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches and parses vocabulary into labels and broader maps", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_VOCABULARY), {
        status: 200,
        headers: { "Content-Type": "application/ld+json" },
      }),
    );

    const { labels, broader } = await fetchVocabulary("https://vocab.example.org/v1");

    expect(fetch).toHaveBeenCalledWith("https://vocab.example.org/v1.jsonld");
    expect(labels.get("https://vocab.esea.education/DocumentTypeScheme/C00008")).toBe(
      "Journal Article",
    );
    expect(
      broader.get("https://vocab.esea.education/EducationThemeScheme/C00074"),
    ).toBe("https://vocab.esea.education/EducationThemeScheme/C00022");
  });

  it("normalizes non-jsonld URLs to .jsonld", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_VOCABULARY), { status: 200 }),
    );

    await fetchVocabulary("https://vocab.example.org/v1.ttl");

    expect(fetch).toHaveBeenCalledWith("https://vocab.example.org/v1.jsonld");
  });

  it("throws on fetch failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Not found", { status: 404 }),
    );

    await expect(fetchVocabulary("https://vocab.example.org/v1")).rejects.toThrow(
      "Failed to fetch vocabulary: 404",
    );
  });
});

describe("getCachedVocabulary", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    _resetVocabularyCache();
  });

  it("deduplicates concurrent requests for the same URL", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_VOCABULARY), { status: 200 }),
    );

    const [a, b] = await Promise.all([
      getCachedVocabulary("https://vocab.example.org/v2"),
      getCachedVocabulary("https://vocab.example.org/v2"),
    ]);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });
});

describe("schemeDisplayDescription", () => {
  it("leaves short and missing descriptions unchanged", () => {
    expect(schemeDisplayDescription(undefined)).toBeUndefined();
    expect(schemeDisplayDescription("Types of publications.")).toBe(
      "Types of publications.",
    );
    const exact = "a".repeat(200);
    expect(schemeDisplayDescription(exact)).toBe(exact);
  });

  it("cuts long descriptions at a word boundary with an ellipsis", () => {
    const long = `${"word ".repeat(39)}wording, and more after the limit.`;
    const result = schemeDisplayDescription(long)!;
    expect(result.endsWith("word…")).toBe(true);
    expect(result.length).toBeLessThanOrEqual(201);
  });

  it("drops trailing punctuation before the ellipsis", () => {
    const long = `${"x".repeat(190)} end. Overflowing text past the limit.`;
    expect(schemeDisplayDescription(long)).toBe(`${"x".repeat(190)} end…`);
  });

  it("hard-cuts a description with no spaces", () => {
    const result = schemeDisplayDescription("W".repeat(300))!;
    expect(result).toBe(`${"W".repeat(200)}…`);
  });
});
