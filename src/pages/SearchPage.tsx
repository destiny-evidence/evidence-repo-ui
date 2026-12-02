import { useEffect, useRef, useState } from "preact/hooks";
import { useCommunity } from "@/community/CommunityContext";
import { useAuth } from "@/auth/AuthContext";
import type { Community } from "@/types/models";
import {
  parseSearchParams,
  toQueryString,
  buildSearchUrl,
  toUnpaginatedSearchQuery,
  sortKey,
  type SortOption,
} from "@/services/searchParams";
import { navigate } from "@/services/navigation";
import { findQueryIssue, spokenIssue, UNREADABLE_QUERY, type QueryIssue } from "@/services/queryIssues";
import { ApiError } from "@/api/client";
import { track, trackSiteSearch } from "@/analytics/matomo";
import {
  activeFilters,
  hasActiveSearch,
  siteSearchCategory,
  withoutDefaults,
} from "@/analytics/searchEvents";
import {
  buildVisualiseUrl,
  communityBackToVisualiseUrl,
  mapExpansionFromState,
  mapExpansionState,
  offeredLiteralAxes,
} from "@/services/evidenceMap";
import { useUrlParams } from "@/hooks/useUrlParams";
import { useHistoryState } from "@/hooks/useHistoryState";
import { useCorpusTotal } from "@/hooks/useCorpusTotal";
import { useSearch } from "@/hooks/useSearch";
import { useSearchDraft } from "@/hooks/useSearchDraft";
import { useSearchExport, type ExportStatus } from "@/hooks/useSearchExport";
import {
  EXPORT_FORMATS,
  type ExportFormat,
} from "@/services/export/exportFormats";
import { useVocabulary } from "@/hooks/useVocabulary";
import { useFilterableSchemes } from "@/hooks/useFilterableSchemes";
import { SearchBar } from "@/components/search/SearchBar";
import { SortDropdown } from "@/components/search/SortDropdown";
import { ExportMenu, type ExportScope } from "@/components/search/ExportMenu";
import { RefineButton } from "@/components/search/RefineButton";
import {
  VisualiseMenu,
  type VisualiseChoice,
  type VisualiseOption,
} from "@/components/search/VisualiseMenu";
import { buildHeatMapUrl } from "@/services/geoHeatMap";
import { VISUALISE_VIEWS, enabledViews } from "@/components/visualise/visualiseViews";
import { ResultRow } from "@/components/search/ResultRow";
import { Pagination } from "@/components/common/Pagination";
import { BackLink } from "@/components/common/BackLink";
import { FilterDrawer, type AppliedFilters } from "@/components/filters/FilterDrawer";
import { orderFilterItems } from "@/components/filters/filterOrder";
import { AiSummaryButton } from "@/components/ai-summary/AiSummaryButton";
import { useAiSummaryContext } from "@/components/ai-summary/AiSummaryProvider";
import { aiSummariesEnabled } from "@/components/ai-summary/aiSummariesEnabled";
import { SelectionHeader } from "@/components/search/SelectionHeader";
import { selectionEnabled } from "@/components/search/selectionEnabled";
import { useSelectionContext } from "@/components/search/SelectionProvider";
import { resolveSelectedReferenceIds } from "@/services/referenceSelection";
import { deriveSummaryTerms } from "@/components/ai-summary/summaryTerms";
import { formatTotal } from "@/utils/searchTotal";
import {
  browsablePageCount,
  exceedsResultWindow,
  resultWindow,
  RESULTS_PER_PAGE,
} from "@/utils/searchPages";
import { totalSelectedCount } from "@/components/filters/conceptSchemeFilterState";
import { totalSelectedCount as totalSelectedCountryCount } from "@/components/filters/countryFilterState";
import { totalSelectedCount as totalSelectedYearCount } from "@/components/filters/yearRangeFilterState";
import { NotFoundPage } from "./NotFoundPage";
import "./SearchPage.css";

interface SearchPageProps {
  path?: string;
}

// The export limit, deliberately separate from the retrieval window the API
// publishes: both are 10,000 today but they are different rules.
const EXPORT_MAX_RESULTS = 10000;

