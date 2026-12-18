import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/preact";
import Router from "preact-router";
import { SearchPage } from "@/pages/SearchPage";
import {
  mapExpansionFromState,
  mapExpansionState,
} from "@/services/evidenceMap";
import { CommunityProvider } from "@/community/CommunityContext";
import { AuthProvider } from "@/auth/AuthContext";
import { AiSummaryProvider } from "@/components/ai-summary/AiSummaryProvider";
import { SelectionProvider } from "@/components/search/SelectionProvider";
import type { SearchResult } from "@/types/models";
import { ApiError } from "@/api/client";
import {
  OUTCOME_SCHEME_FIXTURE,
  URI_LEARNING,
  URI_RETURNS,
  URI_ACCESS,
  keywordSearchButton,
  searchFilters,
} from "../components/filters/fixtures";

function searchPageTree() {
  return (
    <AuthProvider>
      <CommunityProvider>
        <AiSummaryProvider>
          <SelectionProvider>
            <SearchPage />
          </SelectionProvider>
        </AiSummaryProvider>
      </CommunityProvider>
    </AuthProvider>
  );
}

function renderSearchPage() {
  return render(searchPageTree());
}

vi.mock("@/services/apiClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/apiClient")>();
  return {
    ...actual,
    searchReferences: vi.fn(),
    requestSearchExport: vi.fn(),
    getSearchExport: vi.fn(),
  };
});

vi.mock("@/services/export/export", () => ({
  exportReferencesToExcel: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/services/export/risExport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/export/risExport")>()),
  downloadReferenceListPdf: vi.fn().mockResolvedValue(undefined),
}));

// useVocabulary is mocked so we don't fire real fetches at the stubbed
// VITE_ESEA_VOCABULARY_URL during tests. The default below leaves the hook
// loading, so Refine is disabled and on a bare browse load the meta bar holding
// it stays hidden until results land. Tests that exercise the drawer override
// this.
vi.mock("@/hooks/useVocabulary", () => ({
  useVocabulary: vi.fn(),
}));

// Real communities by default; a test can swap in a variant none of them ship.
const communityOverride = vi.hoisted(() => ({ current: null as Community | null }));
vi.mock("@/services/communities", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/communities")>();
  return {
    ...actual,
    findCommunity: (slug: string) =>
      communityOverride.current ?? actual.findCommunity(slug),
  };
});

import {
  searchReferences,
  requestSearchExport,
  getSearchExport,
} from "@/services/apiClient";
import { useVocabulary } from "@/hooks/useVocabulary";
import { downloadReferenceListPdf } from "@/services/export/risExport";
import { findCommunity } from "@/services/communities";
import type { Community } from "@/types/models";
import { makeVocabResult } from "../fixtures";
const mockSearch = vi.mocked(searchReferences);
const mockRequestExport = vi.mocked(requestSearchExport);
const mockGetExport = vi.mocked(getSearchExport);
const mockVocab = vi.mocked(useVocabulary);

function silentVocab(): ReturnType<typeof useVocabulary> {
  return makeVocabResult({ loading: true });
}

function vocabWith(schemes: typeof OUTCOME_SCHEME_FIXTURE[]): ReturnType<typeof useVocabulary> {
  return makeVocabResult({ schemes });
}

function makeResult(count: number, ids: string[] = [], isLowerBound = false): SearchResult {
  return {
    total: { count, is_lower_bound: isLowerBound },
    page: { count: ids.length, number: 1 },
    references: ids.map((id) => ({
      id,
      visibility: "public",
      identifiers: null,
      enhancements: [
        {
          id: `e-${id}`, reference_id: id, source: "test",
          visibility: "public", robot_version: null, derived_from: null,
          created_at: "2024-01-01",
          content: {
            enhancement_type: "bibliographic",
            authorship: null, cited_by_count: null,
            created_date: null, updated_date: null,
            publication_date: null, publication_year: 2020,
            publisher: null, title: `Title ${id}`,
            pagination: null, publication_venue: null,
          },
        },
      ],
    })),
  };
}

const rejection = () => new ApiError(400, "Bad Query String");

// Route mock by query: undefined q → corpus fetch, string q → results fetch.
// In browse mode both fetches pass q=undefined, so corpus defaults to mirror
// results (they're the same call semantically; the distinction only matters
// when tests want to diverge them, e.g. the corpus-failure test).
function mockBoth(opts: {
  corpus?: SearchResult | Error;
  results?: SearchResult | Error;
}) {
  const results = opts.results ?? makeResult(5721, ["r1", "r2", "r3"]);
  const corpus = opts.corpus ?? results;
  mockSearch.mockImplementation((q) => {
    const value = q === undefined ? corpus : results;
    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  });
}

beforeEach(() => {
  mockSearch.mockReset();
  mockRequestExport.mockReset();
  mockGetExport.mockReset();
  mockVocab.mockReset().mockReturnValue(silentVocab());
  communityOverride.current = null;
  history.replaceState(null, "", "/esea");
});

