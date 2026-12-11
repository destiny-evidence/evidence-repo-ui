import type { ComponentChildren, ComponentProps } from "preact";
import { useState } from "preact/hooks";
import { track } from "@/analytics/matomo";
import { conceptPathName } from "@/analytics/searchEvents";
import { FilterCard } from "./FilterCard";
import { ConceptSchemeFilter } from "./ConceptSchemeFilter";
import { CountryFilter } from "./CountryFilter";
import { FilterListSearch, type FilterListSearchProps } from "./FilterListSearch";
import { FixedListFilter, type FixedListOption } from "./FixedListFilter";
import { YearRangeFilter } from "./YearRangeFilter";
import { indexConceptPaths, summary } from "./conceptSchemeFilterState";
import { countryRows, summary as countrySummary } from "./countryFilterState";
import {
  matchFilter,
  narrow,
  normaliseForSearch,
  type FilterMatch,
} from "./filterSearch";
import { summary as yearSummary } from "./yearRangeFilterState";
import {
  orderFilterItems,
  type FacetCardOptions,
  type FilterItem,
} from "./filterOrder";
import {
  schemeDisplayDescription,
  schemeDisplayLabel,
  type Concept,
} from "@/services/vocabulary/vocabularyService";
import type { PinnedFilter } from "@/types/models";
import { countryName } from "@/utils/country";
import { WB_INCOME_GROUPS, wbIncomeGroupName } from "@/utils/wbIncomeGroup";
import type { FilterDraft } from "./useFilterDraft";
import type { SearchPicks } from "./useSearchPicks";
import "./FilterCardList.css";

// Presentation options for the card stack, passed through by its host.
export interface FilterCardOptions extends FacetCardOptions {
  countNoun?: string;
  // Filter cards pinned to the top; absent ⇒ DEFAULT_PINNED_FILTERS.
  pinnedFilters?: readonly PinnedFilter[];
  // Filter cards that expand on mount
  expandOnMountFilters?: readonly PinnedFilter[];
  // Collapse concept-filter children behind their parents; only for
  // communities with ancestor-closed codings.
  collapsibleConceptFilters?: boolean;
}

interface FilterCardListProps
  extends FilterCardOptions,
    Pick<FilterListSearchProps, "analyticsCategory" | "onSearchText" | "countSearchText"> {
  draft: FilterDraft;
  searchPicks: SearchPicks;
}

/**
 * The stack of filter cards (publication year, country, World Bank income
 * group, one per concept scheme)
 * driven by a {@link FilterDraft}. Shared by the search drawer and the
 * evidence-map config panel so both render filters identically. Pinned cards
 * lead; the remaining schemes follow alphabetically.
 */
export function FilterCardList({
  draft,
  analyticsCategory,
  searchPicks,
  countNoun = "results",
  showCountryDerivedFilters,
  pinnedFilters,
  expandOnMountFilters = [],
  collapsibleConceptFilters = false,
  onSearchText,
  countSearchText,
}: FilterCardListProps) {
  const items = orderFilterItems(draft.schemes ?? [], {
    pinned: pinnedFilters,
    showCountryDerivedFilters,
  });
  const openOnMount = new Set<string>(expandOnMountFilters);
  const [query, setQuery] = useState("");
  // Cards the user opened or closed since the search term last changed.
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const term = normaliseForSearch(query).trim();
  const searching = term !== "";

  const changeQuery = (next: string) => {
    setQuery(next);
    if (normaliseForSearch(next).trim() !== term) setToggled(new Map());
  };
  const recordTicks: RecordTicks = (before, after, name) => {
    for (const id of before) if (!after.has(id)) searchPicks.forget(id);
    if (!searching) return;
    for (const id of after) {
      if (before.has(id)) continue;
      const picked = name(id);
      track({ category: analyticsCategory, action: "Filter Search Results Clicked", name: picked });
      searchPicks.record(id, picked);
    }
  };

  const cards = items.map((item) => {
    const spec = cardSpec(item, draft, countNoun, collapsibleConceptFilters, recordTicks);
    const match = searching ? matchFilter(spec.title, spec.values, term) : null;
    return { key: itemKey(item), spec, match };
  });

  return (
    <>
      <FilterListSearch
        query={query}
        onQueryChange={changeQuery}
        // Firefox and Safari send no focusout when a focused row is removed,
        // which would leave its card recorded as focused.
        onFocus={() => setFocusedKey(null)}
        draft={draft}
        items={items}
        matches={cards.map(({ match }) => match)}
        countNoun={countNoun}
        analyticsCategory={analyticsCategory}
        onSearchText={onSearchText}
        countSearchText={countSearchText}
      />
      {draft.schemes === null && (
        <div class="filter-card-list__notice" role="alert">
          Concept filters couldn't be loaded. Those already applied stay in
          place.
        </div>
      )}
      {draft.facetError && (
        <div class="filter-card-list__notice" role="status">
          Filter counts unavailable.
        </div>
      )}
      {/* Hidden, not unmounted: an option list remembers which rows were ticked
          earlier in the draft, and a remount would forget. */}
      {cards.map(({ key, spec, match }) => {
        const expanded =
          toggled.get(key) ??
          openByDefault(spec, match, searching, openOnMount.has(key));
        return (
          <FilterCard
            key={key}
            // A search never hides the card holding focus, nor an invalid value
            // that blocks Apply.
            hidden={searching && !match && !spec.invalid && key !== focusedKey}
            highlight={match?.term}
            title={spec.title}
            titleTooltip={spec.titleTooltip}
            summary={spec.summary}
            expanded={expanded}
            onToggle={() =>
              setToggled((current) => new Map(current).set(key, !expanded))
            }
            onFocusWithin={(inside) => setFocusedKey(inside ? key : null)}
          >
            {spec.body(match)}
          </FilterCard>
        );
      })}
    </>
  );
}

