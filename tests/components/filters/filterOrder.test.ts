import { describe, expect, test } from "vitest";
import { facetTypesFor, orderFilterItems } from "@/components/filters/filterOrder";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";

function scheme(uri: string, label: string): ConceptScheme {
  return { uri, label, topConcepts: [] };
}

// Display labels strip a trailing "Scheme"; alphabetizing must use that form.
const zebra = scheme("u:zebra", "Zebra Scheme");
const apple = scheme("u:apple", "Apple Scheme");
const country = scheme("u:country", "Country");
const region = scheme("u:region", "Region");
const convening = scheme("u:convening", "Learning Convening");

function kinds(items: ReturnType<typeof orderFilterItems>): string[] {
  return items.map((i) =>
    i.kind === "scheme" ? i.scheme.uri : i.kind,
  );
}

describe("orderFilterItems", () => {
  test("default order: year, country, income group, then schemes alphabetically by display label", () => {
    const items = orderFilterItems([zebra, apple]);
    expect(kinds(items)).toEqual([
      "year",
      "country",
      "wbIncomeGroup",
      "u:apple",
      "u:zebra",
    ]);
  });

  test("pins the income group card after a scheme, without repeating it", () => {
    const items = orderFilterItems([zebra, region], {
      pinned: ["year", "u:region", "wbIncomeGroup", "wbIncomeGroup"],
    });
    expect(kinds(items)).toEqual([
      "year",
      "u:region",
      "wbIncomeGroup",
      "u:zebra",
      "country",
    ]);
  });

  test("omits the country and income group cards when the facet filter is hidden", () => {
    const items = orderFilterItems([apple], { showCountryDerivedFilters: false });
    expect(kinds(items)).toEqual(["year", "u:apple"]);
  });

  test("pins schemes by URI in order, then appends the rest alphabetically", () => {
    const items = orderFilterItems([zebra, apple, country, region, convening], {
      pinned: ["u:convening", "year", "u:country", "u:region"],
      showCountryDerivedFilters: false,
    });
    expect(kinds(items)).toEqual([
      "u:convening",
      "year",
      "u:country",
      "u:region",
      "u:apple",
      "u:zebra",
    ]);
  });

  test("a pinned scheme isn't repeated by the trailing alphabetical sweep", () => {
    const items = orderFilterItems([zebra, apple], {
      pinned: ["u:zebra"],
      showCountryDerivedFilters: false,
    });
    expect(kinds(items)).toEqual(["u:zebra", "u:apple", "year"]);
  });

  test("ignores pinned URIs for schemes not present", () => {
    const items = orderFilterItems([apple], {
      pinned: ["u:missing", "year"],
      showCountryDerivedFilters: false,
    });
    expect(kinds(items)).toEqual(["year", "u:apple"]);
  });

  test("alphabetizes schemes alpha-numerically, not lexically", () => {
    const phase10 = scheme("u:p10", "Phase 10");
    const phase2 = scheme("u:p2", "Phase 2");
    const items = orderFilterItems([phase10, phase2], {
      pinned: [],
      showCountryDerivedFilters: false,
    });
    expect(kinds(items)).toEqual(["u:p2", "u:p10", "year"]);
  });

  test("an unpinned year card goes before unpinned country and income group cards", () => {
    const items = orderFilterItems([zebra, apple], { pinned: ["u:zebra"] });
    expect(kinds(items)).toEqual([
      "u:zebra",
      "u:apple",
      "year",
      "country",
      "wbIncomeGroup",
    ]);
  });

  test("appends enabled country and income group cards that aren't pinned", () => {
    const items = orderFilterItems([zebra, apple], { pinned: ["year"] });
    expect(kinds(items)).toEqual([
      "year",
      "u:apple",
      "u:zebra",
      "country",
      "wbIncomeGroup",
    ]);
  });

  test("a repeated built-in slot is emitted once", () => {
    const items = orderFilterItems([apple], {
      pinned: ["year", "country", "year"],
    });
    expect(kinds(items)).toEqual(["year", "country", "u:apple", "wbIncomeGroup"]);
  });
});

describe("facetTypesFor", () => {
  test("defaults match orderFilterItems: country and income group cards on", () => {
    expect(facetTypesFor()).toEqual([
      "concepts",
      "countries",
      "country_wb_regions",
      "country_wb_income_groups",
    ]);
  });

  test("requests country and income group counts only when their cards are shown", () => {
    expect(facetTypesFor({ showCountryDerivedFilters: false })).toEqual([
      "concepts",
      "country_wb_regions",
    ]);
  });
});
