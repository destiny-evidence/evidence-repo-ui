import { describe, expect, test } from "vitest";
import {
  activeFilters,
  hasActiveSearch,
  mapSearchChangedEvent,
  siteSearchCategory,
  withoutDefaults,
} from "@/analytics/searchEvents";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";
import { makeSearchParams } from "../fixtures";

const URI_JOURNAL = "https://vocab.esea.education/DocumentTypeScheme/C00008";
const URI_THESIS = "https://vocab.esea.education/DocumentTypeScheme/C00012";
const SCHEME_A: ConceptScheme = {
  uri: "https://vocab.esea.education/DocumentTypeScheme",
  label: "Document type",
  topConcepts: [
    { uri: URI_JOURNAL, label: "Journal Article" },
    { uri: URI_THESIS, label: "Thesis" },
  ],
};
const URI_STUDY = "https://vocab.esea.education/StudyDesignScheme/C1";
const SCHEME_B: ConceptScheme = {
  uri: "https://vocab.esea.education/StudyDesignScheme",
  label: "Study design",
  topConcepts: [{ uri: URI_STUDY, label: "RCT" }],
};

// Three levels deep, so a path can't accidentally pass by carrying only the
// immediate parent.
const URI_LEARNING = "https://vocab.esea.education/OutcomeScheme/C1";
const URI_LITERACY = "https://vocab.esea.education/OutcomeScheme/C2";
const URI_PHONICS = "https://vocab.esea.education/OutcomeScheme/C3";
const NESTED_SCHEME: ConceptScheme = {
  uri: "https://vocab.esea.education/OutcomeScheme",
  label: "Outcome Scheme",
  topConcepts: [
    {
      uri: URI_LEARNING,
      label: "Learning",
      narrower: [
        {
          uri: URI_LITERACY,
          label: "Literacy",
          narrower: [{ uri: URI_PHONICS, label: "Phonics" }],
        },
      ],
    },
  ],
};

const EMPTY = {
  conceptFilters: [],
  countryCodes: [],
  wbRegionIds: [],
  wbIncomeGroupIds: [],
  startYear: undefined,
  endYear: undefined,
};

describe("activeFilters", () => {
  test("returns nothing when no filters are active", () => {
    expect(activeFilters(EMPTY, [SCHEME_A, SCHEME_B])).toEqual({
      values: [],
      categories: [],
    });
  });

  test("values are the specific selections, categories the facets they belong to", () => {
    const { values, categories } = activeFilters(
      {
        conceptFilters: [[URI_JOURNAL, URI_THESIS], [URI_STUDY]],
        countryCodes: ["KE", "UG"],
        wbRegionIds: ["SSF"],
        wbIncomeGroupIds: ["LIC"],
        startYear: 2000,
        endYear: undefined,
      },
      [SCHEME_A, SCHEME_B],
    );
    expect(new Set(values)).toEqual(
      new Set([
        "Journal Article",
        "Thesis",
        "RCT",
        "Kenya",
        "Uganda",
        "Sub-Saharan Africa",
        "Low income",
        "2000-",
      ]),
    );
    expect(new Set(categories)).toEqual(
      new Set([
        "Document type",
        "Study design",
        "Country",
        "World Bank region",
        "World Bank income group",
        "Year range",
      ]),
    );
  });

  test("a nested concept carries its whole branch, root first", () => {
    const { values, categories } = activeFilters(
      { ...EMPTY, conceptFilters: [[URI_PHONICS]] },
      [NESTED_SCHEME],
    );
    expect(values).toEqual(["Learning > Literacy > Phonics"]);
    // "Scheme" is implementation detail of SKOS, dropped for the reader.
    expect(categories).toEqual(["Outcome"]);
  });

  test("a top concept is its own path, with no separator", () => {
    expect(
      activeFilters({ ...EMPTY, conceptFilters: [[URI_LEARNING]] }, [
        NESTED_SCHEME,
      ]).values,
    ).toEqual(["Learning"]);
  });

  test("selecting a parent does not enumerate its children", () => {
    expect(
      activeFilters({ ...EMPTY, conceptFilters: [[URI_LITERACY]] }, [
        NESTED_SCHEME,
      ]).values,
    ).toEqual(["Learning > Literacy"]);
  });

  test("multiple concepts in a scheme are many values but one category", () => {
    const { values, categories } = activeFilters(
      { ...EMPTY, conceptFilters: [[URI_JOURNAL, URI_THESIS]] },
      [SCHEME_A],
    );
    expect(new Set(values)).toEqual(new Set(["Journal Article", "Thesis"]));
    expect(categories).toEqual(["Document type"]);
  });

  test("a one-sided year range: value carries the open range, category stays generic", () => {
    expect(activeFilters({ ...EMPTY, endYear: 2020 }, [SCHEME_A])).toEqual({
      values: ["-2020"],
      categories: ["Year range"],
    });
  });

  test("concept URIs outside any supplied scheme are ignored", () => {
    expect(
      activeFilters({ ...EMPTY, conceptFilters: [["https://unknown/x"]] }, [
        SCHEME_A,
      ]),
    ).toEqual({ values: [], categories: [] });
  });
});

