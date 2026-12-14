import type { AppliedFilters } from "@/components/filters/useFilterDraft";
import {
  indexConceptPaths,
  parseConceptFilters,
} from "@/components/filters/conceptSchemeFilterState";
import {
  schemeDisplayLabel,
  type ConceptScheme,
} from "@/services/vocabulary/vocabularyService";
import { countryName } from "@/utils/country";
import { wbRegionName } from "@/utils/wbRegion";
import { wbIncomeGroupName } from "@/utils/wbIncomeGroup";
import {
  hasFilters,
  type SearchFilterParams,
  type SearchParams,
} from "@/services/searchParams";
import type { Community } from "@/types/models";
import type { AnalyticsEvent, MapCategory } from "./events";

// True when the user has actually searched or filtered — as opposed to a plain
// browse landing (no query, no filters), which is already a pageview and would
// otherwise dominate the "Search Performed" metric.
export function hasActiveSearch(params: SearchParams): boolean {
  return params.q !== "" || hasFilters(params);
}

// Drops a year range that is only the community's default, so it doesn't read
// as the user's own filter.
export function withoutDefaults<T extends AppliedFilters>(
  community: Pick<Community, "searchDefaults">,
  filters: T,
): T {
  const isDefault =
    filters.startYear === undefined &&
    filters.endYear !== undefined &&
    filters.endYear === community.searchDefaults?.endYear;
  return isDefault ? { ...filters, endYear: undefined } : filters;
}

// "· filtered" separates keywords that found nothing from ones the filters
// emptied. A community's own default filters don't count.
export function siteSearchCategory(
  community: Pick<Community, "slug" | "searchDefaults">,
  params: SearchParams,
): string {
  const filtered = hasActiveSearch({ ...withoutDefaults(community, params), q: "" });
  return filtered ? `${community.slug} · filtered` : community.slug;
}

// Concept values carry their whole branch, root first, so a nested concept says
// where it sits.
const PATH_SEPARATOR = " > ";

/**
 * A concept's branch as analytics names it. `fallback` covers values the index
 * can't place — a country code, or a cell key the axis doesn't enumerate.
 * Shared with the evidence map so its clicks and its filters read alike.
 */
export function conceptPathName(
  paths: ReadonlyMap<string, string[]>,
  uri: string,
  fallback: string,
): string {
  return paths.get(uri)?.join(PATH_SEPARATOR) ?? fallback;
}

// The filters active in a committed search, at both granularities we track:
// `values` is the specific selections — each concept's path, each country, and
// the `start-end` year range — feeding one `Applied` event each; `categories` is
// the facet each belongs to (the concept scheme, plus "Country", "World Bank
// region", "World Bank income group" and "Year range"), feeding one
// `Category Applied` event each.
export function activeFilters(
  filters: SearchFilterParams,
  schemes: ConceptScheme[],
): { values: string[]; categories: string[] } {
  const conceptPaths = indexConceptPaths(schemes);
  const values: string[] = [];
  const categories: string[] = [];

  for (const [schemeUri, uris] of parseConceptFilters(filters.conceptFilters, schemes)) {
    const scheme = schemes.find((s) => s.uri === schemeUri);
    // Neither lookup can miss — both read the schemes parseConceptFilters
    // matched against. The uri is filler to satisfy the types.
    categories.push(scheme ? schemeDisplayLabel(scheme.label) : schemeUri);
    for (const uri of uris) {
      values.push(conceptPathName(conceptPaths, uri, uri));
    }
  }
  if (filters.countryCodes.length > 0) {
    categories.push("Country");
    values.push(...filters.countryCodes.map(countryName));
  }
  if (filters.wbRegionIds.length > 0) {
    categories.push("World Bank region");
    values.push(...filters.wbRegionIds.map(wbRegionName));
  }
  if (filters.wbIncomeGroupIds.length > 0) {
    categories.push("World Bank income group");
    values.push(...filters.wbIncomeGroupIds.map(wbIncomeGroupName));
  }
  if (filters.startYear !== undefined || filters.endYear !== undefined) {
    categories.push("Year range");
    values.push(`${filters.startYear ?? ""}-${filters.endYear ?? ""}`);
  }

  return { values, categories };
}

// A map now showing keyword `q`, from its search box or its filter search.
export function mapSearchChangedEvent(
  category: MapCategory,
  q: string,
): Extract<AnalyticsEvent, { action: "Search Changed" }> {
  return { category, action: "Search Changed", name: q ? "updated" : "cleared" };
}