describe("SearchPage", () => {
  test("browse mode on mount: hero shows corpus count, rows render, meta-bar shows sort but no summary", async () => {
    // Browse mode: corpus and search fetches are identical (both q=undefined),
    // so corpus defaults to mirror results.
    mockBoth({ results: makeResult(5721, ["r1", "r2", "r3"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.getByText(/5,721 investigations across education research/i)).toBeInTheDocument();
    // Summary text only renders when narrowed; browse mode shows the bar
    // with just the sort dropdown so users can flip relevance ↔ newest.
    expect(screen.queryByText(/results for/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/sort results/i)).toBeInTheDocument();
  });

  test("pager offers only the pages the backend can serve, not the total's worth", async () => {
    // 20,000 results imply 1,000 pages; the backend's window serves 500.
    const clamped = makeResult(20000, ["r1"]);
    clamped.page.max_result_window = 10000;
    mockBoth({ results: clamped });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    // Top and bottom pagers both render, hence the All queries.
    expect(screen.getAllByRole("button", { name: "Page 500" })).not.toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: "Page 1000" })).toHaveLength(0);
  });

  test("explains the ceiling on the last servable page of an oversized search", async () => {
    history.replaceState(null, "", "/esea?q=education&page=500");
    // 20,000 matches imply 1,000 pages; only 500 can be served, so page 500 is
    // a ceiling with matches behind it, not the end of the results.
    const clamped = makeResult(20000, ["r1"]);
    clamped.page.max_result_window = 10000;
    mockBoth({ results: clamped });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    const next = screen.getAllByRole("button", { name: "Next page" })[0];
    expect(next).toBeDisabled();
    expect(next.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toMatch(
      /first 500 pages/i,
    );
  });

  test("keeps the announcement region mounted before results arrive", async () => {
    // A live region inserted with its text already inside is not reliably
    // announced, so the region has to exist before the first result lands.
    mockSearch.mockImplementation(() => new Promise(() => {})); // never resolves
    const { container } = renderSearchPage();

    await waitFor(() =>
      expect(container.querySelector('[role="status"]')).toBeInTheDocument(),
    );
    // Empty while loading: present, but asserting nothing yet.
    expect(container.querySelector('[role="status"]')?.textContent).toBe("");
  });

  test("announces the ceiling to assistive tech, on any page, without showing it", async () => {
    // The tooltip is hover-only and its bubble is aria-hidden, so the fact also
    // goes in the already-announced count region as screen-reader-only text.
    history.replaceState(null, "", "/esea?q=education");
    const clamped = makeResult(20000, ["r1"]);
    clamped.page.max_result_window = 10000;
    mockBoth({ results: clamped });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    const note = screen.getByText(/only the first 500 pages of results/i);
    expect(note).toHaveClass("visually-hidden");
    // Page 1, so the tooltip is not in play: this is the only carrier here.
    expect(
      screen.getAllByRole("button", { name: "Next page" })[0],
    ).toBeEnabled();
  });

  test("announces the ceiling in browse mode too, where no count is shown", async () => {
    mockBoth({ results: makeResult(120152, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.getByText(/only the first 500 pages of results/i)).toHaveClass(
      "visually-hidden",
    );
    expect(screen.queryByText(/120,152 results/i)).not.toBeInTheDocument();
  });

  test("says nothing to assistive tech when every match is reachable", async () => {
    history.replaceState(null, "", "/esea?q=phonics");
    mockBoth({ results: makeResult(47, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.queryByText(/only the first/i)).not.toBeInTheDocument();
  });

  test("stays quiet on the genuine last page of a reachable search", async () => {
    history.replaceState(null, "", "/esea?q=phonics&page=3");
    mockBoth({ results: makeResult(47, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    const next = screen.getAllByRole("button", { name: "Next page" })[0];
    expect(next).toBeDisabled();
    expect(next.closest("[data-tooltip]")).toBeNull();
  });

  test("sort change navigates to URL with new alias and resets page to 1", async () => {
    history.replaceState(null, "", "/esea?q=phonics&page=3");
    mockBoth({ results: makeResult(47, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/sort results/i), {
      target: { value: "newest" },
    });

    await waitFor(() => expect(window.location.search).toContain("sort=newest"));
    expect(window.location.search).toContain("q=phonics");
    expect(window.location.search).not.toContain("page=");
  });

  test("sort dropdown reflects current URL sort param", async () => {
    history.replaceState(null, "", "/esea?sort=oldest");
    mockBoth({ results: makeResult(47, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    const select = screen.getByLabelText(/sort results/i) as HTMLSelectElement;
    expect(select.value).toBe("oldest");
  });

  test("clearing sort to Relevance drops the URL param", async () => {
    history.replaceState(null, "", "/esea?q=phonics&sort=newest");
    mockBoth({ results: makeResult(3, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/sort results/i), {
      target: { value: "" },
    });

    await waitFor(() => expect(window.location.search).not.toContain("sort="));
    expect(window.location.search).toContain("q=phonics");
  });

  test("year-only filter contributes to Refine badge, not the meta-bar text", async () => {
    history.replaceState(null, "", "/esea?start_year=2015");
    mockVocab.mockReturnValue(vocabWith([OUTCOME_SCHEME_FIXTURE]));
    mockBoth({ results: makeResult(120, ["r1"]) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.queryByText(/from 2015/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/results for/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Refine\s*1/ })).toBeInTheDocument();
  });

  test("URL params on mount drive the fetch", async () => {
    history.replaceState(null, "", "/esea?q=phonics&start_year=2015&page=2");
    mockBoth({ results: makeResult(47, ["r1"]) });
    renderSearchPage();

    await waitFor(() => {
      const queryCall = mockSearch.mock.calls.find(
        ([q, opts]) => q === "phonics" && opts?.page === 2,
      );
      expect(queryCall).toBeDefined();
      expect(queryCall![1]).toMatchObject({ startYear: 2015, page: 2 });
    });
  });

  test("submitting a query updates URL via pushState and changes meta-bar", async () => {
    // Browse-mode (q=undefined) serves both corpus and initial search,
    // returning the same 5,721-count page with r1 visible. Post-submit
    // search (q="phonics") returns a swapped-in 3-result payload.
    let postSubmitResponse: SearchResult = makeResult(0, []);
    mockSearch.mockImplementation((q) => {
      if (q === undefined) return Promise.resolve(makeResult(5721, ["r1"]));
      return Promise.resolve(postSubmitResponse);
    });

    renderSearchPage();
    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.getByText(/5,721 investigations/i)).toBeInTheDocument();

    postSubmitResponse = makeResult(3, ["r2"]);
    fireEvent.input(screen.getByRole("searchbox"), { target: { value: "phonics" } });
    fireEvent.click(screen.getByRole("button", { name: /search/i }));

    await waitFor(() =>
      expect(screen.getByText("results")).toHaveTextContent(/3 results/i)
    );
    expect(window.location.search).toBe("?q=phonics");
    // Corpus subtitle is unchanged throughout the transition.
    expect(screen.getByText(/5,721 investigations/i)).toBeInTheDocument();
  });

  test("submitting a query preserves an existing sort selection", async () => {
    history.replaceState(null, "", "/esea?sort=newest");
    mockBoth({ results: makeResult(3, ["r1"]) });

    renderSearchPage();
    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

    fireEvent.input(screen.getByRole("searchbox"), { target: { value: "phonics" } });
    fireEvent.click(screen.getByRole("button", { name: /search/i }));

    await waitFor(() => expect(window.location.search).toContain("q=phonics"));
    expect(window.location.search).toContain("sort=newest");
    expect(window.location.search).not.toContain("page=");
  });

  test("invalid URL params canonicalize via replaceState exactly once", async () => {
    const replaceSpy = vi.spyOn(history, "replaceState");
    history.replaceState(null, "", "/esea?q=%20phonics%20&page=abc");
    replaceSpy.mockClear();
    mockBoth({ results: makeResult(1, []) });

    renderSearchPage();
    await waitFor(() => {
      expect(window.location.search).toBe("?q=phonics");
    });
    expect(replaceSpy).toHaveBeenCalledTimes(1);
    replaceSpy.mockRestore();
  });

  test("Record / Opened reports 1-based rank across pages", async () => {
    // Page 2 rows rank from 21, not from 1: pins the (page - 1) * 20 + index
    // math against a regression to page.count (the current page's hit count).
    history.replaceState(null, "", "/esea?q=phonics&page=2");
    mockBoth({ results: makeResult(47, ["r1", "r2", "r3"]) });
    window._paq = [];
    renderSearchPage();
    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("link", { name: "Title r1" }));

    const opened = (window._paq ?? []).filter(
      (e) => e[0] === "trackEvent" && e[1] === "Record" && e[2] === "Opened",
    );
    expect(opened).toEqual([["trackEvent", "Record", "Opened", undefined, 21]]);
    window._paq = undefined;
  });

  describe("search tracking", () => {
    const searchHits = () =>
      (window._paq ?? []).filter(
        (e) =>
          e[0] === "trackSiteSearch" ||
          (e[0] === "trackEvent" && e[1] === "Search" && e[2] === "Performed"),
      );

    beforeEach(() => {
      window._paq = [];
      return () => {
        window._paq = undefined;
      };
    });

    test("records the keyword, community and result count", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: makeResult(47, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      expect(searchHits()).toEqual([
        ["trackEvent", "Search", "Performed", "results", 47],
        ["trackSiteSearch", "phonics", "esea", 47],
      ]);
    });

    test("records a zero-result keyword with a count of 0", async () => {
      history.replaceState(null, "", "/esea?q=xyzzy");
      mockBoth({ results: makeResult(0, []) });
      renderSearchPage();
      await waitFor(() => expect(searchHits()).toHaveLength(2));

      expect(searchHits()).toContainEqual(["trackSiteSearch", "xyzzy", "esea", 0]);
    });

    test("paging the same search doesn't record it again", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: makeResult(47, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getAllByRole("button", { name: "Page 2" })[0]);
      await waitFor(() =>
        expect(mockSearch.mock.calls.some(([, opts]) => opts?.page === 2)).toBe(true),
      );
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      expect(searchHits().filter((e) => e[0] === "trackSiteSearch")).toHaveLength(1);
    });

    test("marks a keyword searched with filters as filtered", async () => {
      history.replaceState(null, "", "/esea?q=phonics&start_year=2026");
      mockBoth({ results: makeResult(0, []) });
      renderSearchPage();
      await waitFor(() => expect(searchHits()).toHaveLength(2));

      expect(searchHits()).toContainEqual(["trackSiteSearch", "phonics", "esea · filtered", 0]);
    });

    test("doesn't count the community's default filters as filtered", async () => {
      const endYear = new Date().getFullYear() + 1;
      history.replaceState(null, "", `/destiny?q=phonics&end_year=${endYear}`);
      mockBoth({ results: makeResult(12, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      expect(searchHits()).toContainEqual(["trackSiteSearch", "phonics", "destiny", 12]);
    });

    test("records the same search again after clearing back to browse", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: makeResult(47, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(searchHits()).toHaveLength(2));

      const searchbox = screen.getByRole("searchbox");
      const submit = screen.getByRole("button", { name: /search/i });
      fireEvent.input(searchbox, { target: { value: "" } });
      fireEvent.click(submit);
      await waitFor(() => expect(mockSearch.mock.calls.at(-1)?.[0]).toBeUndefined());
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.input(searchbox, { target: { value: "phonics" } });
      fireEvent.click(submit);

      await waitFor(() =>
        expect(searchHits().filter((e) => e[0] === "trackSiteSearch")).toEqual([
          ["trackSiteSearch", "phonics", "esea", 47],
          ["trackSiteSearch", "phonics", "esea", 47],
        ]),
      );
    });

    test("a filter-only search sends no site search keyword", async () => {
      history.replaceState(null, "", "/esea?start_year=2015");
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(searchHits()).toHaveLength(1));

      expect(searchHits()).toEqual([
        ["trackEvent", "Search", "Performed", "results", 120],
      ]);
    });
  });

  test("filter events emit for a filter arriving via the URL (deep link)", async () => {
    // A concept filter present in the URL — a shared link, bookmark, or map
    // jump-in — is counted for the search it runs on, not only when picked in
    // the drawer: the specific value and its category are tracked separately.
    history.replaceState(null, "", `/esea?concept=${encodeURIComponent(URI_LEARNING)}`);
    mockVocab.mockReturnValue(vocabWith([OUTCOME_SCHEME_FIXTURE]));
    mockBoth({ results: makeResult(7, ["r1"]) });
    window._paq = [];
    renderSearchPage();
    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

    const filterEvents = (window._paq ?? []).filter(
      (e) => e[0] === "trackEvent" && e[1] === "Filters" && e[2] !== "Drawer Opened",
    );
    expect(filterEvents).toEqual([
      ["trackEvent", "Filters", "Applied", "Educational Outcomes and Learning", undefined],
      ["trackEvent", "Filters", "Category Applied", "Outcome", undefined],
    ]);
    window._paq = undefined;
  });

  test("filter events wait for the vocabulary", async () => {
    // Tracking before it lands would drop the concept filter and never revisit.
    history.replaceState(null, "", `/esea?concept=${encodeURIComponent(URI_LEARNING)}`);
    mockBoth({ results: makeResult(7, ["r1"]) });
    window._paq = [];
    const { rerender } = renderSearchPage();
    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    const filterEvents = () =>
      (window._paq ?? []).filter(
        (e) => e[0] === "trackEvent" && e[1] === "Filters" && e[2] !== "Drawer Opened",
      );
    expect(filterEvents()).toEqual([]);

    mockVocab.mockReturnValue(vocabWith([OUTCOME_SCHEME_FIXTURE]));
    rerender(searchPageTree());
    expect(filterEvents()).toEqual([
      ["trackEvent", "Filters", "Applied", "Educational Outcomes and Learning", undefined],
      ["trackEvent", "Filters", "Category Applied", "Outcome", undefined],
    ]);
    window._paq = undefined;
  });

  test("unknown community renders NotFoundPage", () => {
    history.replaceState(null, "", "/unknown-slug");
    renderSearchPage();
    expect(screen.getByRole("heading", { name: /not found/i })).toBeInTheDocument();
  });

  test("corpus total failure: subtitle falls back to name only (non-browse URL avoids collision)", async () => {
    // Start in a non-browse URL so results-fetch q is "phonics" (success)
    // while corpus-fetch q is undefined (fails). Browse mode would collapse
    // the two fetches into identical calls and the test would be ambiguous.
    history.replaceState(null, "", "/esea?q=phonics");
    mockSearch.mockImplementation((q) => {
      if (q === undefined) return Promise.reject(new Error("corpus failed"));
      return Promise.resolve(makeResult(1, ["r1"]));
    });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.getByText(/Education/)).toBeInTheDocument();
    expect(screen.queryByText(/investigations across/i)).not.toBeInTheDocument();
  });

  test("corpus subtitle suffixes '+' when total.is_lower_bound is true", async () => {
    mockBoth({ results: makeResult(10000, ["r1"], true) });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.getByText(/10,000\+ investigations across Education/i)).toBeInTheDocument();
  });

  test("results meta-bar suffixes '+' when total.is_lower_bound is true", async () => {
    history.replaceState(null, "", "/esea?q=education");
    mockBoth({
      corpus: makeResult(5721, ["c1"]),
      results: makeResult(10000, ["r1"], true),
    });
    renderSearchPage();

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(screen.getByText("results")).toHaveTextContent(/10,000\+ results/i);
  });

  test("changing sort commits an unsubmitted draft query", async () => {
    // Regression: previously the sort dropdown navigated using URL params
    // only, dropping any text edits the user hadn't yet submitted.
    mockBoth({ results: makeResult(5721, ["r1"]) });
    renderSearchPage();
    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

    fireEvent.input(screen.getByRole("searchbox"), { target: { value: "literacy" } });

    fireEvent.change(screen.getByLabelText(/sort results/i), { target: { value: "oldest" } });

    await waitFor(() => expect(window.location.search).toContain("sort=oldest"));
    expect(window.location.search).toContain("q=literacy");
  });

  test("draft Q resyncs when the URL changes externally (back/forward)", async () => {
    history.replaceState(null, "", "/esea?q=alpha");
    mockBoth({ results: makeResult(5721, ["r1"]) });
    renderSearchPage();
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveValue("alpha"));

    history.pushState(null, "", "/esea?q=beta&start_year=2020");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveValue("beta"));
  });

  test("search failure: renders retry, retry refetches without URL change", async () => {
    history.replaceState(null, "", "/esea?q=phonics");
    const pushSpy = vi.spyOn(history, "pushState");
    mockSearch.mockRejectedValue(new Error("search failed"));
    renderSearchPage();

    await waitFor(() => expect(screen.getByText(/couldn't load results/i)).toBeInTheDocument());
    const retryButton = screen.getByRole("button", { name: /try again/i });

    pushSpy.mockClear();
    mockSearch.mockResolvedValue(makeResult(1, ["r1"]));
    fireEvent.click(retryButton);

    await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });

  describe("query issues", () => {
    test("a rejected query shows its note and the couldn't-be-run panel", async () => {
      history.replaceState(null, "", "/esea");
      mockSearch.mockImplementation((q) =>
        q === "phonics AND" ? Promise.reject(rejection()) : Promise.resolve(makeResult(1, ["r1"])),
      );
      renderSearchPage();
      // Submitted with Enter and no blur, so only the rejection can show the note.
      const field = screen.getByRole("searchbox");
      fireEvent.input(field, { target: { value: "phonics AND" } });
      fireEvent.submit(field.closest("form")!);

      const panel = await screen.findByRole("alert");
      expect(panel).toHaveTextContent("The query couldn’t be run");
      expect(panel).toHaveTextContent("The query can’t end with AND. Add a term after it or remove it.");
      expect(screen.getByText("Fix the issue above, then search again.")).toBeInTheDocument();
      expect(screen.getByText("The query can’t end with AND")).toBeInTheDocument();
      expect(screen.getByRole("searchbox")).toBeInvalid();
      expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
    });

    test("a rejection no check explains shows the generic note", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: rejection() });
      renderSearchPage();

      expect(await screen.findByText("Part of this query can’t be searched")).toBeInTheDocument();
    });

    test("a rejection is announced once, by the alert, and a later note by the search bar", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: rejection() });
      renderSearchPage();
      expect(await screen.findByRole("alert")).toHaveTextContent("Part of this query can’t be searched.");
      const barStatus = within(screen.getByRole("search")).getByRole("status");
      expect(barStatus).toBeEmptyDOMElement();

      const field = screen.getByRole("searchbox");
      fireEvent.input(field, { target: { value: "(phonics" } });
      fireEvent.blur(field);
      expect(barStatus).toHaveTextContent("A bracket isn’t closed. Add a ) for each (.");
    });

    test("a server error offers Try again and keeps the note, with no panel", async () => {
      history.replaceState(null, "", "/esea?q=phonics%20AND");
      mockBoth({ results: new ApiError(500, "boom") });
      renderSearchPage();

      expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
      expect(screen.queryByText("The query couldn’t be run")).not.toBeInTheDocument();
      expect(screen.getByText("The query can’t end with AND")).toBeInTheDocument();
    });

    test("a note waits for the search box to lose focus, then follows edits until the query is fixed", () => {
      history.replaceState(null, "", "/esea");
      mockBoth({});
      renderSearchPage();
      const field = screen.getByRole("searchbox");

      fireEvent.input(field, { target: { value: "phonics AND" } });
      expect(screen.queryByText("The query can’t end with AND")).not.toBeInTheDocument();
      fireEvent.blur(field);
      expect(screen.getByText("The query can’t end with AND")).toBeInTheDocument();

      fireEvent.input(field, { target: { value: "(phonics AND" } });
      expect(screen.getByText("A bracket isn’t closed")).toBeInTheDocument();
      fireEvent.input(field, { target: { value: "phonics AND reading" } });
      expect(field).not.toBeInvalid();
      fireEvent.input(field, { target: { value: "phonics AND reading AND" } });
      expect(field).not.toBeInvalid();
      fireEvent.blur(field);
      expect(screen.getByText("The query can’t end with AND")).toBeInTheDocument();
    });

    test("a flagged query sent with Enter shows its note while the search runs", async () => {
      history.replaceState(null, "", "/esea");
      mockSearch.mockImplementation((q) =>
        q === "phonics AND" ? new Promise(() => {}) : Promise.resolve(makeResult(1, ["r1"])),
      );
      renderSearchPage();
      const field = screen.getByRole("searchbox");
      fireEvent.input(field, { target: { value: "phonics AND" } });
      fireEvent.submit(field.closest("form")!);

      expect(await screen.findByText("The query can’t end with AND")).toBeInTheDocument();
    });

    test("a query opened from a link shows its note while the search runs", () => {
      history.replaceState(null, "", "/esea?q=phonics%20AND");
      mockSearch.mockReturnValue(new Promise(() => {}));
      renderSearchPage();

      expect(screen.getByText("The query can’t end with AND")).toBeInTheDocument();
    });

    test("an accepted query shows no note, even one a check flags", async () => {
      history.replaceState(null, "", "/esea?q=phonics%20AND");
      mockBoth({ results: makeResult(1, ["r1"]) });
      renderSearchPage();

      await screen.findByText("Title r1");
      expect(screen.queryByText("The query can’t end with AND")).not.toBeInTheDocument();
    });

    test("after a rejection the note and the panel's advice follow the draft, and the alert stays on the sent query", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockSearch.mockImplementation((q) =>
        q === "phonics" ? Promise.reject(rejection()) : Promise.resolve(makeResult(1, ["r1"])),
      );
      renderSearchPage();
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Part of this query can’t be searched.");
      const announced = alert.textContent;
      const field = screen.getByRole("searchbox");

      fireEvent.input(field, { target: { value: "(phonics" } });
      expect(screen.getByText("A bracket isn’t closed")).toBeInTheDocument();
      expect(screen.getByText("Fix the issue above, then search again.")).toBeInTheDocument();
      expect(alert.textContent).toBe(announced);

      // Trimmed on submit, so this is still the rejected query.
      fireEvent.input(field, { target: { value: "phonics " } });
      expect(screen.getByText("Part of this query can’t be searched")).toBeInTheDocument();

      fireEvent.input(field, { target: { value: "reading" } });
      expect(field).not.toBeInvalid();
      expect(screen.getByText("Search again to run your edited query.")).toBeInTheDocument();
      expect(alert.textContent).toBe(announced);
      fireEvent.click(screen.getByRole("button", { name: /search/i }));
      await screen.findByText("Title r1");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(field).not.toBeInvalid();
    });

    test("a new search after a rejection neither renames the alert nor flashes a load failure", async () => {
      history.replaceState(null, "", "/esea?q=phonics%20AND");
      mockSearch.mockImplementation((q) =>
        q === "phonics AND" ? Promise.reject(rejection()) : Promise.resolve(makeResult(1, ["r1"])),
      );
      renderSearchPage();
      const alert = await screen.findByRole("alert");
      const announced = alert.textContent;
      const added: string[] = [];
      const observer = new MutationObserver((records) =>
        records.forEach((r) => r.addedNodes.forEach((n) => added.push(n.textContent ?? ""))),
      );
      observer.observe(document.body, { childList: true, subtree: true });

      fireEvent.input(screen.getByRole("searchbox"), { target: { value: "reading" } });
      fireEvent.click(screen.getByRole("button", { name: /search/i }));
      await screen.findByText("Title r1");
      observer.disconnect();
      // A removed node keeps its last text.
      expect(alert.textContent).toBe(announced);
      expect(added.join(" ")).not.toMatch(/Couldn't load results/);
    });
  });

  test("renders summary line when only facets are set (no q, no years)", async () => {
    // Issue #62 regression: a facet-only URL must trigger showSummary/showMetaBar,
    // otherwise filtered results render under the browse-mode hero with no count.
    // Asserts via class scope because the facet-only summary text has no q/year
    // discriminator and the count + " results" text live in sibling elements.
    history.replaceState(null, "", "/esea?concept=EducationLevelScheme%2FC00002");
    mockBoth({ results: makeResult(7, ["r1"]) });
    const { container } = renderSearchPage();
    await waitFor(() => {
      const summary = container.querySelector(".search-results__count");
      expect(summary).toBeInTheDocument();
      expect(summary).toHaveTextContent(/7\s*results/);
    });
  });

  test("renders meta bar in loading state when only facets are set", async () => {
    // The summary-line test mocks resolved results, which satisfies showMetaBar
    // via results.results !== null regardless of the facets gate. This test
    // pins the harder case: the facets gate alone must fire showMetaBar while
    // the fetch is still in flight, otherwise a facet URL loads under the
    // browse-mode hero with no indication that a filter is active.
    history.replaceState(null, "", "/esea?concept=EducationLevelScheme%2FC00002");
    mockSearch.mockImplementation((_q, filters) => {
      // Corpus call has no annotation filter; the search call carries the
      // community annotations. Hang the search; let the corpus resolve so
      // the hero settles.
      if (!filters?.annotation || filters.annotation.length === 0) {
        return Promise.resolve(makeResult(5721, ["corpus-ref"]));
      }
      return new Promise(() => {}); // never resolves
    });
    const { container } = renderSearchPage();
    await waitFor(() => {
      expect(container.querySelector(".search-results__meta")).toBeInTheDocument();
    });
    expect(screen.getByText(/searching/i)).toBeInTheDocument();
  });

  // DESTINY seeds a publication-year cap; ESEA seeds nothing.
  describe("community search defaults", () => {
    const cap = String(new Date().getFullYear() + 1);

    test("a bare visit is redirected to the community's default filters, and fetches once", async () => {
      history.replaceState(null, "", "/destiny");
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();

      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
      expect(new URLSearchParams(window.location.search).get("end_year")).toBe(
        cap,
      );
      // The redirect happens before the first fetch, so no request goes out
      // uncapped: every search call carries the cap.
      for (const [, opts] of mockSearch.mock.calls) {
        if (opts?.page !== undefined) expect(opts.endYear).toBe(Number(cap));
      }
    });

    test("a community without defaults is left on its bare URL", async () => {
      history.replaceState(null, "", "/esea");
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();

      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
      expect(window.location.search).toBe("");
    });

    // A URL that already says something is a search in its own right — a map
    // cell deep-link, a shared link, a reload after the cap was cleared — and
    // must not acquire a year bound nobody asked for.
    test.each([
      { label: "a map cell deep-link", search: `?concept=${encodeURIComponent(URI_LEARNING)}` },
      { label: "a shared query", search: "?q=heat" },
      { label: "a start year alone", search: "?start_year=1990" },
    ])("$label is not seeded", async ({ search }) => {
      history.replaceState(null, "", `/destiny${search}`);
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();

      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
      expect(new URLSearchParams(window.location.search).get("end_year")).toBeNull();
    });

    test("clearing the seeded cap sticks — it is not written back on the next navigation", async () => {
      history.replaceState(null, "", "/destiny");
      mockVocab.mockReturnValue(vocabWith([OUTCOME_SCHEME_FIXTURE]));
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();

      await waitFor(() =>
        expect(new URLSearchParams(window.location.search).get("end_year")).toBe(
          cap,
        ),
      );

      fireEvent.click(screen.getByRole("button", { name: /Refine/ }));
      fireEvent.click(screen.getByRole("button", { name: /Publication year/ }));
      const end = screen.getByLabelText("End year") as HTMLInputElement;
      expect(end.value).toBe(cap);
      fireEvent.input(end, { target: { value: "" } });
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      await waitFor(() => expect(window.location.search).toBe(""));
      // Settled: nothing puts the cap back on the bare URL it left behind.
      await new Promise((r) => setTimeout(r, 0));
      expect(window.location.search).toBe("");
    });
  });

  describe("filter drawer", () => {
    beforeEach(() => {
      mockVocab.mockReturnValue(vocabWith([OUTCOME_SCHEME_FIXTURE]));
    });

    test("a keyword search from the filter search applies the drawer's ticks and hands the keyword to the search bar", async () => {
      history.replaceState(null, "", `/esea?concept=${encodeURIComponent(URI_LEARNING)}`);
      mockSearch.mockImplementation((q) =>
        q === "HIV/AIDS" ? Promise.reject(rejection()) : Promise.resolve(makeResult(7, ["r1"])),
      );
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: /Refine/ }));
      fireEvent.click(screen.getByLabelText("Returns to Education"));
      searchFilters("HIV/AIDS");
      fireEvent.click(await waitFor(() => keywordSearchButton("HIV/AIDS")));

      // The search bar, not the drawer, explains a keyword the search rejects.
      expect(await screen.findByRole("alert")).toHaveTextContent(
        'Slashes can’t be searched. Put "HIV/AIDS" in quotes to search it as one phrase.',
      );
      const url = new URLSearchParams(window.location.search);
      expect(url.get("q")).toBe("HIV/AIDS");
      expect(url.getAll("concept")[0]).toContain(URI_RETURNS);
      expect(screen.getByRole("searchbox")).toHaveValue("HIV/AIDS");
      expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
    });

    test("clicking Refine commits the search bar draft Q to the URL before opening", async () => {
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      // Type into the search bar but don't press Enter.
      fireEvent.input(screen.getByRole("searchbox"), {
        target: { value: "phonics" },
      });
      // URL hasn't changed yet — draft is still uncommitted.
      expect(new URLSearchParams(window.location.search).get("q")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /Refine/ }));

      // Refine commits the draft, navigating to the searched URL, then opens
      // the drawer (Show results button is the visible witness).
      await waitFor(() => {
        expect(new URLSearchParams(window.location.search).get("q")).toBe(
          "phonics",
        );
      });
      expect(screen.getByRole("button", { name: "Show results" })).toBeDefined();
    });

    test("URL with one facet → Refine shows count 1 and drawer opens with concept pre-checked", async () => {
      history.replaceState(null, "", `/esea?concept=${encodeURIComponent(URI_LEARNING)}`);
      mockBoth({ results: makeResult(7, ["r1"]) });

      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      // Refine label includes the count when > 0.
      const refine = screen.getByRole("button", { name: /Refine\s*1/ });
      fireEvent.click(refine);

      expect(
        (screen.getByLabelText("Educational Outcomes and Learning") as HTMLInputElement)
          .checked,
      ).toBe(true);
      // Other top-level concepts in the same scheme stay unchecked.
      expect(
        (screen.getByLabelText("Returns to Education") as HTMLInputElement).checked,
      ).toBe(false);
    });

    test("toggling a second sibling concept and applying navigates with both URIs as concept= params, keeping the keyword", async () => {
      history.replaceState(null, "", `/esea?q=phonics&concept=${encodeURIComponent(URI_LEARNING)}`);
      mockBoth({ results: makeResult(7, ["r1"]) });

      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: /Refine/ }));
      fireEvent.click(screen.getByLabelText("Returns to Education"));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      await waitFor(() => {
        // Siblings comma-join into one concept= param.
        const conceptParams = new URLSearchParams(window.location.search).getAll("concept");
        expect(conceptParams).toHaveLength(1);
        expect(conceptParams[0]).toContain(URI_LEARNING);
        expect(conceptParams[0]).toContain(URI_RETURNS);
        expect(new URLSearchParams(window.location.search).get("q")).toBe("phonics");
      });
    });

    test("empty URL → adding a facet through the drawer navigates with the URI as a concept= param", async () => {
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      // Refine shows no badge.
      const refine = screen.getByRole("button", { name: "Refine" });
      fireEvent.click(refine);

      fireEvent.click(screen.getByLabelText("Returns to Education"));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      await waitFor(() => {
        const conceptParams = new URLSearchParams(window.location.search).getAll("concept");
        expect(conceptParams).toEqual([URI_RETURNS]);
      });
    });

    test("selecting a parent concept applies only the parent URI (no cascade)", async () => {
      // Selecting a parent applies only the parent URI — no cascade — matching
      // docs tagged with it literally, not its subtree.
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: /Refine/ }));
      fireEvent.click(screen.getByLabelText("Access to Education"));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      await waitFor(() => {
        const conceptParams = new URLSearchParams(window.location.search).getAll("concept");
        expect(conceptParams).toEqual([URI_ACCESS]);
      });
    });

    test("Cancel closes the drawer without changing the URL", async () => {
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
      const before = window.location.search;

      fireEvent.click(screen.getByRole("button", { name: /Refine/ }));
      fireEvent.click(screen.getByLabelText("Returns to Education"));
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(window.location.search).toBe(before);
      // Drawer is gone — no Show results / Cancel button left in the DOM.
      expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
    });

    test("Refine badge sums concept, country and income group selections", async () => {
      history.replaceState(
        null,
        "",
        `/esea?concept=${encodeURIComponent(URI_LEARNING)}&country=DE&country=FR&country_wb_income_group=LIC`,
      );
      mockBoth({ results: makeResult(7, ["r1"]) });

      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      // 1 concept + 2 countries + 1 income group → badge reads 4.
      expect(screen.getByRole("button", { name: /Refine\s*4/ })).toBeDefined();
    });

    test("Refine is offered when the vocabulary has no filterable schemes", async () => {
      // ESEA pins year and country, neither of which needs the vocabulary.
      mockVocab.mockReturnValue(vocabWith([]));
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: "Refine" }));
      expect(
        screen.getByRole("button", { name: /Publication year/ }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Country/ })).toBeInTheDocument();
    });

    test("the no-scheme drawer follows the community's cards: HPV has no Country facet", async () => {
      history.replaceState(null, "", "/hpv");
      mockVocab.mockReturnValue(vocabWith([]));
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: "Refine" }));
      expect(
        screen.getByRole("button", { name: /Publication year/ }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Country/ })).toBeNull();
    });

    test("the drawer keeps Publication year when the community pins nothing", async () => {
      const esea = findCommunity("esea")!;
      communityOverride.current = {
        ...esea,
        pinnedFilters: [],
        features: { ...esea.features, countrySearchable: false },
      };
      mockVocab.mockReturnValue(vocabWith([]));
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: "Refine" }));
      expect(
        screen.getByRole("button", { name: /Publication year/ }),
      ).toBeInTheDocument();
    });

    test("a failed vocabulary still offers Refine with the year and country cards", async () => {
      mockVocab.mockReturnValue(makeVocabResult({ error: new Error("boom") }));
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: "Refine" }));
      expect(screen.getByText(/Concept filters couldn't be loaded/)).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Publication year/ }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Country/ })).toBeInTheDocument();
    });

    test("Refine badge still counts applied concept filters after a vocabulary failure", async () => {
      history.replaceState(null, "", `/esea?concept=${encodeURIComponent(URI_LEARNING)}`);
      mockVocab.mockReturnValue(makeVocabResult({ error: new Error("boom") }));
      mockBoth({ results: makeResult(7, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      // The drawer says applied filters stay in place; the badge must agree.
      expect(screen.getByRole("button", { name: /Refine\s*1/ })).toBeInTheDocument();
    });

    test("Back with the drawer open re-seeds the draft from the new URL", async () => {
      history.replaceState(null, "", `/esea?concept=${encodeURIComponent(URI_LEARNING)}`);
      mockBoth({ results: makeResult(7, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
      fireEvent.click(screen.getByRole("button", { name: /Refine\s*1/ }));
      const learning = () =>
        screen.getByLabelText("Educational Outcomes and Learning") as HTMLInputElement;
      expect(learning().checked).toBe(true);

      // The previous history entry carried no concept filter.
      history.replaceState(null, "", "/esea");
      window.dispatchEvent(new PopStateEvent("popstate"));

      await waitFor(() => expect(learning().checked).toBe(false));
      expect(screen.getByRole("button", { name: "Show results" })).toHaveAttribute("aria-disabled", "true");
    });

    test("Refine is disabled while vocabulary is loading, and keeps focus once it loads", async () => {
      mockVocab.mockReturnValue(makeVocabResult({ loading: true }));
      mockBoth({ results: makeResult(120, ["r1"]) });
      const { rerender } = renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      const refine = screen.getByRole("button", { name: /Refine/ });
      expect(refine).toHaveAttribute("aria-disabled", "true");
      act(() => refine.focus());

      mockVocab.mockReturnValue(vocabWith([OUTCOME_SCHEME_FIXTURE]));
      rerender(searchPageTree());
      expect(refine).not.toHaveAttribute("aria-disabled");
      expect(refine).toHaveFocus();
    });
  });

  describe("export menu", () => {
    // The trigger and the in-panel action share the label "Export"; open via the
    // trigger (the only "Export" button while closed), pick a format if given,
    // then click the action inside the "Export options" group.
    function openAndExport(formatLabel?: RegExp) {
      fireEvent.click(screen.getByRole("button", { name: /^export$/i }));
      const panel = screen.getByRole("group", { name: /export options/i });
      if (formatLabel) {
        fireEvent.click(within(panel).getByRole("radio", { name: formatLabel }));
      }
      fireEvent.click(within(panel).getByRole("button", { name: /^export$/i }));
    }

    // Job that accepts the request and then polls pending forever.
    function stubPendingExport(id = "job") {
      const job = { id, status: "pending" as const, truncated: false };
      mockRequestExport.mockResolvedValue(job);
      mockGetExport.mockResolvedValue(job);
    }

    // Job that completes on the first poll; `truncated` is the backend saying
    // it capped the export at its result window.
    function stubCompletedExport(truncated: boolean) {
      const job = {
        id: "job",
        status: "completed" as const,
        result_url: "https://blob/result.jsonl",
        truncated,
      };
      mockRequestExport.mockResolvedValue(job);
      mockGetExport.mockResolvedValue(job);
    }

    test("enabled in browse mode; export POSTs with q=* and the community annotation", async () => {
      mockBoth({ results: makeResult(5721, ["r1"]) });
      stubPendingExport();
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      expect(
        screen.getByRole("button", { name: /^export$/i }),
      ).not.toHaveAttribute("aria-disabled", "true");
      openAndExport();
      await waitFor(() => expect(mockRequestExport).toHaveBeenCalledTimes(1));
      // Default format is Excel, which the backend renders as JSONL.
      expect(mockRequestExport).toHaveBeenCalledWith(
        "*",
        {
          startYear: undefined,
          endYear: undefined,
          annotation: ["domain-inclusion/jacobs-education"],
          conceptFilters: [],
          countryCodes: [],
          wbRegionIds: [],
          wbIncomeGroupIds: [],
          // Browse mode has no relevance signal, so export mirrors the newest fallback.
          sort: ["-publication_year"],
        },
        "jsonl",
      );
    });

    describe("reference-list PDF links back to the search only when there is one", () => {
      async function exportReferenceList() {
        mockBoth({ results: makeResult(47, ["r1"]) });
        stubCompletedExport(false);
        renderSearchPage();
        await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
        openAndExport(/reference list/i);
        await waitFor(() => expect(downloadReferenceListPdf).toHaveBeenCalledTimes(1));
        return vi.mocked(downloadReferenceListPdf).mock.calls[0][2];
      }

      beforeEach(() => vi.mocked(downloadReferenceListPdf).mockClear());

      test("browse: no origin link", async () => {
        const meta = await exportReferenceList();
        expect(meta).toMatchObject({ originUrl: null, selection: false });
      });

      test("browse with only the community's default year range: no origin link", async () => {
        history.replaceState(null, "", "/destiny");
        const meta = await exportReferenceList();
        expect(meta.originUrl).toBeNull();
      });

      test("search: links to it", async () => {
        history.replaceState(null, "", "/esea?q=phonics");
        const meta = await exportReferenceList();
        expect(meta.originUrl).toContain("q=phonics");
      });
    });

    test("selecting Excel exports as JSONL", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: makeResult(47, ["r1"]) });
      stubPendingExport();
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport(/excel/i);
      await waitFor(() => expect(mockRequestExport).toHaveBeenCalledTimes(1));
      expect(mockRequestExport).toHaveBeenCalledWith(
        "phonics",
        expect.objectContaining({
          annotation: ["domain-inclusion/jacobs-education"],
        }),
        "jsonl",
      );
    });

    test("export menu shown on /hpv", async () => {
      history.replaceState(null, "", "/hpv");
      mockBoth({ results: makeResult(6, ["r1"]) });
      renderSearchPage();
      await waitFor(() =>
        expect(screen.getByText("Title r1")).toBeInTheDocument(),
      );
      expect(
        screen.queryByRole("button", { name: /^export$/i }),
      ).not.toBeNull();
    });

    test("enabled in year-only URL; export POSTs with q=* and the year filter", async () => {
      history.replaceState(null, "", "/esea?start_year=2020");
      mockBoth({ results: makeResult(120, ["r1"]) });
      stubPendingExport();
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      expect(
        screen.getByRole("button", { name: /^export$/i }),
      ).not.toHaveAttribute("aria-disabled", "true");
      openAndExport();
      await waitFor(() => expect(mockRequestExport).toHaveBeenCalledTimes(1));
      expect(mockRequestExport).toHaveBeenCalledWith(
        "*",
        {
          startYear: 2020,
          endYear: undefined,
          annotation: ["domain-inclusion/jacobs-education"],
          conceptFilters: [],
          countryCodes: [],
          wbRegionIds: [],
          wbIncomeGroupIds: [],
          sort: ["-publication_year"],
        },
        "jsonl",
      );
    });

    test("disabled when result set is empty with explanatory tooltip", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      mockBoth({ results: makeResult(0, []) });
      renderSearchPage();
      await waitFor(() =>
        expect(screen.getByText(/no matches/i)).toBeInTheDocument(),
      );

      const btn = screen.getByRole("button", { name: /^export$/i });
      expect(btn).toHaveAttribute("aria-disabled", "true");
      expect(btn.parentElement).toHaveAttribute(
        "data-tooltip",
        expect.stringMatching(/no results to export/i),
      );
    });

    test("disabled while a follow-up search is in flight (stale results, gate before fresh data)", async () => {
      history.replaceState(null, "", "/esea?q=phonics");
      // Route by query so the test isn't sensitive to mock call order:
      // corpus query → 5,721; phonics → 47 results immediately; literacy
      // hangs until we explicitly resolve it, so loading=true while the
      // phonics rows still render.
      let resolveLiteracy: ((value: SearchResult) => void) | undefined;
      mockSearch.mockImplementation((q) => {
        if (q === undefined)
          return Promise.resolve(makeResult(5721, ["corpus-ref"]));
        if (q === "phonics")
          return Promise.resolve(makeResult(47, ["phonics-ref"]));
        if (q === "literacy") {
          return new Promise<SearchResult>((r) => {
            resolveLiteracy = r;
          });
        }
        return Promise.reject(new Error(`unexpected query: ${q}`));
      });
      renderSearchPage();
      await waitFor(() =>
        expect(screen.getByText("Title phonics-ref")).toBeInTheDocument(),
      );
      // First settled state: 47 results → trigger enabled.
      const btn = screen.getByRole("button", { name: /^export$/i });
      expect(btn).not.toHaveAttribute("aria-disabled", "true");

      // Submit a new query — keeps phonics-ref visible (dim) while the
      // literacy fetch hangs.
      fireEvent.input(screen.getByRole("searchbox"), {
        target: { value: "literacy" },
      });
      fireEvent.click(screen.getByRole("button", { name: /search/i }));

      // Trigger is disabled while loading even though stale `results.results`
      // would have said `hasResults && !overCap`.
      await waitFor(() => expect(btn).toHaveAttribute("aria-disabled", "true"));
      // Tooltip is suppressed during loading to avoid asserting a stale count.
      expect(btn.parentElement).not.toHaveAttribute("data-tooltip");

      // Resolve the literacy fetch; trigger re-enables.
      resolveLiteracy?.(makeResult(12, ["literacy-ref"]));
      await waitFor(() =>
        expect(btn).not.toHaveAttribute("aria-disabled", "true"),
      );
    });

    test("disabled past the 10k cap with tooltip", async () => {
      history.replaceState(null, "", "/esea?q=education");
      mockBoth({ results: makeResult(10000, ["r1"], true) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      const btn = screen.getByRole("button", { name: /^export$/i });
      expect(btn).toHaveAttribute("aria-disabled", "true");
      expect(btn.parentElement).toHaveAttribute(
        "data-tooltip",
        expect.stringMatching(/limited to 10,000 references/i),
      );
    });

    test("disabled past the 10k cap on an exact total", async () => {
      // An exact count over the cap carries no is_lower_bound flag, so the gate
      // has to read the count itself or it opens and exports a short file.
      history.replaceState(null, "", "/esea?q=education");
      mockBoth({ results: makeResult(25_000, ["r1"], false) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      const btn = screen.getByRole("button", { name: /^export$/i });
      expect(btn).toHaveAttribute("aria-disabled", "true");
      expect(btn.parentElement).toHaveAttribute(
        "data-tooltip",
        expect.stringMatching(/limited to 10,000 references/i),
      );
    });

    test("an exact total at the cap still exports", async () => {
      history.replaceState(null, "", "/esea?q=education");
      mockBoth({ results: makeResult(10_000, ["r1"], false) });
      stubPendingExport();
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      expect(
        screen.getByRole("button", { name: /^export$/i }),
      ).not.toHaveAttribute("aria-disabled", "true");
    });

    test("the truncation notice names the window the backend actually capped at", async () => {
      history.replaceState(null, "", "/esea?q=education");
      // The backend truncates at its published retrieval window, not at our
      // export constant. They are both 10,000 today, so a different window is
      // the only way to tell which number the notice is reading.
      const narrow = makeResult(9_000, ["r1"]);
      narrow.page.max_result_window = 2000;
      mockBoth({ results: narrow });
      stubCompletedExport(true);
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();

      await waitFor(() =>
        expect(screen.getByRole("alert")).toHaveTextContent(/first 2,000 references/i),
      );
    });

    test("a truncated export says so instead of handing over a short file", async () => {
      history.replaceState(null, "", "/esea?q=education");
      // Synthetic pairing: the export gate blocks above 10,000 and the backend
      // only truncates above it, so a 9,000 total with truncated=true cannot
      // arise outside a corpus change mid-export. It covers the plumbing.
      mockBoth({ results: makeResult(9_000, ["r1"]) });
      stubCompletedExport(true);
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();

      await waitFor(() =>
        expect(screen.getByRole("alert")).toHaveTextContent(
          /first 10,000 references/i,
        ),
      );
    });

    test("an untruncated export shows no truncation notice", async () => {
      history.replaceState(null, "", "/esea?q=education");
      mockBoth({ results: makeResult(9_000, ["r1"]) });
      stubCompletedExport(false);
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();

      await waitFor(() => expect(mockRequestExport).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("alert")).toBeNull();
    });

    test("a new query clears the finished export's notice", async () => {
      // The notice names the window of whichever search is on screen, so left
      // standing it would describe an old export with a new search's number.
      history.replaceState(null, "", "/esea?q=education");
      mockBoth({ results: makeResult(9_000, ["r1"]) });
      stubCompletedExport(true);
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();
      await waitFor(() =>
        expect(screen.getByRole("alert")).toHaveTextContent(/first 10,000/i),
      );

      fireEvent.input(screen.getByRole("searchbox"), { target: { value: "phonics" } });
      fireEvent.click(screen.getByRole("button", { name: /search/i }));

      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    });

    test("paging keeps the notice, which still describes the same search", async () => {
      history.replaceState(null, "", "/esea?q=education");
      mockBoth({ results: makeResult(9_000, ["r1"]) });
      stubCompletedExport(true);
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();
      await waitFor(() =>
        expect(screen.getByRole("alert")).toHaveTextContent(/first 10,000/i),
      );

      fireEvent.click(screen.getAllByRole("button", { name: "Page 2" })[0]);

      await waitFor(() => expect(window.location.search).toContain("page=2"));
      expect(screen.getByRole("alert")).toHaveTextContent(/first 10,000/i);
    });

    test("export POSTs with current filters and shows preparing status", async () => {
      history.replaceState(null, "", "/esea?q=phonics&start_year=2015");
      mockBoth({ results: makeResult(47, ["r1"]) });
      stubPendingExport();
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();

      await waitFor(() => expect(mockRequestExport).toHaveBeenCalledTimes(1));
      expect(mockRequestExport).toHaveBeenCalledWith(
        "phonics",
        {
          startYear: 2015,
          endYear: undefined,
          annotation: ["domain-inclusion/jacobs-education"],
          conceptFilters: [],
          countryCodes: [],
          wbRegionIds: [],
          wbIncomeGroupIds: [],
        },
        "jsonl",
      );
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /preparing/i }),
        ).toBeInTheDocument(),
      );
    });

    test("facet URL → Export passes concept filter through to requestSearchExport", async () => {
      // SearchPage-layer integration: catches stale params at the call site,
      // which the unit tests on toUnpaginatedSearchQuery in isolation cannot.
      history.replaceState(
        null,
        "",
        "/esea?q=phonics&concept=https%3A%2F%2Fvocab.esea.education%2FEducationLevelScheme%2FC00002",
      );
      mockBoth({ results: makeResult(7, ["r1"]) });
      stubPendingExport();
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());

      openAndExport();
      await waitFor(() => expect(mockRequestExport).toHaveBeenCalledTimes(1));
      // Concepts travel as structured filter, not embedded in the Lucene q.
      expect(mockRequestExport).toHaveBeenCalledWith(
        "phonics",
        {
          startYear: undefined,
          endYear: undefined,
          annotation: ["domain-inclusion/jacobs-education"],
          conceptFilters: [
            ["https://vocab.esea.education/EducationLevelScheme/C00002"],
          ],
          countryCodes: [],
          wbRegionIds: [],
          wbIncomeGroupIds: [],
        },
        "jsonl",
      );
    });
  });

  describe("Back to Visualise link", () => {
    const linkQuery = { name: /back to visualise/i } as const;

    // Mount on the canonical (param-free) URL so SearchPage's URL rewrite never
    // fires and clears the history.state under test.
    async function renderWithState(state: unknown) {
      history.replaceState(state, "", "/esea");
      mockBoth({ results: makeResult(5, ["r1"]) });
      renderSearchPage();
      await waitFor(() =>
        expect(screen.getByText("Title r1")).toBeInTheDocument(),
      );
    }

    test("renders from history.state set by a map cell deep-link", async () => {
      const mapUrl = "/esea/visualise?row=scheme%3Alevel&column=scheme%3Atheme";
      await renderWithState({ backToVisualise: mapUrl });
      expect(screen.getByRole("link", linkQuery)).toHaveAttribute("href", mapUrl);
    });

    test("renders from history.state set by a heat map country", async () => {
      const mapUrl = "/esea/visualise/geographic?q=heat";
      await renderWithState({ backToVisualise: mapUrl });
      expect(screen.getByRole("link", linkQuery)).toHaveAttribute("href", mapUrl);
    });

    test("absent without the state (e.g. a shared search URL)", async () => {
      await renderWithState(null);
      expect(screen.queryByRole("link", linkQuery)).not.toBeInTheDocument();
    });

    test("ignores a state URL pointing at a different community", async () => {
      await renderWithState({ backToVisualise: "/other/visualise?row=a" });
      expect(screen.queryByRole("link", linkQuery)).not.toBeInTheDocument();
    });

    describe("carrying the map's expansion back", () => {
      const mapUrl = "/esea/visualise?row=scheme%3Alevel&column=scheme%3Atheme";
      const expansion = {
        row: { axis: "scheme:level", keys: ["level:education"] },
        column: { axis: "scheme:theme", keys: [] },
      };
      const storedState = {
        backToVisualise: mapUrl,
        ...mapExpansionState(expansion),
      };

      test("hands the expansion to the map it returns to", async () => {
        await renderWithState(storedState);
        const pushState = vi.spyOn(history, "pushState");

        fireEvent.click(screen.getByRole("link", linkQuery));

        expect(pushState).toHaveBeenCalledWith(
          mapExpansionState(expansion),
          "",
          mapUrl,
        );
        pushState.mockRestore();
      });

      test.each([
        ["a modified click", { metaKey: true }],
        ["a non-primary button", { button: 1 }],
      ])("leaves %s to the browser", async (_label, init) => {
        await renderWithState(storedState);
        const pushState = vi.spyOn(history, "pushState");

        fireEvent.click(screen.getByRole("link", linkQuery), init);

        expect(pushState).not.toHaveBeenCalled();
        pushState.mockRestore();
      });

      // preact-router routes any anchor from a listener on the window, and does
      // not check defaultPrevented, so a plain click would null this entry.
      test("keeps the expansion through preact-router's anchor handling", async () => {
        await renderWithState(storedState);
        // Mounting any Router registers that global listener.
        render(
          <Router>
            <div path="/esea">search</div>
            <div path="/esea/visualise">map</div>
          </Router>,
        );

        fireEvent.click(screen.getByRole("link", linkQuery));

        await waitFor(() =>
          expect(`${location.pathname}${location.search}`).toBe(mapUrl),
        );
        expect(mapExpansionFromState(history.state)).toEqual(expansion);
      });

      test("stays an ordinary link when there is no expansion to carry", async () => {
        await renderWithState({ backToVisualise: mapUrl });
        const pushState = vi.spyOn(history, "pushState");

        fireEvent.click(screen.getByRole("link", linkQuery));

        expect(pushState).not.toHaveBeenCalled();
        pushState.mockRestore();
      });
    });
  });

  describe("Visualise", () => {
    async function openVisualise() {
      history.replaceState(null, "", "/esea?q=phonics&country=KE&sort=newest&page=2");
      mockBoth({ results: makeResult(120, ["r1"]) });
      renderSearchPage();
      await waitFor(() => expect(screen.getByText("Title r1")).toBeInTheDocument());
      fireEvent.click(screen.getByRole("button", { name: /^visualise$/i, expanded: false }));
      return screen.getByRole("group", { name: /visualise these results/i });
    }

    function visualise(panel: HTMLElement): URL {
      const pushState = vi.spyOn(history, "pushState");
      fireEvent.click(within(panel).getByRole("button", { name: /^visualise$/i }));
      const url = new URL(String(pushState.mock.calls[0][2]), window.location.origin);
      pushState.mockRestore();
      return url;
    }

    test("maps the search's query and filters, dropping page and sort, and reports it", async () => {
      const panel = await openVisualise();
      window._paq = [];
      const url = visualise(panel);
      const events = window._paq;
      window._paq = undefined;

      expect(events).toContainEqual([
        "trackEvent",
        "EvidenceMap",
        "Visualised From Search",
        "search",
        undefined,
      ]);
      expect(url.pathname).toBe("/esea/visualise");
      expect(url.searchParams.get("q")).toBe("phonics");
      expect(url.searchParams.get("country")).toBe("KE");
      expect(url.searchParams.has("sort")).toBe(false);
      expect(url.searchParams.has("page")).toBe(false);
    });

    test("opens the search on the heat map when chosen, and reports it", async () => {
      const panel = await openVisualise();
      window._paq = [];
      fireEvent.click(within(panel).getByRole("radio", { name: "Geographic heat map" }));
      const url = visualise(panel);
      const events = window._paq;
      window._paq = undefined;

      expect(url.pathname).toBe("/esea/visualise/geographic");
      expect(url.searchParams.get("q")).toBe("phonics");
      expect(url.searchParams.get("country")).toBe("KE");
      expect(url.searchParams.has("sort")).toBe(false);
      expect(url.searchParams.has("page")).toBe(false);
      expect(events).toContainEqual([
        "trackEvent",
        "GeographicHeatMap",
        "Visualised From Search",
        "search",
        undefined,
      ]);
    });

    test("offers the evidence map alone when the community can't search by country", async () => {
      const esea = findCommunity("esea")!;
      communityOverride.current = {
        ...esea,
        features: { ...esea.features, countrySearchable: false },
      };
      const panel = await openVisualise();
      expect(within(panel).queryByRole("radiogroup")).toBeNull();
      expect(visualise(panel).pathname).toBe("/esea/visualise");
    });
  });
});
