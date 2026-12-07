import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Community } from "@/types/models";
import { makeReference, rawEnh } from "../fixtures";

// Single source for the required variables: the stub, the missing-variable
// cases, and the URL assertions all derive from these entries.
const ENV = {
  VITE_ESEA_VOCABULARY_URL:
    "https://vocab.example/published/esea-id/1.0/vocabulary.jsonld",
  VITE_ESEA_CONTEXT_URL: "https://vocab.example/esea-ctx",
  VITE_HPV_VOCABULARY_URL:
    "https://vocab.example/published/hpv-id/1.0/vocabulary.jsonld",
  VITE_HPV_CONTEXT_URL: "https://vocab.example/hpv-ctx",
  VITE_DESTINY_VOCABULARY_URL:
    "https://vocab.example/published/dst-id/1.0/vocabulary.jsonld",
  VITE_DESTINY_CONTEXT_URL: "https://vocab.example/dst-ctx",
  VITE_GPD_VOCABULARY_URL:
    "https://vocab.example/published/gpd-id/1.0/vocabulary.jsonld",
  VITE_GPD_CONTEXT_URL: "https://vocab.example/gpd-ctx",
} as const;

const EXTRA_VOCABULARY_ID_VARS = [
  "VITE_ESEA_EXTRA_VOCABULARY_IDS",
  "VITE_HPV_EXTRA_VOCABULARY_IDS",
  "VITE_DESTINY_EXTRA_VOCABULARY_IDS",
  "VITE_GPD_EXTRA_VOCABULARY_IDS",
] as const;

function stubValidEnv() {
  for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value);
  for (const name of EXTRA_VOCABULARY_ID_VARS) vi.stubEnv(name, "");
}

