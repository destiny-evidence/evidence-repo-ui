import type { ComponentChildren, ComponentProps } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { MagnifierIcon } from "@/components/common/icons";
import { track } from "@/analytics/matomo";
import { conceptPathName } from "@/analytics/searchEvents";
import { hasFilters } from "@/services/searchParams";
import type { FilterListCategory } from "@/analytics/events";
import {
  CHECK_FAILED_MESSAGE,
  CHECKING_LABEL,
  useResultsCheck,
} from "@/hooks/useResultsCheck";
import { FilterCard } from "./FilterCard";
import { ConceptSchemeFilter } from "./ConceptSchemeFilter";
import { CountryFilter } from "./CountryFilter";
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
import {
  findQueryIssue,
  rejectedQueryIssue,
  spokenIssue,
  type QueryIssue,
} from "@/services/queryIssues";
import type { PinnedFilter } from "@/types/models";
import { countryName } from "@/utils/country";
import { WB_INCOME_GROUPS, wbIncomeGroupName } from "@/utils/wbIncomeGroup";
import type { AppliedFilters, FilterDraft } from "./useFilterDraft";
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

interface FilterCardListProps extends FilterCardOptions {
  draft: FilterDraft;
  analyticsCategory: FilterListCategory;
  searchPicks: SearchPicks;
  // Offered when no filter matches: a keyword search for what was typed.
  onSearchText: (query: string, filters: AppliedFilters) => void;
  // Where given, a keyword search applies only once this finds it has results.
  // Null: the search would change nothing, so the list only clears.
  countSearchText?: (
    query: string,
    filters: AppliedFilters,
  ) => Promise<number> | null;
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
  const inputRef = useRef<HTMLInputElement>(null);
  const check = useResultsCheck();
  const [issue, setIssue] = useState<QueryIssue | null>(null);
  const applied = draft.buildApplied();
  // A check answers for one search text and one set of filters. Reset before
  // paint, so no reply to the old ones can land first.
  useLayoutEffect(() => {
    check.reset();
    setIssue(null);
  }, [JSON.stringify([query.trim(), applied])]);
  // A check applies with the host's latest handler, so axes edited meanwhile
  // are kept.
  const latestOnSearchText = useRef(onSearchText);
  latestOnSearchText.current = onSearchText;
  const term = normaliseForSearch(query).trim();
  const searching = term !== "";
  // Once per mount: hosts mount the list afresh on each drawer opening and
  // whenever the page's URL changes, which also empties the search box.
  const searchStarted = useRef(false);
  // The search showing, recorded once when it ends: the box is cleared, or the
  // list is replaced (the drawer closes, or the page's URL changes).
  const openSearch = useRef<string | null>(null);
  const endSearch = () => {
    if (openSearch.current === null) return;
    track({
      category: analyticsCategory,
      action: "Filter Search Performed",
      name: openSearch.current,
    });
    openSearch.current = null;
  };
  useEffect(() => endSearch, []);