// The summariser accepts at most 50 references per request (1–50).
const MAX_SUMMARY_REFERENCES = 50;

// Maps the useVocabulary() result to the SearchBar `refine` prop.
function buildRefineConfig(
  vocab: ReturnType<typeof useVocabulary>,
  hasFilterCards: boolean,
  count: number,
  open: () => void,
):
  | { count: number; disabled: boolean; disabledReason?: string; onClick: () => void }
  | undefined {
  if (vocab.loading) {
    return { count: 0, disabled: true, disabledReason: "Loading filters…", onClick: () => {} };
  }
  return hasFilterCards ? { count, disabled: false, onClick: open } : undefined;
}

// `evidence-repository-<stem>-<slug>-YYYYMMDD.<ext>`. UTC so the same
// wall-clock click in different timezones produces the same filename — easier
// to diff/dedupe across users.
function formatExportFilename(
  stem: string,
  slug: string,
  ext: string,
  now: Date = new Date(),
): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `evidence-repository-${stem}-${slug}-${y}${m}${d}.${ext}`;
}

function exportAnnouncementFor(status: ExportStatus): string {
  switch (status) {
    case "requesting":
    case "polling":
      return "Preparing export…";
    case "downloading":
      return "Downloading export…";
    case "done":
      return "Export downloaded.";
    default:
      return "";
  }
}

function formatResultsSummary(total: { count: number; is_lower_bound: boolean }) {
  // Wrapping span keeps the count + tail as one flex item so the row's gap
  // rule doesn't separate them.
  return (
    <span>
      <span class="search-results__meta-count">{formatTotal(total)}</span>
      {" results"}
    </span>
  );
}

// The URL a visitor with no search of their own lands on
function landingUrl(community: Community): string | null {
  if (!community.searchDefaults) return null;
  const url = buildSearchUrl(community.slug, {
    ...parseSearchParams(""),
    ...community.searchDefaults,
  });
  return url === `/${community.slug}` ? null : url;
}

export function SearchPage(_props: SearchPageProps) {
  const community = useCommunity();
  if (!community) return <NotFoundPage />;
  return <SearchPageEntry community={community} />;
}

// Writes the community's default filters into the URL once, on arrival at a
// bare /{slug}.
function SearchPageEntry({ community }: { community: Community }) {
  const [seedTo, setSeedTo] = useState(() =>
    window.location.search === "" ? landingUrl(community) : null,
  );

  useEffect(() => {
    if (seedTo === null) return;
    navigate(seedTo, { mode: "replace" });
    setSeedTo(null);
  }, [seedTo]);

  if (seedTo !== null) return null;
  return <SearchPageInner community={community} />;
}

