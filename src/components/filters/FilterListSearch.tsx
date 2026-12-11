import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { MagnifierIcon } from "@/components/common/icons";
import { track } from "@/analytics/matomo";
import type { FilterListCategory } from "@/analytics/events";
import {
  CHECK_FAILED_MESSAGE,
  CHECKING_LABEL,
  useResultsCheck,
} from "@/hooks/useResultsCheck";
import { hasFilters } from "@/services/searchParams";
import {
  findQueryIssue,
  rejectedQueryIssue,
  spokenIssue,
  type QueryIssue,
} from "@/services/queryIssues";
import { normaliseForSearch, type FilterMatch } from "./filterSearch";
import type { FilterItem } from "./filterOrder";
import type { AppliedFilters, FilterDraft } from "./useFilterDraft";
import "./FilterListSearch.css";

export interface FilterListSearchProps {
  query: string;
  onQueryChange: (query: string) => void;
  onFocus: () => void;
  draft: FilterDraft;
  items: readonly FilterItem[];
  // Each item's search result, in the order of `items`.
  matches: readonly (FilterMatch | null)[];
  countNoun: string;
  analyticsCategory: FilterListCategory;
  // Offered when no filter matches: a keyword search for what was typed.
  onSearchText: (query: string, filters: AppliedFilters) => void;
  // Where given, a keyword search applies only once this finds it has results.
  countSearchText?: (query: string, filters: AppliedFilters) => Promise<number>;
  // Whether anything besides the keyword would apply; absent, the draft's edits.
  pending?: boolean;
  // Instead of a keyword search that would change nothing; the box clears either way.
  onUnchanged?: () => void;
  // The list's notices, which explain a no-match so they come before it.
  children?: ComponentChildren;
}

/**
 * The search box over the filter cards, its spoken match count, and what
 * shows when nothing matches.
 */
export function FilterListSearch({
  query,
  onQueryChange,
  onFocus,
  draft,
  items,
  matches,
  countNoun,
  analyticsCategory,
  onSearchText,
  countSearchText,
  pending,
  onUnchanged,
  children,
}: FilterListSearchProps) {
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
  const searching = normaliseForSearch(query).trim() !== "";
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
    onQueryChange(next);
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
    // Applying would change nothing but add a history entry.
    if (text === draft.params.q && !(pending ?? draft.dirty)) {
      report();
      onUnchanged?.();
      clearQuery();
      return;
    }
    const apply = () => {
      latestOnSearchText.current(text, filters);
      clearQuery();
    };
    if (!countSearchText) {
      report();
      apply();
      return;
    }
    const reported = countSearchText(text, filters).then(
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
  }

  const noMatch = searching && matches.every((match) => match === null);
  // Country rows come from the counts, so no match is final only once they settle.
  const hasCountryCard = items.some(({ kind }) => kind === "country");
  const awaitingCountries = noMatch && hasCountryCard && draft.facetCountsLoading;

  return (
    <>
      <div class="filter-list-search">
        <span class="filter-list-search__icon" aria-hidden="true">
          <MagnifierIcon />
        </span>
        <input
          ref={inputRef}
          class="filter-list-search__input"
          type="text"
          autocomplete="off"
          aria-label="Search filters"
          placeholder="Search filters"
          value={query}
          onFocus={onFocus}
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
            class="filter-list-search__clear"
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
      <p class="filter-list-search__status visually-hidden" aria-live="polite">
        {searching && !awaitingCountries && matchStatus(query, matches)}
      </p>
      {children}
      {awaitingCountries && (
        <div class="filter-list-search__no-match">Loading country options…</div>
      )}
      {noMatch && !awaitingCountries && (
        <div class="filter-list-search__no-match">
          <p class="filter-list-search__no-match-title">No matching filters.</p>
          <p>Check the spelling, try a broader word, or browse all filters.</p>
          {hasCountryCard && (
            <p>
              {draft.facetError
                ? "Countries can't be searched while filter counts are unavailable."
                : "Country options depend on your current search and filters."}
            </p>
          )}
          <div class="filter-list-search__no-match-actions">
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
              <p class="filter-list-search__check-error" role="alert">
                No {countNoun} match “{query.trim()}”
                {applied !== null && hasFilters({ wbRegionIds: [], ...applied })
                  ? " with these filters"
                  : ""}
                .
              </p>
            )}
            {(issue || check.status === "rejected") && (
              <p class="filter-list-search__check-error" role="alert">
                {spokenIssue(issue ?? rejectedQueryIssue(query.trim()))}
              </p>
            )}
            {check.status === "error" && (
              <p class="filter-list-search__check-error" role="alert">
                {CHECK_FAILED_MESSAGE}
              </p>
            )}
            <button
              type="button"
              class="filter-list-search__show-all"
              onClick={clearQuery}
            >
              {items.length === 1 ? "Show 1 filter" : `Show all ${items.length} filters`}
            </button>
          </div>
        </div>
      )}
    </>
  );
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