// communities.ts reads env at module scope, so each case here needs the module
// registry cleared before its dynamic import.
describe("communities env validation", () => {
  beforeEach(() => {
    vi.resetModules();
    stubValidEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(Object.keys(ENV))("throws when %s is missing", async (name) => {
    vi.stubEnv(name, "");
    await expect(import("@/services/communities")).rejects.toThrow(name);
  });

  it.each([
    "VITE_ESEA_VOCABULARY_URL",
    "VITE_HPV_VOCABULARY_URL",
    "VITE_DESTINY_VOCABULARY_URL",
    "VITE_GPD_VOCABULARY_URL",
  ])("throws when %s is not a published vocabulary URL", async (name) => {
    vi.stubEnv(name, "https://vocab.example/vocabulary.jsonld");
    await expect(import("@/services/communities")).rejects.toThrow(
      "https://vocab.example/vocabulary.jsonld",
    );
  });
});

describe("community extra vocabulary IDs", () => {
  beforeEach(() => {
    vi.resetModules();
    stubValidEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { slug: "esea", name: "VITE_ESEA_EXTRA_VOCABULARY_IDS", ownId: "esea-id" },
    { slug: "hpv", name: "VITE_HPV_EXTRA_VOCABULARY_IDS", ownId: "hpv-id" },
    { slug: "destiny", name: "VITE_DESTINY_EXTRA_VOCABULARY_IDS", ownId: "dst-id" },
    { slug: "gpd", name: "VITE_GPD_EXTRA_VOCABULARY_IDS", ownId: "gpd-id" },
  ])("appends $name to $slug's vocabulary IDs", async ({ slug, name, ownId }) => {
    vi.stubEnv(name, " test-a, ,test-b ,");
    const mod = await import("@/services/communities");
    expect(mod.findCommunity(slug)?.vocabularyIds).toEqual([
      ownId,
      "test-a",
      "test-b",
    ]);
  });

  it("uses only the vocabulary URL's ID when no extras are set", async () => {
    const mod = await import("@/services/communities");
    expect(mod.findCommunity("esea")?.vocabularyIds).toEqual(["esea-id"]);
  });
});

describe("community registry", () => {
  let mod: typeof import("@/services/communities");

  beforeAll(async () => {
    vi.resetModules();
    stubValidEnv();
    mod = await import("@/services/communities");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    {
      slug: "esea",
      name: "Education",
      vocabularyUrl: ENV.VITE_ESEA_VOCABULARY_URL,
      vocabularyIds: ["esea-id"],
      contextUrl: ENV.VITE_ESEA_CONTEXT_URL,
      countNoun: "investigations",
      corpusDescriptor: "education research",
    },
    {
      slug: "hpv",
      name: "HPV Vaccine Delivery",
      vocabularyUrl: ENV.VITE_HPV_VOCABULARY_URL,
      vocabularyIds: ["hpv-id"],
      contextUrl: ENV.VITE_HPV_CONTEXT_URL,
      countNoun: "references",
      corpusDescriptor: "HPV vaccine delivery research",
    },
    {
      slug: "destiny",
      name: "DESTINY",
      vocabularyUrl: ENV.VITE_DESTINY_VOCABULARY_URL,
      vocabularyIds: ["dst-id"],
      contextUrl: ENV.VITE_DESTINY_CONTEXT_URL,
      countNoun: "investigations",
      corpusDescriptor: "climate and health research",
    },
    {
      slug: "gpd",
      name: "Global Policing Database",
      vocabularyUrl: ENV.VITE_GPD_VOCABULARY_URL,
      vocabularyIds: ["gpd-id"],
      contextUrl: ENV.VITE_GPD_CONTEXT_URL,
      countNoun: "investigations",
      corpusDescriptor: "policing research",
    },
  ])(
    "resolves $slug with its URLs and copy",
    ({ slug, countNoun, corpusDescriptor, ...identity }) => {
      expect(mod.findCommunity(slug)).toMatchObject({
        ...identity,
        copy: {
          countNoun,
          corpusDescriptor,
          searchPlaceholder: "Search titles and abstracts",
        },
      });
    },
  );

  it("caps DESTINY's landing search a year past the current one", () => {
    expect(mod.findCommunity("destiny")?.searchDefaults).toEqual({
      endYear: new Date().getFullYear() + 1,
    });
  });

  it("seeds no search defaults for the other communities", () => {
    expect(mod.findCommunity("esea")?.searchDefaults).toBeUndefined();
    expect(mod.findCommunity("hpv")?.searchDefaults).toBeUndefined();
  });

  it("resolves a coding institution for ESEA only", () => {
    expect(mod.findCommunity("esea")?.codingInstitution).toBeDefined();
    expect(mod.findCommunity("hpv")?.codingInstitution).toBeUndefined();
    expect(mod.findCommunity("destiny")?.codingInstitution).toBeUndefined();
  });

  it("labels 3ie-ingested references as 3IE for ESEA", () => {
    const ref = makeReference({
      enhancements: [
        rawEnh("ref-1", {
          id: "a",
          source: "ad_hoc_ingestors.iiie_ingestor@1.0",
        }),
      ],
    });
    expect(
      mod.findCommunity("esea")?.codingInstitution?.fromReference(ref),
    ).toBe("3IE");
  });

  it("resolves community slugs case-insensitively, so uppercase acronym URLs still work", () => {
    expect(mod.findCommunity("ESEA")?.slug).toBe("esea");
    expect(mod.findCommunity("Hpv")?.slug).toBe("hpv");
  });

  it("rejects a registered community slug that is not lowercase", () => {
    expect(() =>
      mod.assertLowercaseSlugs([{ slug: "ESEA" } as Community]),
    ).toThrow(/lowercase/);
  });

  it("advertises only the listed communities, in registry order", () => {
    expect(mod.listedCommunities().map((c) => c.slug)).toEqual([
      "hpv",
      "destiny",
    ]);
  });

  it("defaults features to findings/estimates, the country facet and reference selection", () => {
    expect(mod.DEFAULT_FEATURES).toEqual({
      aiSummaries: false,
      selfSignup: false,
      findingsAndEstimates: true,
      exportsEnabled: false,
      countrySearchable: true,
      referenceSelection: true,
      ancestorClosedCodings: false,
    });
  });

  it("uses the backend-compatible evidence-map cell ceiling by default", () => {
    expect(mod.DEFAULT_EVIDENCE_MAP_RENDER_LIMITS).toEqual({
      maxCells: 50_000,
    });
  });

  it.each([
    {
      slug: "esea",
      aiSummaries: false,
      selfSignup: false,
      findingsAndEstimates: true,
      exportsEnabled: true,
      countrySearchable: true,
      ancestorClosedCodings: false,
    },
    {
      slug: "hpv",
      aiSummaries: true,
      selfSignup: true,
      findingsAndEstimates: false,
      countrySearchable: false,
      exportsEnabled: true,
      ancestorClosedCodings: false,
    },
    {
      slug: "destiny",
      aiSummaries: false,
      selfSignup: true,
      findingsAndEstimates: false,
      countrySearchable: true,
      exportsEnabled: true,
      ancestorClosedCodings: true,
    },
    {
      slug: "gpd",
      aiSummaries: false,
      selfSignup: false,
      findingsAndEstimates: false,
      countrySearchable: false,
      exportsEnabled: false,
      ancestorClosedCodings: false,
    },
  ])("gates features for $slug", ({ slug, ...features }) => {
    expect(mod.findCommunity(slug)?.features).toMatchObject(features);
  });

  it("selects the per-community export workbook variant", () => {
    expect(mod.findCommunity("esea")?.exportVariant).toBe("esea");
    expect(mod.findCommunity("hpv")?.exportVariant).toBe("reference-concepts");
    expect(mod.findCommunity("destiny")?.exportVariant).toBe("reference-concepts");
  });

  it("gives HPV exports the DOI and EPPI ItemId identifier columns", () => {
    expect(mod.findCommunity("hpv")?.exportIdentifiers).toEqual([
      { header: "DOI", type: "doi" },
      { header: "EPPI ItemId", type: "other", otherName: "EPPI ItemId" },
    ]);
  });

  it("gives Destiny exports the DOI and OpenAlex identifier columns", () => {
    expect(mod.findCommunity("destiny")?.exportIdentifiers).toEqual([
      { header: "DOI", type: "doi" },
      { header: "OpenAlex ID", type: "open_alex" },
    ]);
  });

  it.each(["esea", "hpv", "destiny"])(
    "%s defines an export variant wherever exports are enabled",
    (slug) => {
      const community = mod.findCommunity(slug)!;
      if (community.features.exportsEnabled) {
        expect(community.exportVariant).toBeDefined();
      }
    },
  );

  it("defaults HPV's evidence map to WHO Region rows x Thematic Focus — Primary columns", () => {
    expect(mod.findCommunity("hpv")?.defaultEvidenceMapAxes).toEqual({
      row: {
        kind: "scheme",
        schemeUri: "https://vocab.aliveevidence.org/hpv/WHORegion",
      },
      column: {
        kind: "scheme",
        schemeUri: "https://vocab.aliveevidence.org/hpv/ThematicFocusPrimary",
      },
    });
  });

  it("defaults DESTINY's evidence map to interventions/responses/solutions rows x health outcome columns", () => {
    expect(mod.findCommunity("destiny")?.defaultEvidenceMapAxes).toEqual({
      row: {
        kind: "scheme",
        schemeUri: "https://vocab.destiny-evidence.org/climate-factors-extreme-weather-events",
      },
      column: {
        kind: "scheme",
        schemeUri: "https://vocab.destiny-evidence.org/health-outcomes",
      },
    });
  });

  it("declares expected geographic schemes", () => {
    expect(mod.findCommunity("esea")?.geographicSchemes).toEqual([]);
    expect(mod.findCommunity("destiny")?.geographicSchemes).toEqual([]);
    const hpvGeo = mod.findCommunity("hpv")?.geographicSchemes ?? [];
    expect(hpvGeo).toHaveLength(5);
    expect(hpvGeo).toEqual(
      expect.arrayContaining([
        "https://vocab.aliveevidence.org/hpv/Country",
        "https://vocab.aliveevidence.org/hpv/CountryClassification",
        "https://vocab.aliveevidence.org/hpv/UNICEFRegion",
        "https://vocab.aliveevidence.org/hpv/WorldBankRegion",
        "https://vocab.aliveevidence.org/hpv/WHORegion",
      ]),
    );
  });

  it("pins HPV's thematic-focus filters above publication year", () => {
    expect(mod.findCommunity("hpv")?.pinnedFilters?.slice(0, 3)).toEqual([
      "https://vocab.aliveevidence.org/hpv/ThematicFocusPrimary",
      "https://vocab.aliveevidence.org/hpv/ThematicFocusSecondary",
      "year",
    ]);
  });

  it("excludes the HPV geographic schemes from result-card pills, none for other communities", () => {
    expect(mod.findCommunity("esea")?.pillExcludedSchemes).toEqual([]);
    expect(mod.findCommunity("destiny")?.pillExcludedSchemes).toEqual([]);

    const hpv = mod.findCommunity("hpv");
    // HPV drops its geo schemes from pills; same set as geographicSchemes today,
    // but a distinct field so the pill-exclusion intent is explicit in config.
    expect(hpv?.pillExcludedSchemes).toEqual(hpv?.geographicSchemes);
    expect(hpv?.pillExcludedSchemes).toHaveLength(5);
  });
});