function SearchPageInner({ community }: { community: Community }) {
  const search = useUrlParams();
  const params = parseSearchParams(search);
  const canonicalQs = toQueryString(params);

  // Set when a map cell or heat map country deep-linked here.
  const historyState = useHistoryState();
  const visualiseBackUrl = communityBackToVisualiseUrl(
    historyState,
    community.slug,
  );
  // The branches that were open on the map we came from, to hand back to it.
  const backExpansion = mapExpansionFromState(historyState);

  // Canonicalize once: if URL query string doesn't match the canonical form,
  // silently rewrite via replaceState. Keyed on canonicalQs so it runs per divergence.
  useEffect(() => {
    const current = search.startsWith("?") ? search.slice(1) : search;
    if (current !== canonicalQs) {
      navigate(buildSearchUrl(community.slug, params), { mode: "replace" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canonicalQs, community.slug]);

  const draft = useSearchDraft(params);

  const corpus = useCorpusTotal();
  const results = useSearch(params);
  // The error outlives one render of the next query's params; loading marks that render.
  const settledError = results.loading ? null : results.error;
  const rejected = settledError instanceof ApiError && settledError.status === 400;
  const rejectedIssue = rejected ? findQueryIssue(params.q) ?? UNREADABLE_QUERY : null;
  const draftIsSent = draft.draftQ.trim() === params.q;
  const settled = draftIsSent && !results.loading;
  const [checking, setChecking] = useState(false);
  // The backend's verdict on the sent query wins; otherwise the sent query is always checked, and
  // a draft only after a blur. While a note shows, checks follow the edits until a fix silences them.
  function shownIssue(): QueryIssue | null {
    if (settled && rejectedIssue) return rejectedIssue;
    if (settled && results.error === null) return null;
    if (checking || draftIsSent) return findQueryIssue(draft.draftQ);
    return null;
  }
  const queryIssue = shownIssue();
  const exportJob = useSearchExport();
  const ai = useAiSummaryContext();

  // Identity keyed on the canonical query minus page/sort, so paging/sorting
  // keeps the selection while a new community/query/filter clears it.
  const selection = useSelectionContext();
  const selectionIdentity = `${community.slug}?${toQueryString({
    ...params,
    page: 1,
    sort: undefined,
  })}`;
  const { syncSearchIdentity } = selection;
  useEffect(() => {
    syncSearchIdentity(selectionIdentity);
  }, [syncSearchIdentity, selectionIdentity]);

  // An export belongs to the search it was started from: its status and its
  // truncation notice read the window of whatever search is on screen.
  const { reset: resetExport } = exportJob;
  useEffect(() => {
    resetExport();
  }, [resetExport, selectionIdentity]);

  // Once per distinct search (query + filters): paging and sorting don't re-fire,
  // and clearing back to browse resets it. Keyed off resultsParams, not the live
  // params, because useSearch keeps old results on screen while a new search loads.
  const lastSearchTracked = useRef<string | null>(null);
  useEffect(() => {
    const fetched = results.resultsParams;
    if (!results.results || !fetched) return;
    if (!hasActiveSearch(fetched)) {
      lastSearchTracked.current = null;
      return;
    }
    const identity = `${community.slug}?${toQueryString({ ...fetched, page: 1, sort: undefined })}`;
    if (lastSearchTracked.current === identity) return;
    lastSearchTracked.current = identity;
    const { count } = results.results.total;
    track({
      category: "Search",
      action: "Performed",
      name: count === 0 ? "no-results" : "results",
      value: count,
    });
    if (fetched.q) trackSiteSearch(fetched.q, siteSearchCategory(community, fetched), count);
  }, [results.results, results.resultsParams, community]);

  // Kick off the vocabulary fetch on page mount (not on drawer open) via the
  // shared cache, so the Refine button is almost always ready by the time
  // the user reaches for it. The drawer itself never renders a loading
  // state — the trigger is the gate.
  const vocab = useVocabulary(community.vocabularyUrl);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const filterableSchemes = useFilterableSchemes(community, vocab.schemes);

  // Filters on the search, once per distinct search — keyed and deduped like
  // "Search Performed" above, so they count for the search they actually ran on,
  // whether typed, refined in the drawer, or arriving via a deep link /
  // evidence-map jump-in. Each specific value and its category are tracked
  // separately, since Matomo can't roll values up to categories itself. Gated on
  // the vocabulary having settled; if it failed to load, concept filters can't be
  // resolved and are dropped, but country and year still count.
  const lastFiltersTracked = useRef<string | null>(null);
  useEffect(() => {
    const fetched = results.resultsParams;
    if (!results.results || !fetched || vocab.loading) return;
    if (!hasActiveSearch(fetched)) {
      lastFiltersTracked.current = null;
      return;
    }
    const identity = `${community.slug}?${toQueryString({ ...fetched, page: 1, sort: undefined })}`;
    if (lastFiltersTracked.current === identity) return;
    lastFiltersTracked.current = identity;
    const { values, categories } = activeFilters(fetched, filterableSchemes);
    for (const value of values) {
      track({ category: "Filters", action: "Applied", name: value });
    }
    for (const key of categories) {
      track({ category: "Filters", action: "Category Applied", name: key });
    }
  }, [results.results, results.resultsParams, community.slug, vocab.loading, filterableSchemes]);

  // With the vocabulary down every applied URI passes through, so count them all.
  const activeConceptCount = vocab.error
    ? params.conceptFilters.reduce((n, group) => n + group.length, 0)
    : totalSelectedCount(params.conceptFilters, filterableSchemes);
  const activeFilterCount =
    activeConceptCount
    + totalSelectedCountryCount(params.countryCodes)
    + params.wbIncomeGroupIds.length
    + totalSelectedYearCount(params.startYear, params.endYear);

  // Treat clicking Refine like submitting the search bar: commit any pending
  // Q edit before opening the drawer so the drawer's facet-count fetch and
  // the post-Apply navigation reflect what the user has typed.
  function handleOpenDrawer() {
    track({ category: "Filters", action: "Drawer Opened", value: activeFilterCount });
    const committed = draft.commitDraft();
    if (params.q !== committed.q) {
      navigate(
        buildSearchUrl(community.slug, { ...params, ...committed, page: 1 }),
      );
    }
    setDrawerOpen(true);
  }

  // The same ordering the drawer renders from, so the trigger and the drawer's
  // contents can't disagree about whether there is anything to refine by.
  const hasFilterCards =
    orderFilterItems(filterableSchemes, {
      pinned: community.pinnedFilters,
      showCountryDerivedFilters: community.features.countrySearchable,
    }).length > 0;
  const refine = buildRefineConfig(
    vocab,
    hasFilterCards,
    activeFilterCount,
    handleOpenDrawer,
  );

  function handleApplyFilters(next: AppliedFilters) {
    const committed = draft.commitDraft();
    navigate(
      buildSearchUrl(community.slug, {
        ...params,
        ...committed,
        ...next,
        page: 1,
      }),
    );
    setDrawerOpen(false);
  }

  const visualiseOptions = enabledViews(community.features).flatMap(
    (kind): VisualiseOption[] => {
      if (kind === "heat-map") return [{ kind }];
      const defaultAxes = community.defaultEvidenceMapAxes;
      // Nothing to start the axes on; the evidence map page says it isn't configured.
      if (!defaultAxes) return [];
      return [
        {
          kind,
          defaultAxes,
          schemes: filterableSchemes,
          literalAxes: offeredLiteralAxes(community.features),
        },
      ];
    },
  );

  function handleVisualise(choice: VisualiseChoice) {
    track({
      category: VISUALISE_VIEWS[choice.kind].category,
      action: "Visualised From Search",
      name: hasActiveSearch(withoutDefaults(community, params))
        ? "search"
        : "repository",
    });
    navigate(
      choice.kind === "evidence-map"
        ? buildVisualiseUrl(community.slug, params, choice.axes)
        : buildHeatMapUrl(community.slug, params),
    );
  }

  // Hide the bar on the initial browse-mode load so the skeleton owns the
  // full vertical space; show it as soon as there's anything to put in it.
  // Refine living in the meta bar means we also keep the bar visible whenever
  // a usable Refine trigger is offered, so it stays reachable before the first
  // result.
  const showMetaBar =
    results.results !== null ||
    results.error !== null ||
    hasActiveSearch(params) ||
    refine?.disabled === false;

  // Browse mode skips the summary text to avoid duplicating the hero's corpus count.
  const showSummary = hasActiveSearch(params) || results.error !== null;

  function handleDraftChange(value: string) {
    setChecking(queryIssue !== null);
    draft.setDraftQ(value);
  }

  function handleSubmit() {
    const committed = draft.commitDraft();
    navigate(buildSearchUrl(community.slug, { ...params, ...committed, page: 1 }));
  }

  function handlePageChange(page: number) {
    track({ category: "Search", action: "Page Changed", value: page });
    navigate(buildSearchUrl(community.slug, { ...params, page }));
  }

  function handleSortChange(sort: SortOption | undefined) {
    track({ category: "Search", action: "Sort Changed", name: sortKey(sort) });
    const committed = draft.commitDraft();
    navigate(buildSearchUrl(community.slug, { ...params, ...committed, sort, page: 1 }));
  }

  const hasResults = results.results !== null && results.results.references.length > 0;

  // The AI-summary entry point. Requires a configured summariser so users never
  // see placeholder data: unset VITE_SUMMARISER_BASE ⇒ the feature stays hidden
  // (VITE_SUMMARISER_MOCK also enables it for local dev). The ai_summary.writer
  // role gates it per-user (#145).
  const { aiSummaryWriter } = useAuth();
  const aiEnabled = aiSummariesEnabled(community, aiSummaryWriter);

  // Row selection is only offered when a consumer (export or AI summary) can
  // act on it, and the community has opted in via the feature flag.
  const selectable = selectionEnabled(community, aiSummaryWriter);
  const selectionTotal = results.results?.total ?? { count: 0, is_lower_bound: false };
  const selectionCount = selection.count(selectionTotal.count);
  // Checked once everything is selected (via select-all or by ticking every row).
  const allSelected = selectionCount > 0 && selectionCount === selectionTotal.count;
  const someSelected = selectionCount > 0 && !allSelected;
  const selectionStatusLabel = allSelected
    ? `All ${formatTotal(selectionTotal)} selected`
    : `${selectionCount.toLocaleString()} selected`;
  // Any active selection clears; only an empty one selects all (Gmail-style).
  function handleToggleAll() {
    if (selectionCount > 0) {
      track({ category: "Selection", action: "Cleared", value: selectionCount });
      selection.clear();
    } else {
      track({ category: "Selection", action: "Select All", value: selectionTotal.count });
      selection.selectAll();
    }
  }

  // The flag is what still blocks an oversized search on a repository that
  // caps at 10,000, where count is exactly 10,000 and the first test misses.
  const overCap =
    results.results !== null
    && (results.results.total.count > EXPORT_MAX_RESULTS
      || results.results.total.is_lower_bound);
  const exportBusy =
    exportJob.status === "requesting"
    || exportJob.status === "polling"
    || exportJob.status === "downloading";
  const allExportAvailable = hasResults && !overCap;
  // Exclude mode resolves by enumerating every matching id, and that endpoint
  // stops at the result window, so a larger match set would export short.
  const selectionEnumerable =
    selection.mode === "include"
    || (!selectionTotal.is_lower_bound
      && selectionTotal.count <= resultWindow(results.results));
  const selectedExportAvailable =
    selectionCount > 0 && selectionCount <= EXPORT_MAX_RESULTS && selectionEnumerable;
  const capReason = `Over the ${EXPORT_MAX_RESULTS.toLocaleString()} export limit.`;
  // Distinct from the export limit: the selection is small enough to export but
  // the match set is too large to enumerate, so naming the limit would mislead.
  const unreachableReason =
    `Select references individually, or refine to `
    + `${resultWindow(results.results).toLocaleString()} or fewer matches.`;
  // Only offer the scope chooser where selection is available; otherwise the
  // menu exports the whole result set, as before.
  const exportScopes = selectable && hasResults
    ? [
        {
          value: "selected" as const,
          label: `Selected (${selectionCount.toLocaleString()})`,
          available: selectedExportAvailable,
          reason: selectionCount === 0
            ? "Select references to export just those."
            : selectionEnumerable
              ? capReason
              : unreachableReason,
        },
        {
          value: "all" as const,
          label: `All results (${formatTotal(selectionTotal)})`,
          available: allExportAvailable,
          reason: overCap ? capReason : undefined,
        },
      ]
    : undefined;
  const anyScopeAvailable = exportScopes
    ? exportScopes.some((s) => s.available)
    : allExportAvailable;
  // Gate on results.loading too: useSearch keeps prior results visible while
  // a new fetch is in flight, so counts would otherwise reflect the previous
  // search and let an export through against stale state.
  const exportDisabled = exportBusy || results.loading || !anyScopeAvailable;
  const exportTooltip = ((): string | undefined => {
    // Suppress while refetching: would otherwise assert a stale count.
    if (results.loading || anyScopeAvailable) return undefined;
    if (!hasResults) return "No results to export.";
    return `Refine your search — exports are limited to ${EXPORT_MAX_RESULTS.toLocaleString()} references.`;
  })();
  const exportCapNote = exportScopes
    ? `Exports are limited to ${EXPORT_MAX_RESULTS.toLocaleString()} references.`
    : undefined;
  const exportAnnouncement = exportAnnouncementFor(exportJob.status);

  function handleExport(format: ExportFormat, scope: ExportScope) {
    const { query, filters } = toUnpaginatedSearchQuery(
      params,
      community.defaultAnnotations,
    );
    const { label, stem, ext } = EXPORT_FORMATS[format];
    const filename = formatExportFilename(stem, community.slug, ext);
    const selected = scope === "selected";
    const request = selection.toRequest();
    const source = selected
      ? {
          resolveReferenceIds: (signal: AbortSignal) =>
            resolveSelectedReferenceIds(request, query, filters, signal),
        }
      : { query, filters };
    const resultCount = selected ? selectionCount : selectionTotal.count;
    if (format === "excel") {
      exportJob.start({
        format,
        filename,
        formatLabel: label,
        resultCount,
        ...source,
        vocabularyUrl: community.vocabularyUrl,
        vocabularyIds: community.vocabularyIds,
        contextUrl: community.contextUrl,
        variant: community.exportVariant,
        codingInstitution: community.codingInstitution,
        pinnedFilters: community.pinnedFilters,
        identifierColumns: community.exportIdentifiers,
      });
      return;
    }
    const fromSearch = params.q ? ` from search "${params.q}"` : "";
    const subtitle = selected
      ? `${selectionCount.toLocaleString()} selected references${fromSearch}`
      : params.q ? `Search: ${params.q}` : null;
    exportJob.start({
      format,
      filename,
      formatLabel: label,
      resultCount,
      ...source,
      referenceListMeta: {
        title: "Reference list",
        subtitle,
        originUrl: buildSearchUrl(community.slug, params),
      },
    });
  }

  // Terms framing the summary: the free-text query plus any applied concept
  // filters (a map cell arrives here with those filters pre-applied).
  const aiTerms = deriveSummaryTerms(params, vocab.labels);
  const aiTotal = results.results?.total ?? { count: 0, is_lower_bound: false };
  // An active selection scopes the summary to it; otherwise the whole set.
  const summariseSelection = selectionCount > 0;
  const aiEffectiveCount = summariseSelection ? selectionCount : aiTotal.count;
  // One summary at a time: while one is parked in the background (generating or
  // unread) the button stays disabled and the indicator is the only way back.
  // The rest mirror the summariser's limits — one term minimum, 1–50 references.
  const aiDisabledReason =
    ai.status === "generating"
      ? "A summary's still processing - open it to follow along or cancel."
      : ai.minimized
        ? "Your summary's ready - open it from the indicator to read it."
        : aiTerms.length === 0
          ? "Search or filter by a term to summarise."
          : aiEffectiveCount > MAX_SUMMARY_REFERENCES
            ? summariseSelection
              ? `Your selection has ${selectionCount.toLocaleString()} references; AI summaries cover up to ${MAX_SUMMARY_REFERENCES}. Deselect some, or export instead.`
              : selectable
                ? `AI summaries cover up to ${MAX_SUMMARY_REFERENCES} references - refine your search, or select up to ${MAX_SUMMARY_REFERENCES} to summarise.`
                : `AI summaries cover up to ${MAX_SUMMARY_REFERENCES} references - please refine your search.`
            : undefined;
  // A persistent note (below the results) when a too-large selection is why the
  // button is disabled.
  const summarySelectionNote =
    aiEnabled && summariseSelection && selectionCount > MAX_SUMMARY_REFERENCES
      ? `${selectionCount.toLocaleString()} references selected — AI summaries cover up to ${MAX_SUMMARY_REFERENCES}. Narrow your selection, or export instead.`
      : null;

  function handleGenerateSummary() {
    const { query, filters } = toUnpaginatedSearchQuery(
      params,
      community.defaultAnnotations,
    );
    // Snapshot the display context now so a later search can't make it drift.
    ai.generate({
      query,
      filters,
      selection: summariseSelection ? selection.toRequest() : undefined,
      context: {
        terms: aiTerms,
        count: summariseSelection
          ? { count: selectionCount, is_lower_bound: false }
          : aiTotal,
        countNoun: community.copy.countNoun,
      },
      originUrl: buildSearchUrl(community.slug, params),
    });
  }

  const totalPages = browsablePageCount(results.results);

  // Rank rows against the page the visible results were fetched for, not the
  // live URL page, which can run ahead while a refetch is in flight.
  const resultsPage = results.resultsParams?.page ?? params.page;

  // An oversized search ends at a ceiling rather than at its last match, so the
  // disabled Next needs to say why; a reachable search needs no explanation.
  const pageCeilingReason = exceedsResultWindow(results.results)
    ? `Limited to the first ${totalPages.toLocaleString()} pages`
    : undefined;

  // Null on a single page so the grid cell / bottom wrapper don't render empty.
  const paginationEl = results.results && totalPages > 1 ? (
    <Pagination
      currentPage={params.page}
      totalPages={totalPages}
      onPageChange={handlePageChange}
      disabled={results.loading}
      nextDisabledReason={pageCeilingReason}
    />
  ) : null;

  return (
    <div class="search-page">
      {/* Mounted unconditionally: a live region that appears with its text
          already inside is not reliably announced. */}
      <span class="visually-hidden" role="status" aria-live="polite">
        {!results.loading && exceedsResultWindow(results.results)
          ? `Only the first ${totalPages.toLocaleString()} pages of results can be viewed.`
          : ""}
      </span>
      {visualiseBackUrl && (
        <BackLink
          class="search-page__back"
          href={visualiseBackUrl}
          state={backExpansion && mapExpansionState(backExpansion)}
        >
          Back to Visualise
        </BackLink>
      )}
      <section class="search-hero">
        <h1 class="search-hero__title">Search the evidence</h1>
        <p class="search-hero__subtitle">
          {corpus.total
            ? `${formatTotal(corpus.total)} ${community.copy.countNoun} across ${community.copy.corpusDescriptor}`
            : corpus.loading
              ? <span class="search-hero__subtitle--placeholder">Loading…</span>
              : community.name}
        </p>
        <SearchBar
          draftQ={draft.draftQ}
          onDraftQChange={handleDraftChange}
          onBlur={() => setChecking(true)}
          onSubmit={handleSubmit}
          placeholder={community.copy.searchPlaceholder}
          disabled={results.loading && results.results !== null}
          issue={queryIssue}
          // The rejection alert already speaks the sent query's note.
          announceIssue={queryIssue !== rejectedIssue}
        />
      </section>

      {(showSummary || results.results) && (
        <div class="search-results__pagerow">
          <span class="search-results__count" aria-live="polite">
            {showSummary && !rejected
              ? settledError
                ? (
                  <>
                    <span>Couldn't load results.</span>
                    <button
                      type="button"
                      class="search-results__retry"
                      onClick={() => results.retry()}
                    >
                      Try again
                    </button>
                  </>
                )
                : results.loading && results.results === null
                  ? "Searching…"
                  : results.loading
                    ? "Updating results…"
                    : results.results
                      ? formatResultsSummary(results.results.total)
                      : null
              : null}
          </span>
          {paginationEl}
        </div>
      )}

      <section class="search-results">
        {showMetaBar && (
          <div class="search-results__meta">
            <span class="search-results__meta-left">
              {selectable && hasResults && (
                <SelectionHeader
                  checked={allSelected}
                  indeterminate={someSelected}
                  onToggle={handleToggleAll}
                  countLabel={selectionCount > 0 ? selectionStatusLabel : ""}
                />
              )}
              {selectable
                && hasResults
                && (aiEnabled || community.features.exportsEnabled) && (
                  <span class="search-results__meta-div" aria-hidden="true" />
                )}
              {aiEnabled && hasResults && (
                <AiSummaryButton
                  onClick={handleGenerateSummary}
                  disabled={aiDisabledReason !== undefined}
                  disabledReason={aiDisabledReason}
                />
              )}
              {results.results && exportJob.status === "error" && (
                <span class="search-results__export-status" role="alert">
                  {exportJob.errorMessage ?? "Export failed."}
                </span>
              )}
              {results.results
                && exportJob.status === "done"
                && exportJob.truncated && (
                <span class="search-results__export-status" role="alert">
                  {`Only the first ${resultWindow(results.results).toLocaleString()} references were exported.`}
                </span>
              )}
              {results.results && (
                <span class="visually-hidden" role="status" aria-live="polite">
                  {exportAnnouncement}
                </span>
              )}
              {results.results && community.features.exportsEnabled && (
                <ExportMenu
                  disabled={exportDisabled}
                  status={exportJob.status}
                  onExport={handleExport}
                  disabledReason={exportTooltip}
                  scopes={exportScopes}
                  capNote={exportCapNote}
                />
              )}
            </span>
            {(refine || results.results) && (
              <span class="search-results__meta-right">
                {visualiseOptions.length > 0 && results.results && (
                  <VisualiseMenu
                    key={community.slug}
                    total={results.results.total}
                    loading={results.loading}
                    scoped={hasActiveSearch(params)}
                    countNoun={community.copy.countNoun}
                    options={visualiseOptions}
                    onVisualise={handleVisualise}
                  />
                )}
                {refine && (
                  <RefineButton
                    count={refine.count}
                    disabled={refine.disabled}
                    disabledReason={refine.disabledReason}
                    onClick={refine.onClick}
                  />
                )}
                {results.results && (
                  <SortDropdown
                    value={params.sort}
                    onChange={handleSortChange}
                    disabled={results.loading}
                  />
                )}
              </span>
            )}
          </div>
        )}

        <div
          class={`search-results__list${
            results.loading && results.results !== null ? " is-updating" : ""
          }`}
        >
          {results.results === null && results.loading && (
            <div class="search-results__skeleton" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} class="search-results__skeleton-row" />
              ))}
            </div>
          )}

          {rejectedIssue && (
            <div class="search-results__rejected">
              {/* Names the sent query's problem, so edits never change it and re-fire the alert. */}
              <div role="alert">
                <p class="search-results__rejected-title">The query couldn’t be run</p>
                <p class="visually-hidden">{spokenIssue(rejectedIssue)}</p>
              </div>
              <p class="search-results__rejected-body">
                {queryIssue ? "Fix the issue above, then search again." : "Search again to run your edited query."}
              </p>
            </div>
          )}

          {results.results && results.results.references.length === 0 && (
            <div class="search-results__empty">
              No matches. Try a broader query or clear the year range.
            </div>
          )}

          {results.results?.references.map((ref, index) => (
            <ResultRow
              key={ref.id}
              communitySlug={community.slug}
              vocabularyIds={community.vocabularyIds}
              vocabularyUrl={community.vocabularyUrl}
              reference={ref}
              // 1-based rank across pages, for click-through-by-position.
              position={(resultsPage - 1) * RESULTS_PER_PAGE + index + 1}
              codingInstitution={community.codingInstitution}
              findingsAndEstimates={community.features.findingsAndEstimates}
              pillExcludedSchemes={community.pillExcludedSchemes}
              selectable={selectable}
              selected={selection.isSelected(ref.id)}
              onToggle={() => {
                track({
                  category: "Selection",
                  action: "Toggled",
                  name: selection.isSelected(ref.id) ? "deselect" : "select",
                });
                selection.toggle(ref.id);
              }}
            />
          ))}
        </div>
      </section>

      {summarySelectionNote && (
        <p class="search-results__selection-note" role="status">
          {summarySelectionNote}
        </p>
      )}

      {paginationEl && (
        <div class="search-results__pager">{paginationEl}</div>
      )}

      {!vocab.loading && (
        // Keyed on the committed query so Back with the drawer open re-seeds the draft.
        <FilterDrawer
          key={canonicalQs}
          open={drawerOpen}
          title={community.copy.drawerTitle}
          countNoun={community.copy.countNoun}
          showCountryDerivedFilters={community.features.countrySearchable}
          pinnedFilters={community.pinnedFilters}
          collapsibleConceptFilters={community.features.ancestorClosedCodings}
          schemes={vocab.error ? null : filterableSchemes}
          appliedConceptFilters={params.conceptFilters}
          appliedCountryCodes={params.countryCodes}
          appliedWbIncomeGroupIds={params.wbIncomeGroupIds}
          appliedStartYear={params.startYear}
          appliedEndYear={params.endYear}
          params={params}
          onApply={handleApplyFilters}
          onCancel={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}
