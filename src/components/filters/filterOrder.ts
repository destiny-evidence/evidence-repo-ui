import type { PinnedFilter } from "@/types/models";
import type { FacetType } from "@/services/apiClient";
import {
  compareLabels,
  schemeDisplayLabel,
  type ConceptScheme,
} from "@/services/vocabulary/vocabularyService";

// One filter card, in render order: the built-in cards plus one per scheme.
export type FilterItem =
  | { kind: "year" }
  | { kind: "country" }
  | { kind: "wbIncomeGroup" }
  | { kind: "scheme"; scheme: ConceptScheme };

// Year, then the country and income group facets. Every scheme follows alphabetically.
export const DEFAULT_PINNED_FILTERS: readonly PinnedFilter[] = [
  "year",
  "country",
  "wbIncomeGroup",
];

export interface FacetCardOptions {
  // When false the "country" and "wbIncomeGroup" slots render nothing (facets unavailable).
  showCountryDerivedFilters?: boolean;
}

interface OrderFilterItemsOptions extends FacetCardOptions {
  pinned?: readonly PinnedFilter[];
}

/**
 * The facet counts to request for the cards {@link orderFilterItems} shows
 * with the same options, so a card is never rendered without its counts.
 */
export function facetTypesFor({
  showCountryDerivedFilters = true,
}: FacetCardOptions = {}): FacetType[] {
  const facets: FacetType[] = ["concepts"];
  if (showCountryDerivedFilters) facets.push("countries");
  // No card uses region counts yet; they're requested for every community.
  facets.push("country_wb_regions");
  if (showCountryDerivedFilters) facets.push("country_wb_income_groups");
  return facets;
}

/**
 * Resolve the filter cards to render: the pinned cards in order, then every
 * scheme not already pinned, alphabetized by display label, then the year card
 * and any enabled country or income group card left unpinned. A scheme pinned
 * by URI is shown once and skipped by the trailing sweep.
 */
export function orderFilterItems(
  schemes: readonly ConceptScheme[],
  {
    pinned = DEFAULT_PINNED_FILTERS,
    showCountryDerivedFilters = true,
  }: OrderFilterItemsOptions = {},
): FilterItem[] {
  const byUri = new Map(schemes.map((s) => [s.uri, s]));
  const placed = new Set<string>();
  const items: FilterItem[] = [];

  const pushYear = () => {
    if (!placed.has("year")) {
      placed.add("year");
      items.push({ kind: "year" });
    }
  };
  const pushCountry = () => {
    if (showCountryDerivedFilters && !placed.has("country")) {
      placed.add("country");
      items.push({ kind: "country" });
    }
  };
  const pushWbIncomeGroup = () => {
    if (showCountryDerivedFilters && !placed.has("wbIncomeGroup")) {
      placed.add("wbIncomeGroup");
      items.push({ kind: "wbIncomeGroup" });
    }
  };
  const pushScheme = (uri: string) => {
    const scheme = byUri.get(uri);
    if (scheme && !placed.has(uri)) {
      placed.add(uri);
      items.push({ kind: "scheme", scheme });
    }
  };

  // Built-in slots dedup on their kind so a config that repeats "year"/"country"
  // can't emit two cards (and a duplicate React key).
  for (const slot of pinned) {
    if (slot === "year") pushYear();
    else if (slot === "country") pushCountry();
    else if (slot === "wbIncomeGroup") pushWbIncomeGroup();
    else pushScheme(slot);
  }

  const rest = schemes
    .filter((s) => !placed.has(s.uri))
    .sort((a, b) =>
      compareLabels(
        { label: schemeDisplayLabel(a.label), uri: a.uri },
        { label: schemeDisplayLabel(b.label), uri: b.uri },
      ),
    );
  for (const scheme of rest) pushScheme(scheme.uri);
  // Year always shows; country and income group show when enabled. Pinning
  // only orders them.
  pushYear();
  pushCountry();
  pushWbIncomeGroup();

  return items;
}