// What the list needs to show, search and narrow one card.
interface CardSpec {
  title: string;
  titleTooltip?: string;
  summary: string;
  // The card's values as the filter search sees them.
  values: readonly Concept[];
  // A value that blocks Apply.
  invalid?: boolean;
  // `match`: this card's search result, if any.
  body: (match: FilterMatch | null) => ComponentChildren;
}

// Reports the values `after` adds to `before`, by `name`, while a search shows.
type RecordTicks = (
  before: ReadonlySet<string>,
  after: ReadonlySet<string>,
  name: (id: string) => string,
) => void;

function itemKey(item: FilterItem): string {
  return item.kind === "scheme" ? item.scheme.uri : item.kind;
}

function cardSpec(
  item: FilterItem,
  draft: FilterDraft,
  countNoun: string,
  collapsible: boolean,
  recordTicks: RecordTicks,
): CardSpec {
  switch (item.kind) {
    case "year":
      return {
        title: "Publication year",
        summary: yearSummary(draft.yearDraft),
        values: [],
        invalid: !draft.yearValidation.ok,
        body: () => (
          <YearRangeFilter state={draft.yearDraft} onChange={draft.setYearDraft} />
        ),
      };
    case "country": {
      const counts = draft.facetCounts?.countries ?? null;
      const rows = countryRows(draft.countryDraft, counts);
      return {
        title: "Country",
        summary: countrySummary(draft.countryDraft),
        values: rows.map(({ code, name }) => ({ uri: code, label: name })),
        body: (match) => (
          <CountryFilter
            rows={narrow(rows, match?.shown, ({ code }) => code)}
            state={draft.countryDraft}
            counts={counts}
            countsLoading={draft.facetCountsLoading}
            countNoun={countNoun}
            highlight={match?.term}
            onChange={(next) => {
              recordTicks(draft.countryDraft, next, countryName);
              draft.setCountryDraft(next);
            }}
          />
        ),
      };
    }
    case "wbIncomeGroup":
      return fixedListSpec("World Bank income group", WB_INCOME_GROUPS, {
        selected: draft.wbIncomeGroupDraft,
        counts: draft.facetCounts?.wbIncomeGroups ?? null,
        countsLoading: draft.facetCountsLoading,
        countNoun,
        onChange: (next) => {
          recordTicks(draft.wbIncomeGroupDraft, next, wbIncomeGroupName);
          draft.setWbIncomeGroupDraft(next);
        },
      });
    case "scheme": {
      const { scheme } = item;
      const state = draft.conceptStateFor(scheme);
      return {
        title: schemeDisplayLabel(scheme.label),
        titleTooltip: schemeDisplayDescription(scheme.description),
        summary: summary(state),
        values: scheme.topConcepts,
        body: (match) => (
          <ConceptSchemeFilter
            scheme={scheme}
            state={state}
            counts={draft.facetCounts?.concepts ?? null}
            countsLoading={draft.facetCountsLoading}
            countNoun={countNoun}
            collapsible={collapsible}
            search={match}
            onChange={(next) => {
              const paths = indexConceptPaths([scheme]);
              recordTicks(state, next, (uri) => conceptPathName(paths, uri, uri));
              draft.onSchemeChange(scheme, next);
            }}
          />
        ),
      };
    }
  }
}

// A short fixed list of options with counts, such as the income groups.
function fixedListSpec(
  title: string,
  options: readonly FixedListOption[],
  props: Omit<ComponentProps<typeof FixedListFilter>, "options">,
): CardSpec {
  return {
    title,
    summary:
      props.selected.size === 0 ? "" : `${props.selected.size} selected`,
    values: options.map(({ id, name }) => ({ uri: id, label: name })),
    body: (match) => (
      <FixedListFilter
        {...props}
        options={narrow(options, match?.shown, ({ id }) => id)}
        highlight={match?.term}
      />
    ),
  };
}

// Until the user toggles it. An invalid card opens so its error shows; in a
// search, a card opens unless only its title matched.
function openByDefault(
  spec: CardSpec,
  match: FilterMatch | null,
  searching: boolean,
  openOnMount: boolean,
): boolean {
  if (spec.invalid) return true;
  if (!searching) return openOnMount;
  return match === null || match.shown !== null;
}