describe("hasActiveSearch", () => {
  test("false for a plain browse (no query, no filters)", () => {
    expect(hasActiveSearch(makeSearchParams({}))).toBe(false);
  });

  test("true when a query is present", () => {
    expect(hasActiveSearch(makeSearchParams({ q: "phonics" }))).toBe(true);
  });

  test("true for a filter-only browse", () => {
    expect(hasActiveSearch(makeSearchParams({ countryCodes: ["DE"] }))).toBe(
      true,
    );
    expect(hasActiveSearch(makeSearchParams({ conceptFilters: [["x"]] }))).toBe(
      true,
    );
    expect(hasActiveSearch(makeSearchParams({ wbRegionIds: ["SAS"] }))).toBe(
      true,
    );
    expect(hasActiveSearch(makeSearchParams({ wbIncomeGroupIds: ["LIC"] }))).toBe(
      true,
    );
    expect(hasActiveSearch(makeSearchParams({ startYear: 2000 }))).toBe(true);
    expect(hasActiveSearch(makeSearchParams({ endYear: 2020 }))).toBe(true);
  });
});

describe("siteSearchCategory", () => {
  const esea = { slug: "esea" };

  test("is the community slug with no filters, whatever the query", () => {
    expect(siteSearchCategory(esea, makeSearchParams({ q: "phonics" }))).toBe("esea");
  });

  test("marks any concept, country or year filter as filtered", () => {
    for (const filters of [
      { conceptFilters: [["x"]] },
      { countryCodes: ["DE"] },
      { startYear: 2000 },
      { endYear: 2020 },
    ]) {
      expect(siteSearchCategory(esea, makeSearchParams(filters))).toBe("esea · filtered");
    }
  });

  test("ignores an end year that matches the community default", () => {
    const destiny = { slug: "destiny", searchDefaults: { endYear: 2027 } };
    expect(siteSearchCategory(destiny, makeSearchParams({ endYear: 2027 }))).toBe("destiny");
    expect(siteSearchCategory(destiny, makeSearchParams({}))).toBe("destiny");
    expect(siteSearchCategory(destiny, makeSearchParams({ endYear: 2020 }))).toBe(
      "destiny · filtered",
    );
  });
});

describe("withoutDefaults", () => {
  const destiny = { searchDefaults: { endYear: 2027 } };

  test("drops an end year that is only the community default", () => {
    expect(withoutDefaults(destiny, makeSearchParams({ endYear: 2027 })).endYear).toBeUndefined();
  });

  test("keeps a year range the user set", () => {
    for (const filters of [{ endYear: 2020 }, { startYear: 2000, endYear: 2027 }]) {
      expect(withoutDefaults(destiny, makeSearchParams(filters)).endYear).toBe(filters.endYear);
    }
  });
});

describe("mapSearchChangedEvent", () => {
  test("names a new keyword as updated and an emptied one as cleared", () => {
    expect(mapSearchChangedEvent("EvidenceMap", "phonics")).toEqual({
      category: "EvidenceMap",
      action: "Search Changed",
      name: "updated",
    });
    expect(mapSearchChangedEvent("GeographicHeatMap", "").name).toBe("cleared");
  });
});