  const changeQuery = (next: string) => {
    const nextTerm = normaliseForSearch(next).trim();
    if (!searchStarted.current && nextTerm !== "") {
      searchStarted.current = true;
      track({ category: analyticsCategory, action: "Filter Search Started" });
    }
    const text = next.trim();
    if (nextTerm === "") endSearch();
    // Deleting is not typing: a search backspaced away keeps the term it reached.
    else if (!query.trim().startsWith(text)) openSearch.current = text;
    setQuery(next);
    if (nextTerm !== term) setToggled(new Map());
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
  const clearQuery = () => {
    changeQuery("");
    inputRef.current?.focus();
  };

  function searchText(filters: AppliedFilters) {
    const text = query.trim();
    // One event per click, carrying the result count when a check gets one.
    const report = (value?: number) =>
      track({
        category: analyticsCategory,
        action: "Keyword Search From No Filter Search Matches",
        name: text,
        value,
      });
    // Only where the host counts first; Search hands the text to its search
    // bar, which explains a rejection itself.
    const textIssue = countSearchText ? findQueryIssue(text) : null;
    if (textIssue) {
      report();
      setIssue(textIssue);
      return;
    }
    const count = countSearchText?.(text, filters);
    if (!count) report();
    if (count === null) {
      clearQuery();
      return;
    }
    const apply = () => {
      latestOnSearchText.current(text, filters);
      clearQuery();
    };
    if (count) {
      const reported = count.then(
        (total) => {
          report(total);
          return total;
        },
        (error: unknown) => {
          report();
          throw error;
        },
      );
      void check.whenResults(reported, apply);
    } else apply();
  }

  const cards = items.map((item) => {
    const spec = cardSpec(item, draft, countNoun, collapsibleConceptFilters, recordTicks);
    const match = searching ? matchFilter(spec.title, spec.values, term) : null;
    return { key: itemKey(item), spec, match };
  });
  const noMatch = searching && cards.every(({ match }) => match === null);
  // Country rows come from the counts, so no match is final only once they settle.
  const hasCountryCard = items.some(({ kind }) => kind === "country");
  const awaitingCountries = noMatch && hasCountryCard && draft.facetCountsLoading;

  return (
    <>
      <div class="filter-card-list__search">
        <span class="filter-card-list__search-icon" aria-hidden="true">
          <MagnifierIcon />
        </span>
        <input
          ref={inputRef}
          class="filter-card-list__search-input"
          type="text"
          autocomplete="off"
          aria-label="Search filters"
          placeholder="Search filters"
          value={query}
          // Firefox and Safari send no focusout when a focused row is removed,
          // which would leave its card recorded as focused.
          onFocus={() => setFocusedKey(null)}
          onInput={(e) => changeQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            // Escape clears the search before it closes the drawer.
            if (e.key === "Escape" && query !== "") {
              e.stopPropagation();
              changeQuery("");
            }
          }}
        />
        {query !== "" && (
          <button
            type="button"
            class="filter-card-list__search-clear"
            aria-label="Clear search"
            title="Clear search"
            onClick={clearQuery}
          >
            ✕
          </button>
        )}
      </div>
      {/* Silent until a search: Visualise docks this list, so idle text would
          be announced whenever the schemes load. */}
      <p class="filter-card-list__status visually-hidden" aria-live="polite">
        {searching &&
          !awaitingCountries &&
          matchStatus(query, cards.map(({ match }) => match))}
      </p>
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
      {awaitingCountries && (
        <div class="filter-card-list__no-match">Loading country options…</div>
      )}
      {noMatch && !awaitingCountries && (
        <div class="filter-card-list__no-match">
          <p class="filter-card-list__no-match-title">No matching filters.</p>
          <p>Check the spelling, try a broader word, or browse all filters.</p>
          {hasCountryCard && (
            <p>
              {draft.facetError
                ? "Countries can't be searched while filter counts are unavailable."
                : "Country options depend on your current search and filters."}
            </p>
          )}
          <div class="filter-card-list__no-match-actions">
            <p>Try a keyword search instead.</p>
            <button
              type="button"
              class="filter-actions__btn filter-actions__btn--reset"
              disabled={applied === null || check.status === "checking"}
              onClick={() => {
                if (applied) searchText(applied);
              }}
            >
              {check.status === "checking"
                ? CHECKING_LABEL
                : `Search titles and abstracts for “${query.trim()}”`}
            </button>
            {check.status === "empty" && (
              <p class="filter-card-list__check-error" role="alert">
                No {countNoun} match “{query.trim()}”
                {applied !== null && hasFilters({ wbRegionIds: [], ...applied })
                  ? " with these filters"
                  : ""}
                .
              </p>
            )}
            {(issue || check.status === "rejected") && (
              <p class="filter-card-list__check-error" role="alert">
                {spokenIssue(issue ?? rejectedQueryIssue(query.trim()))}
              </p>
            )}
            {check.status === "error" && (
              <p class="filter-card-list__check-error" role="alert">
                {CHECK_FAILED_MESSAGE}
              </p>
            )}
            <button
              type="button"
              class="filter-card-list__show-all"
              onClick={clearQuery}
            >
              Show all {items.length} filters
            </button>
          </div>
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

function matchStatus(
  query: string,
  matches: readonly (FilterMatch | null)[],
): string {
  let filters = 0;
  let values = 0;
  for (const match of matches) {
    if (match?.titleHit) filters++;
    values += match?.hits ?? 0;
  }
  const term = `“${query.trim()}”`;
  if (filters + values === 0) return `No filters or values match ${term}`;
  const parts = [];
  if (filters) parts.push(`${filters} ${filters === 1 ? "filter" : "filters"}`);
  if (values) parts.push(`${values} ${values === 1 ? "value" : "values"}`);
  const verb = filters + values === 1 ? "matches" : "match";
  return `${parts.join(" and ")} ${verb} ${term}`;
}
