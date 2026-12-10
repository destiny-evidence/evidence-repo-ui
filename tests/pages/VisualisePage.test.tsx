import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/preact";
import { VisualisePage } from "@/pages/VisualisePage";
import { parseSearchParams, type SearchParams } from "@/services/searchParams";
import { makeCommunity } from "../fixtures";
import {
  keywordSearchButton,
  searchFilters,
} from "../components/filters/fixtures";
import type { EvidenceMapAxes, ReferenceCrossFacetResult } from "@/types/models";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";
import {
  AXIS_COUNTRIES,
  AXIS_INCOME_GROUPS,
} from "@/services/crossFacets";
import {
  CELL_SIZES,
  DEFAULT_CELL_SIZE,
  mapExpansionFromState,
  mapExpansionState,
} from "@/services/evidenceMap";

const {
  mockUseCommunity,
  mockUseCrossFacets,
  mockUseVocabulary,
  mockUseUrlParams,
  mockUseSearchFacets,
  mockNavigate,
  mockSearchReferences,
} = vi.hoisted(() => ({
  mockUseCommunity: vi.fn(),
  mockUseCrossFacets: vi.fn(),
  mockUseVocabulary: vi.fn(),
  mockUseUrlParams: vi.fn(),
  mockUseSearchFacets: vi.fn((_params: SearchParams) => ({
    counts: null,
    loading: false,
    error: null,
  })),
  mockNavigate: vi.fn(),
  mockSearchReferences: vi.fn(),
}));

vi.mock("@/community/CommunityContext", () => ({
  useCommunity: mockUseCommunity,
}));
vi.mock("@/hooks/useCrossFacets", () => ({ useCrossFacets: mockUseCrossFacets }));
vi.mock("@/hooks/useVocabulary", () => ({ useVocabulary: mockUseVocabulary }));
vi.mock("@/hooks/useUrlParams", () => ({ useUrlParams: mockUseUrlParams }));
// The config panel previews the draft via useSearchFacets; keep it inert so
// these tests don't fire real facet-count fetches.
vi.mock("@/hooks/useSearchFacets", () => ({
  useSearchFacets: mockUseSearchFacets,
}));
vi.mock("@/services/apiClient", () => ({
  searchReferences: mockSearchReferences,
}));
vi.mock("@/services/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/navigation")>();
  return { ...actual, navigate: mockNavigate };
});

const AXES: EvidenceMapAxes = {
  row: { kind: "scheme", schemeUri: "scheme:level" },
  column: { kind: "scheme", schemeUri: "scheme:theme" },
};

const CROSS_AXES: EvidenceMapAxes = {
  row: { kind: "scheme", schemeUri: "scheme:level" },
  column: { kind: "scheme", schemeUri: "scheme:theme" },
};

const TOPIC_CROSS_AXES: EvidenceMapAxes = {
  row: CROSS_AXES.row,
  column: { kind: "scheme", schemeUri: "scheme:topic" },
};

function mappedCommunity(
  overrides: Parameters<typeof makeCommunity>[0] = {},
) {
  return makeCommunity({
    defaultEvidenceMapAxes: AXES,
    ...overrides,
  });
}

const LABELS = new Map<string, string>([
  ["level:primary", "Primary"],
  ["theme:literacy", "Literacy"],
  ["theme:numeracy", "Numeracy"],
]);

// Schemes matching AXES so the grid can enumerate zero-hit categories.
const SCHEMES: ConceptScheme[] = [
  {
    uri: "scheme:level",
    label: "Education Level Scheme",
    topConcepts: [
      { uri: "level:primary", label: "Primary" },
      { uri: "level:secondary", label: "Secondary" },
    ],
  },
  {
    uri: "scheme:theme",
    label: "Education Theme Scheme",
    topConcepts: [
      { uri: "theme:literacy", label: "Literacy" },
      { uri: "theme:numeracy", label: "Numeracy" },
      { uri: "theme:science", label: "Science" },
    ],
  },
];

// The theme scheme with Literacy nested under Learning, so a reported value can
// be told apart from a bare leaf label.
const NESTED_SCHEMES: ConceptScheme[] = [
  SCHEMES[0],
  {
    uri: "scheme:theme",
    label: "Education Theme Scheme",
    topConcepts: [
      {
        uri: "theme:learning",
        label: "Learning",
        narrower: [{ uri: "theme:literacy", label: "Literacy" }],
      },
    ],
  },
];

const PAGE_NESTED_SCHEMES: ConceptScheme[] = [
  {
    uri: "scheme:level",
    label: "Education Level Scheme",
    topConcepts: [
      {
        uri: "level:education",
        label: "Education",
        narrower: [
          {
            uri: "level:primary",
            label: "Primary",
            narrower: [
              { uri: "level:lower-primary", label: "Lower primary" },
              { uri: "level:upper-primary", label: "Upper primary" },
            ],
          },
          { uri: "level:secondary", label: "Secondary" },
        ],
      },
    ],
  },
  {
    uri: "scheme:theme",
    label: "Education Theme Scheme",
    topConcepts: [
      {
        uri: "theme:themes",
        label: "Themes",
        narrower: [
          {
            uri: "theme:literacy",
            label: "Literacy",
            narrower: [
              { uri: "theme:reading", label: "Reading" },
              { uri: "theme:writing", label: "Writing" },
            ],
          },
          { uri: "theme:numeracy", label: "Numeracy" },
        ],
      },
    ],
  },
  {
    uri: "scheme:topic",
    label: "Education Topic Scheme",
    topConcepts: [
      {
        uri: "topic:topics",
        label: "Topics",
        narrower: [
          {
            uri: "topic:access",
            label: "Access",
            narrower: [
              { uri: "topic:school", label: "School access" },
              { uri: "topic:home", label: "Home access" },
            ],
          },
          { uri: "topic:quality", label: "Quality" },
        ],
      },
    ],
  },
];

const PAGE_NESTED_CELLS: [string, string, number][] = [
  ["level:education", "theme:themes", 90],
  ["level:primary", "theme:literacy", 40],
  ["level:primary", "theme:reading", 24],
  ["level:primary", "theme:writing", 16],
  ["level:primary", "theme:numeracy", 20],
  ["level:lower-primary", "theme:literacy", 22],
  ["level:upper-primary", "theme:literacy", 18],
  ["level:secondary", "theme:literacy", 10],
  ["level:secondary", "theme:numeracy", 20],
];

function nestedVocabulary() {
  mockUseVocabulary.mockReturnValue({
    labels: LABELS,
    broader: null,
    definitions: null,
    schemes: PAGE_NESTED_SCHEMES,
    loading: false,
    error: null,
  });
}

function nestedAxesCommunity() {
  mockUseCommunity.mockReturnValue(
    mappedCommunity({
      features: { ancestorClosedCodings: true },
    }),
  );
  nestedVocabulary();
}

// `mapped` is the count plotted on the map; `search` (defaulting to it) the
// count matching the filters, which is larger when references miss an axis.
function crossFacetResult(
  mapped: number,
  cells: [string, string, number][],
  search: number = mapped,
): ReferenceCrossFacetResult {
  return {
    totals: {
      search: { count: search, is_lower_bound: false },
      mapped: { count: mapped, is_lower_bound: false },
    },
    cells: cells.map(([row, column, count]) => ({ axes: [row, column], count })),
  };
}

beforeEach(() => {
  // The map restores from the current entry's state, so a payload left by an
  // earlier test would leak into the next one.
  history.replaceState(null, "", "/");
  mockUseCommunity.mockReset();
  mockUseCrossFacets.mockReset();
  mockUseVocabulary.mockReset();
  mockUseUrlParams.mockReset();
  mockUseSearchFacets.mockClear();
  mockNavigate.mockReset();
  mockSearchReferences.mockReset();
  // Sensible defaults; individual tests override useCrossFacets.
  mockUseUrlParams.mockReturnValue("");
  mockUseVocabulary.mockReturnValue({
    labels: LABELS,
    broader: null,
    definitions: null,
    schemes: null,
    loading: false,
    error: null,
  });
  mockUseCrossFacets.mockReturnValue({ result: null, loading: false, error: null });
});

describe("VisualisePage gating", () => {
  test("renders not found when there is no community", () => {
    mockUseCommunity.mockReturnValue(null);
    render(<VisualisePage />);
    expect(screen.getByText("Page not found")).toBeInTheDocument();
  });

  test("shows a notice when no axes are configured", () => {
    mockUseCommunity.mockReturnValue(makeCommunity());
    render(<VisualisePage />);
    expect(screen.getByRole("heading", { name: /evidence map/i })).toBeInTheDocument();
    expect(screen.getByText(/isn’t configured/i)).toBeInTheDocument();
  });
});

describe("VisualisePage map", () => {
  beforeEach(() => mockUseCommunity.mockReturnValue(mappedCommunity()));

  test("shows a loading state before the first result", () => {
    mockUseCrossFacets.mockReturnValue({ result: null, loading: true, error: null });
    render(<VisualisePage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  test("shows an error state when the fetch fails", () => {
    mockUseCrossFacets.mockReturnValue({
      result: null,
      loading: false,
      error: new Error("boom"),
    });
    render(<VisualisePage />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn’t load/i);
  });

  test("renders the grid and total when data arrives", () => {
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(20, [
        ["level:primary", "theme:literacy", 5],
        ["level:primary", "theme:numeracy", 3],
      ]),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    // The corner reports what's on the map, not what matched the filters.
    expect(container.querySelector(".evidence-map__total")?.textContent).toBe(
      "20 unique results",
    );
    // Column/row labels resolved via the vocabulary.
    expect(screen.getByRole("columnheader", { name: "Literacy" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Primary" })).toBeInTheDocument();
    // The "click a cell" hint accompanies a grid with clickable cells.
    expect(
      screen.getByText(/click a cell to view matching/i),
    ).toBeInTheDocument();
  });

  test("corner counts the mapped subset, not everything matching the filters", () => {
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(
        1332,
        [["level:primary", "theme:literacy", 5]],
        1961,
      ),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    expect(container.querySelector(".evidence-map__total")?.textContent).toBe(
      "1,332 unique results",
    );
  });

  test("explains the shortfall when the map plots fewer than matched", () => {
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(
        1332,
        [["level:primary", "theme:literacy", 5]],
        1961,
      ),
      loading: false,
      error: null,
    });
    render(<VisualisePage />);
    expect(
      screen.getByText(/some results aren’t on the map/i),
    ).toBeInTheDocument();
  });

  test("renders zero-hit rows and columns from the vocabulary", () => {
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: SCHEMES,
      loading: false,
      error: null,
    });
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(5, [["level:primary", "theme:literacy", 5]]),
      loading: false,
      error: null,
    });
    render(<VisualisePage />);
    // Science (column) and Secondary (row) have no cells but still render.
    expect(
      screen.getByRole("columnheader", { name: "Science" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("rowheader", { name: "Secondary" }),
    ).toBeInTheDocument();
  });

  test("clicking a cell deep-links into Search with the cell's filters + a back-to-map state", () => {
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(9, [["level:primary", "theme:literacy", 6]]),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    const cellButton = container.querySelector<HTMLButtonElement>(
      ".evidence-map__cell-button",
    );
    expect(cellButton).not.toBeNull();
    fireEvent.click(cellButton!);
    expect(mockNavigate).toHaveBeenCalledWith(
      "/test?concept=level%3Aprimary&concept=theme%3Aliteracy",
      {
        state: {
          backToVisualise:
            "/test/visualise?row=scheme%3Alevel&column=scheme%3Atheme",
        },
      },
    );
    // Nothing to restore, so the entry we left is not stamped either.
    expect(history.state).toBeNull();
  });

  describe("World Bank income groups axis", () => {
    const INCOME_AXES: EvidenceMapAxes = {
      row: CROSS_AXES.row,
      column: { kind: "literal", token: AXIS_INCOME_GROUPS },
    };

    test("fetches by the URL's axis and renders every group, deep-linking by group", () => {
      mockUseUrlParams.mockReturnValue(
        `?row=scheme%3Alevel&column=${AXIS_INCOME_GROUPS}`,
      );
      mockUseCrossFacets.mockReturnValue({
        result: crossFacetResult(6, [["level:primary", "LIC", 6]]),
        resultAxes: INCOME_AXES,
        loading: false,
        error: null,
      });
      const { container } = render(<VisualisePage />);

      expect(mockUseCrossFacets.mock.lastCall?.[1]).toEqual(INCOME_AXES);
      for (const name of [
        "High income",
        "Upper middle income",
        "Lower middle income",
        "Low income",
      ]) {
        expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
      }

      fireEvent.click(
        container.querySelector<HTMLButtonElement>(".evidence-map__cell-button")!,
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        "/test?concept=level%3Aprimary&country_wb_income_group=LIC",
        expect.anything(),
      );
    });

    test("labels a result by the axes it was fetched for, not the URL's", () => {
      // The URL has moved on to Countries while the income group result is
      // still the one on screen.
      mockUseUrlParams.mockReturnValue(
        `?row=scheme%3Alevel&column=${AXIS_COUNTRIES}`,
      );
      mockUseCrossFacets.mockReturnValue({
        result: crossFacetResult(6, [["level:primary", "LIC", 6]]),
        resultAxes: INCOME_AXES,
        loading: true,
        error: null,
      });
      render(<VisualisePage />);
      expect(
        screen.getByRole("columnheader", { name: "Low income" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "LIC" })).toBeNull();
    });
  });

  test("toggling to the table view shows counts as text", () => {
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(8, [["level:primary", "theme:literacy", 5]]),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    // Bubble view by default: legend is present.
    expect(container.querySelector(".evidence-map__legend")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(container.querySelector(".evidence-map__legend")).toBeNull();
    // The count is rendered as text only in table view.
    expect(container.querySelector(".evidence-map__count")?.textContent).toBe(
      "5",
    );
  });

  test("the cell size resizes the grid without changing where a cell links to", () => {
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(9, [["level:primary", "theme:literacy", 6]]),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    const geometry = () =>
      container
        .querySelector<HTMLElement>(".evidence-map")!
        .style.getPropertyValue("--evidence-map-cell-height");
    const clickCell = () =>
      fireEvent.click(
        container.querySelector<HTMLButtonElement>(
          ".evidence-map__cell-button",
        )!,
      );

    expect(geometry()).toBe(`${CELL_SIZES[DEFAULT_CELL_SIZE].cellHeight}px`);
    clickCell();
    const beforeResize = mockNavigate.mock.calls.at(-1);

    fireEvent.change(screen.getByLabelText("Cell size"), {
      target: { value: "xlarge" },
    });

    expect(geometry()).toBe(`${CELL_SIZES.xlarge.cellHeight}px`);
    clickCell();
    expect(mockNavigate.mock.calls.at(-1)).toEqual(beforeResize);
  });

  test("over-filtered: warns with an inline Reset all and still renders the greyed grid", () => {
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: SCHEMES,
      loading: false,
      error: null,
    });
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, []),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    expect(screen.getByText(/No results match the current filters/i)).toBeInTheDocument();
    // The greyed-out grid still renders so the chosen axes stay visible, with a 0 total.
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Science" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".evidence-map.is-dimmed")).not.toBeNull();
    // No clickable cells, so no hint.
    expect(
      screen.queryByText(/click a cell to view matching/i),
    ).not.toBeInTheDocument();

    // The banner carries an inline "Reset all" (distinct from the panel's own).
    const banner = container.querySelector<HTMLElement>(
      ".evidence-map-view__banner",
    )!;
    const reset = within(banner).getByRole("button", { name: "Reset all" });
    mockNavigate.mockClear();
    fireEvent.click(reset);
    // One click clears filters and restores the default axes.
    expect(mockNavigate).toHaveBeenCalledWith(
      "/test/visualise?row=scheme%3Alevel&column=scheme%3Atheme",
    );
  });

  test("the banner's Reset all also clears an applied income group", () => {
    mockUseUrlParams.mockReturnValue(
      "?country_wb_income_group=LIC&row=scheme%3Alevel&column=scheme%3Atheme",
    );
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, []),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    const banner = container.querySelector<HTMLElement>(".evidence-map-view__banner")!;
    mockNavigate.mockClear();
    fireEvent.click(within(banner).getByRole("button", { name: "Reset all" }));
    expect(mockNavigate).toHaveBeenCalledWith(
      "/test/visualise?row=scheme%3Alevel&column=scheme%3Atheme",
    );
  });

  test("distinguishes 'no map coverage' (results exist but none on both axes) from over-filtered", () => {
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: SCHEMES,
      loading: false,
      error: null,
    });
    // References match the filters, but none carry a value on both axes.
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, [], 7),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);
    expect(screen.getByText(/none have a value for both/i)).toBeInTheDocument();
    // The note counts what matched the filters; the corner what's on the map.
    expect(
      container.querySelector(".evidence-map-view__note-count")?.textContent,
    ).toBe("7");
    expect(container.querySelector(".evidence-map__total")?.textContent).toBe(
      "0 unique results",
    );
    // Not the over-filtered warning — loosening filters wouldn't help.
    expect(container.querySelector(".evidence-map-view__banner")).toBeNull();
    // The grid still renders (greyed) so the chosen axes stay visible.
    expect(
      screen.getByRole("columnheader", { name: "Science" }),
    ).toBeInTheDocument();
    // ...but with no clickable cells, so no hint.
    expect(
      screen.queryByText(/click a cell to view matching/i),
    ).not.toBeInTheDocument();
    // ...and no general coverage note, which would only repeat the above.
    expect(container.querySelector(".map-coverage-note")).toBeNull();
  });
});

describe("VisualisePage nested-axis state", () => {
  beforeEach(nestedAxesCommunity);

  function nestedResultState(
    overrides: Partial<ReturnType<typeof mockUseCrossFacets>> = {},
  ) {
    return {
      result: crossFacetResult(90, PAGE_NESTED_CELLS),
      resultAxes: CROSS_AXES,
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
      ...overrides,
    };
  }

  // Both axes open one branch below their default, and the map holds a cell
  // whose row and column are both leaves of that layout.
  function expandBothAxes() {
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));
  }

  const BOTH_AXES_EXPANSION = {
    row: { axis: "scheme:level", keys: ["level:education", "level:primary"] },
    column: { axis: "scheme:theme", keys: ["theme:themes", "theme:literacy"] },
  };

  describe("expansion carried through Search and back", () => {
    afterEach(() => history.replaceState(null, "", "/"));

    test("a deep-linked cell carries the open branches on both axes", () => {
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);
      expandBothAxes();

      fireEvent.click(
        screen.getByRole("button", {
          name: "Secondary, Numeracy: 20 results. View matching results.",
        }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        "/test?concept=level%3Asecondary&concept=theme%3Anumeracy",
        {
          state: {
            backToVisualise:
              "/test/visualise?row=scheme%3Alevel&column=scheme%3Atheme",
            ...mapExpansionState(BOTH_AXES_EXPANSION),
          },
        },
      );
    });

    test("stamps the entry it leaves, so browser Back restores it too", () => {
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);
      expandBothAxes();

      fireEvent.click(
        screen.getByRole("button", {
          name: "Secondary, Numeracy: 20 results. View matching results.",
        }),
      );

      // Popping back to this entry finds the branches that were open on it.
      expect(mapExpansionFromState(history.state)).toEqual(BOTH_AXES_EXPANSION);
    });

    test("browser Back onto the stamped entry re-renders the open branches", () => {
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      const { unmount } = render(<VisualisePage />);
      expandBothAxes();

      fireEvent.click(
        screen.getByRole("button", {
          name: "Secondary, Numeracy: 20 results. View matching results.",
        }),
      );
      // Remount using the stamped state produced by the click.
      unmount();
      render(<VisualisePage />);

      const table = within(screen.getByRole("table"));
      expect(
        table.getByRole("button", { name: "Collapse Primary" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(
        table.getByRole("button", { name: "Collapse Literacy" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(table.getByRole("rowheader", { name: "Lower primary" }))
        .toBeInTheDocument();
      expect(table.getByRole("columnheader", { name: "Reading" }))
        .toBeInTheDocument();
    });

    test("Back onto a stamped entry restores it without a remount", () => {
      // Two map entries in a row keep this component mounted, so the mount-time
      // read never runs again. jsdom cannot pop, so each step below sets what
      // the entry being landed on carries.
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      const { rerender } = render(<VisualisePage />);
      expandBothAxes();

      fireEvent.click(
        screen.getByRole("button", {
          name: "Secondary, Numeracy: 20 results. View matching results.",
        }),
      );
      // The panel swaps both axes: a push, so that entry carries no payload.
      history.replaceState(null, "", "/");
      mockUseUrlParams.mockReturnValue(
        "?row=scheme%3Atheme&column=scheme%3Alevel",
      );
      mockUseCrossFacets.mockReturnValue({
        ...nestedResultState(),
        result: crossFacetResult(30, [
          ["theme:literacy", "level:primary", 20],
          ["theme:numeracy", "level:secondary", 10],
        ]),
        resultAxes: { row: CROSS_AXES.column, column: CROSS_AXES.row },
      });
      rerender(<VisualisePage />);

      // Back onto an entry whose branches differ from both the defaults and
      // what was last open here, so only its own payload can produce them.
      history.replaceState(
        mapExpansionState({
          row: { axis: "scheme:level", keys: ["level:education"] },
          column: {
            axis: "scheme:theme",
            keys: ["theme:themes", "theme:literacy"],
          },
        }),
        "",
        "/",
      );
      mockUseUrlParams.mockReturnValue("");
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      rerender(<VisualisePage />);

      const table = within(screen.getByRole("table"));
      // Closed, though it was open before the swap: the entry outranks it.
      expect(
        table.getByRole("button", { name: "Expand Primary" }),
      ).toHaveAttribute("aria-expanded", "false");
      // Open, which the defaults never are: the entry was read, not ignored.
      expect(
        table.getByRole("button", { name: "Collapse Literacy" }),
      ).toHaveAttribute("aria-expanded", "true");
    });

    test("a deep-linked heading carries them too", () => {
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);
      expandBothAxes();

      fireEvent.click(
        screen.getByRole("button", {
          name: "Lower primary: view matching results.",
        }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        "/test?concept=level%3Alower-primary",
        expect.objectContaining({
          state: expect.objectContaining(mapExpansionState(BOTH_AXES_EXPANSION)),
        }),
      );
    });

    test("mounting on a returned-to entry reopens those branches", () => {
      history.replaceState(mapExpansionState(BOTH_AXES_EXPANSION), "", "/");
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);
      const table = within(screen.getByRole("table"));

      expect(
        table.getByRole("button", { name: "Collapse Primary" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(
        table.getByRole("button", { name: "Collapse Literacy" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(table.getByRole("rowheader", { name: "Lower primary" }))
        .toBeInTheDocument();
      expect(table.getByRole("columnheader", { name: "Reading" }))
        .toBeInTheDocument();
    });

    test("a fully collapsed axis survives the round trip", () => {
      history.replaceState(
        mapExpansionState({
          row: { axis: "scheme:level", keys: [] },
          column: { axis: "scheme:theme", keys: ["theme:themes"] },
        }),
        "",
        "/",
      );
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);

      // Restored as empty, not treated as "nothing stored, use the defaults".
      expect(
        screen.getByRole("button", { name: "Expand Education" }),
      ).toHaveAttribute("aria-expanded", "false");
      expect(
        screen.getByRole("button", { name: "Collapse Themes" }),
      ).toHaveAttribute("aria-expanded", "true");
    });

    test("a payload for other axes leaves the defaults alone", () => {
      history.replaceState(
        mapExpansionState({
          row: { axis: "scheme:other", keys: ["level:education"] },
          column: { axis: "scheme:other", keys: ["theme:themes"] },
        }),
        "",
        "/",
      );
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);

      expect(
        screen.getByRole("button", { name: "Collapse Education" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(
        screen.getByRole("button", { name: "Expand Primary" }),
      ).toHaveAttribute("aria-expanded", "false");
    });

    test("a fresh entry with no payload starts from the default view", () => {
      mockUseCrossFacets.mockReturnValue(nestedResultState());
      render(<VisualisePage />);

      expect(
        screen.getByRole("button", { name: "Collapse Education" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(
        screen.getByRole("button", { name: "Expand Primary" }),
      ).toHaveAttribute("aria-expanded", "false");
    });
  });

  test("opens hierarchical axes one level while a flag-off map stays flat", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const first = render(<VisualisePage />);
    const table = within(screen.getByRole("table"));

    expect(
      table.getByRole("button", { name: "Collapse Education" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      table.getByRole("button", { name: "Collapse Themes" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      table.getByRole("button", { name: "Expand Primary" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      table.getByRole("button", { name: "Expand Literacy" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(table.queryByText("Lower primary")).not.toBeInTheDocument();
    expect(table.queryByText("Reading")).not.toBeInTheDocument();
    first.unmount();

    mockUseCommunity.mockReturnValue(mappedCommunity());
    render(<VisualisePage />);
    expect(
      screen.queryByRole("button", { name: "Collapse Education" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Collapse all" }))
      .not.toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Lower primary" }))
      .toBeInTheDocument();
  });

  test("expansion and Collapse all change both local layouts without navigating", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    render(<VisualisePage />);

    fireEvent.click(screen.getByRole("button", { name: "Collapse Education" }));
    expect(screen.getByRole("button", { name: "Expand Education" }))
      .toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Expand Education" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));
    expect(screen.getByRole("rowheader", { name: "Lower primary" }))
      .toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Reading" }))
      .toBeInTheDocument();

    mockNavigate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));

    expect(
      screen.getByRole("button", { name: "Expand Education" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("button", { name: "Expand Themes" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Collapse all" }))
      .toBeDisabled();
    const collapsedCell = screen.getByRole("button", {
      name: "Education, Themes: 90 results. View matching results.",
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    fireEvent.click(collapsedCell);
    expect(mockNavigate).toHaveBeenCalledWith(
      "/test?concept=level%3Aeducation&concept=theme%3Athemes",
      {
        state: {
          backToVisualise:
            "/test/visualise?row=scheme%3Alevel&column=scheme%3Atheme",
          ...mapExpansionState({
            row: { axis: "scheme:level", keys: [] },
            column: { axis: "scheme:theme", keys: [] },
          }),
        },
      },
    );
  });

  test("Bubble/Table and filter-only results preserve expansion on both axes", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));

    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("button", { name: "Collapse Primary" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Literacy" }))
      .toBeInTheDocument();

    const filtered =
      "?concept=level%3Asecondary&row=scheme%3Alevel&column=scheme%3Atheme";
    mockUseUrlParams.mockReturnValue(filtered);
    mockUseCrossFacets.mockReturnValue(
      nestedResultState({ loading: true }),
    );
    rerender(<VisualisePage />);
    expect(screen.getByRole("button", { name: "Collapse Primary" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Literacy" }))
      .toBeInTheDocument();

    mockUseCrossFacets.mockReturnValue(
      nestedResultState({ resultParams: parseSearchParams(filtered) }),
    );
    rerender(<VisualisePage />);
    expect(screen.getByRole("button", { name: "Collapse Primary" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Literacy" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Table" }))
      .toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Bubble" }));
    expect(screen.getByRole("button", { name: "Collapse Primary" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Literacy" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bubble" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  test("accepting a one-axis change resets only that axis", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender, container } = render(<VisualisePage />);
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));

    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Atopic",
    );
    // This is the render before useCrossFacets' effect flips loading to true.
    // The result snapshot already proves the old grid is stale.
    mockUseCrossFacets.mockReturnValue(nestedResultState({ loading: false }));
    rerender(<VisualisePage />);

    const pendingTable = within(screen.getByRole("table"));
    expect(pendingTable.getByRole("button", { name: "Collapse Literacy" }))
      .toBeInTheDocument();
    expect(pendingTable.queryByText("Topics")).not.toBeInTheDocument();
    expect(
      pendingTable.queryByRole("button", {
        name: "Reading: view matching results.",
      }),
    ).not.toBeInTheDocument();
    expect(container.querySelector(".evidence-map.is-updating"))
      .not.toBeNull();
    const panel = container.querySelector<HTMLElement>(".map-config-panel")!;
    expect(
      (within(panel).getByLabelText("Columns (x)") as HTMLSelectElement).value,
    ).toBe("scheme:topic");

    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      result: crossFacetResult(30, [
        ["level:lower-primary", "topic:access", 12],
        ["level:upper-primary", "topic:access", 8],
        ["level:secondary", "topic:quality", 10],
      ]),
      resultAxes: TOPIC_CROSS_AXES,
    });
    rerender(<VisualisePage />);

    const acceptedTable = within(screen.getByRole("table"));
    expect(acceptedTable.getByRole("button", { name: "Collapse Primary" }))
      .toBeInTheDocument();
    expect(acceptedTable.getByText("Lower primary")).toBeInTheDocument();
    expect(acceptedTable.getByRole("button", { name: "Collapse Topics" }))
      .toBeInTheDocument();
    expect(acceptedTable.getByRole("button", { name: "Expand Access" }))
      .toBeInTheDocument();
    expect(acceptedTable.queryByText("Literacy")).not.toBeInTheDocument();
  });

  test("returning to a previous axis starts from its default expansion", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));

    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Atopic",
    );
    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      resultAxes: TOPIC_CROSS_AXES,
    });
    rerender(<VisualisePage />);

    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Atheme",
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    rerender(<VisualisePage />);

    expect(screen.getByRole("button", { name: "Expand Literacy" }))
      .toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Collapse Literacy" }))
      .not.toBeInTheDocument();
  });

  test("preserves a fully collapsed axis when only the other axis changes", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse Education" }));

    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Atopic",
    );
    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      result: crossFacetResult(30, [
        ["level:education", "topic:access", 20],
        ["level:education", "topic:quality", 10],
      ]),
      resultAxes: TOPIC_CROSS_AXES,
    });
    rerender(<VisualisePage />);

    const table = within(screen.getByRole("table"));
    expect(table.getByRole("button", { name: "Expand Education" }))
      .toBeInTheDocument();
    expect(table.queryByText("Primary")).not.toBeInTheDocument();
    expect(table.getByRole("button", { name: "Collapse Topics" }))
      .toBeInTheDocument();
  });

  test("keeps a scheme axis nested when the other changes to Countries", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));

    mockUseUrlParams.mockReturnValue(
      `?row=scheme%3Alevel&column=${AXIS_COUNTRIES}`,
    );
    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      result: crossFacetResult(30, [
        ["level:lower-primary", "AU", 12],
        ["level:upper-primary", "NZ", 8],
        ["level:secondary", "AU", 10],
      ]),
      resultAxes: {
        row: CROSS_AXES.row,
        column: { kind: "literal", token: AXIS_COUNTRIES },
      },
    });
    rerender(<VisualisePage />);

    const table = within(screen.getByRole("table"));
    expect(table.getByRole("button", { name: "Collapse Primary" }))
      .toBeInTheDocument();
    expect(table.getByRole("columnheader", { name: "Australia" }))
      .toBeInTheDocument();
    expect(table.getByRole("columnheader", { name: "New Zealand" }))
      .toBeInTheDocument();
    expect(table.queryByRole("button", { name: /Expand Australia/ }))
      .not.toBeInTheDocument();
  });

  test("falls back to flat cell values when an applied scheme is unknown", () => {
    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Aunknown",
    );
    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      result: crossFacetResult(12, [
        ["level:primary", "unknown:value", 12],
      ]),
      resultAxes: {
        row: CROSS_AXES.row,
        column: { kind: "scheme", schemeUri: "scheme:unknown" },
      },
    });
    render(<VisualisePage />);

    const table = within(screen.getByRole("table"));
    expect(table.getByRole("button", { name: "Collapse Education" }))
      .toBeInTheDocument();
    expect(table.getByRole("columnheader", { name: "unknown:value" }))
      .toBeInTheDocument();
    expect(table.queryByRole("button", { name: /Expand unknown:value/ }))
      .not.toBeInTheDocument();
  });

  test("an axis swap resets both hierarchies instead of transposing state", () => {
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));

    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Atheme&column=scheme%3Alevel",
    );
    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      result: crossFacetResult(30, [
        ["theme:literacy", "level:primary", 20],
        ["theme:numeracy", "level:secondary", 10],
      ]),
      resultAxes: {
        row: CROSS_AXES.column,
        column: CROSS_AXES.row,
      },
    });
    rerender(<VisualisePage />);

    const table = within(screen.getByRole("table"));
    expect(table.getByRole("button", { name: "Expand Literacy" }))
      .toBeInTheDocument();
    expect(table.getByRole("button", { name: "Expand Primary" }))
      .toBeInTheDocument();
    expect(table.queryByText("Reading")).not.toBeInTheDocument();
    expect(table.queryByText("Lower primary")).not.toBeInTheDocument();
  });

  test("keeps row and column expansion independent for the same scheme", () => {
    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Alevel",
    );
    mockUseCrossFacets.mockReturnValue({
      ...nestedResultState(),
      result: crossFacetResult(20, [
        ["level:primary", "level:primary", 12],
        ["level:secondary", "level:secondary", 8],
      ]),
      resultAxes: { row: CROSS_AXES.row, column: CROSS_AXES.row },
    });
    render(<VisualisePage />);

    const expandPrimary = screen.getAllByRole("button", {
      name: "Expand Primary",
    });
    expect(expandPrimary).toHaveLength(2);
    fireEvent.click(expandPrimary[0]);
    expect(screen.getAllByRole("button", { name: "Collapse Primary" }))
      .toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Expand Primary" }))
      .toHaveLength(1);
  });

  test("adopts the default hierarchy when vocabulary arrives after the result", () => {
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: null,
      loading: true,
      error: null,
    });
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    expect(screen.queryByRole("button", { name: "Collapse Education" }))
      .not.toBeInTheDocument();

    nestedVocabulary();
    rerender(<VisualisePage />);
    expect(screen.getByRole("button", { name: "Collapse Education" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand Primary" }))
      .toBeInTheDocument();
  });

  test("guards an oversized expansion and Collapse all recovers locally", () => {
    mockUseCommunity.mockReturnValue(
      mappedCommunity({
        features: { ancestorClosedCodings: true },
        evidenceMapRenderLimits: { maxCells: 4 },
      }),
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    render(<VisualisePage />);

    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "This expansion is too large to display",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Collapse all");
    expect(screen.getByRole("button", { name: "Table" }))
      .toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Bubble" }));

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "This expansion is too large to display",
    );
    expect(screen.getByRole("button", { name: "Bubble" }))
      .toHaveAttribute("aria-pressed", "true");

    mockNavigate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bubble" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test("the coverage note gives way to the oversized-map error", () => {
    mockUseCommunity.mockReturnValue(
      mappedCommunity({
        features: { ancestorClosedCodings: true },
        evidenceMapRenderLimits: { maxCells: 4 },
      }),
    );
    // Fewer plotted than matched, so the note has a shortfall to explain.
    mockUseCrossFacets.mockReturnValue(
      nestedResultState({
        result: crossFacetResult(90, PAGE_NESTED_CELLS, 150),
      }),
    );
    const { container } = render(<VisualisePage />);
    expect(container.querySelector(".map-coverage-note")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));

    // The grid is no longer drawn, so a note about what sits on it would lie.
    expect(screen.getByRole("status")).toHaveTextContent(
      "This expansion is too large to display",
    );
    expect(container.querySelector(".map-coverage-note")).toBeNull();
  });

  test("filter results cannot change the active oversized layout guard", () => {
    mockUseCommunity.mockReturnValue(
      mappedCommunity({
        features: { ancestorClosedCodings: true },
        evidenceMapRenderLimits: { maxCells: 3 },
      }),
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { rerender } = render(<VisualisePage />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Collapse all");
    expect(
      screen.queryByText("Click a cell to view matching investigations"),
    ).not.toBeInTheDocument();

    const filtered =
      "?concept=level%3Asecondary&row=scheme%3Alevel&column=scheme%3Atheme";
    mockUseUrlParams.mockReturnValue(filtered);
    mockUseCrossFacets.mockReturnValue(
      nestedResultState({
        result: crossFacetResult(1, [
          ["level:secondary", "theme:numeracy", 1],
        ]),
        resultParams: parseSearchParams(filtered),
      }),
    );
    rerender(<VisualisePage />);

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "This expansion is too large to display",
    );
  });

  test("applies dimension limits to a flat fallback for an unknown scheme", () => {
    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Aunknown",
    );
    mockUseCommunity.mockReturnValue(
      mappedCommunity({
        features: { ancestorClosedCodings: true },
        evidenceMapRenderLimits: { maxCells: 1 },
      }),
    );
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(13, [
        ["level:primary", "unknown:first", 8],
        ["level:secondary", "unknown:second", 5],
      ]),
      resultAxes: {
        row: CROSS_AXES.row,
        column: { kind: "scheme", schemeUri: "scheme:unknown" },
      },
      resultParams: parseSearchParams(
        "?row=scheme%3Alevel&column=scheme%3Aunknown",
      ),
      loading: false,
      error: null,
    });
    render(<VisualisePage />);

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Choose different axes",
    );
  });

  test("ignores render limits while nested axes are disabled", () => {
    mockUseCommunity.mockReturnValue(
      mappedCommunity({ evidenceMapRenderLimits: { maxCells: 1 } }),
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    render(<VisualisePage />);

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByText(/too large to display/i)).not.toBeInTheDocument();
  });

  test("does not promise collapse recovery when top concepts exceed the limit", () => {
    const [levels, themes, topics] = PAGE_NESTED_SCHEMES;
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: [
        {
          ...levels,
          topConcepts: [
            ...levels.topConcepts,
            { uri: "level:vocational", label: "Vocational" },
          ],
        },
        {
          ...themes,
          topConcepts: [
            ...themes.topConcepts,
            { uri: "theme:context", label: "Context" },
          ],
        },
        topics,
      ],
      loading: false,
      error: null,
    });
    mockUseCommunity.mockReturnValue(
      mappedCommunity({
        features: { ancestorClosedCodings: true },
        evidenceMapRenderLimits: { maxCells: 3 },
      }),
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    render(<VisualisePage />);

    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse all" }))
      .toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Choose different axes",
    );
    expect(screen.getByRole("status")).not.toHaveTextContent(
      "Use Collapse all",
    );
  });

  test("opens only the applied axis scheme cards, including during an axis request", () => {
    mockUseCommunity.mockReturnValue(
      mappedCommunity({
        features: { ancestorClosedCodings: true },
      }),
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState());
    const { container, rerender } = render(<VisualisePage />);
    const panel = () =>
      within(container.querySelector<HTMLElement>(".map-config-panel")!);

    expect(panel().getByRole("button", { name: "Education Level" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(panel().getByRole("button", { name: "Education Theme" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(panel().getByRole("button", { name: "Education Topic" }))
      .toHaveAttribute("aria-expanded", "false");
    expect(panel().getByRole("button", { name: "Publication year" }))
      .toHaveAttribute("aria-expanded", "false");

    // The flag reaches the panel's concept filters, not just the axis cards.
    expect(panel().getByRole("button", { name: "Child concepts of Primary" }))
      .toBeTruthy();
    expect(panel().queryByLabelText("Lower primary")).toBeNull();
    fireEvent.change(panel().getByLabelText("Columns (x)"), {
      target: { value: "scheme:topic" },
    });
    expect(within(screen.getByRole("table")).getByText("Literacy"))
      .toBeInTheDocument();
    expect(within(screen.getByRole("table")).queryByText("Topics"))
      .not.toBeInTheDocument();

    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Alevel&column=scheme%3Atopic",
    );
    mockUseCrossFacets.mockReturnValue(nestedResultState({ loading: true }));
    rerender(<VisualisePage />);

    expect(panel().getByRole("button", { name: "Education Level" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(panel().getByRole("button", { name: "Education Theme" }))
      .toHaveAttribute("aria-expanded", "false");
    expect(panel().getByRole("button", { name: "Education Topic" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByRole("table")).getByText("Literacy"))
      .toBeInTheDocument();
  });
});

describe("VisualisePage analytics", () => {
  // An empty queue is what `track()` reads as "analytics enabled".
  beforeEach(() => {
    window._paq = [];
    mockUseCommunity.mockReturnValue(mappedCommunity());
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: SCHEMES,
      loading: false,
      error: null,
    });
  });
  afterEach(() => {
    window._paq = undefined;
  });

  test("files the filter search's events under the evidence map, with the keyword's result count", async () => {
    mockSearchReferences.mockResolvedValue({ total: { count: 0, is_lower_bound: false } });
    render(<VisualisePage />);
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await screen.findByText(/match “zzz” with these filters/);
    expect([
      ...mapEvents("Filter Search Started"),
      ...mapEvents("Keyword Search From No Filter Search Matches"),
    ]).toEqual([
      ["trackEvent", "EvidenceMap", "Filter Search Started", undefined, undefined],
      ["trackEvent", "EvidenceMap", "Keyword Search From No Filter Search Matches", "zzz", 0],
    ]);
  });

  test("reports a keyword search whose check fails once, with no count", async () => {
    mockSearchReferences.mockRejectedValue(new Error("down"));
    render(<VisualisePage />);
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await screen.findByText("Couldn’t check the search. Try again.");
    expect(
      mapEvents("Keyword Search From No Filter Search Matches").map((e) => [e[3], e[4]]),
    ).toEqual([["zzz", undefined]]);
  });

  test("reports a keyword search refused before counting, with no count", () => {
    render(<VisualisePage />);
    searchFilters("HIV/AIDS");
    fireEvent.click(keywordSearchButton("HIV/AIDS"));
    expect(
      mapEvents("Keyword Search From No Filter Search Matches").map((e) => [e[3], e[4]]),
    ).toEqual([["HIV/AIDS", undefined]]);
  });

  test("the panel keeps the map's keyword, and reports a search change only for a new one", async () => {
    mockSearchReferences.mockResolvedValue({ total: { count: 3, is_lower_bound: false } });
    // Already canonical, so every navigation below is the panel's.
    mockUseUrlParams.mockReturnValue("?q=zzz&row=scheme%3Alevel&column=scheme%3Atheme");
    render(<VisualisePage />);
    const lastUrl = () => mockNavigate.mock.calls.at(-1)?.[0];
    fireEvent.click(screen.getByLabelText("Secondary"));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(mockNavigate).toHaveBeenCalledOnce();
    expect(lastUrl()).toContain("q=zzz&");
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(2));
    expect(mapEvents("Search Changed")).toEqual([]);
    searchFilters("zzzz");
    fireEvent.click(keywordSearchButton("zzzz"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(3));
    expect(lastUrl()).toContain("q=zzzz&");
    expect(mapEvents("Search Changed").map((e) => e[3])).toEqual(["updated"]);
  });

  test("reports a value picked through the filter search when the panel applies it", () => {
    mockUseUrlParams.mockReturnValue("?q=zzz&row=scheme%3Alevel&column=scheme%3Atheme");
    render(<VisualisePage />);
    searchFilters("second");
    fireEvent.click(screen.getByLabelText(/^Secondary/));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(mapEvents("Filter Search Results Applied").map((e) => e[3])).toEqual(["Secondary"]);
  });

  test("reports a value picked through the filter search when its keyword search applies", async () => {
    mockSearchReferences.mockResolvedValue({ total: { count: 3, is_lower_bound: false } });
    mockUseUrlParams.mockReturnValue("?q=zzz&row=scheme%3Alevel&column=scheme%3Atheme");
    render(<VisualisePage />);
    searchFilters("second");
    fireEvent.click(screen.getByLabelText(/^Secondary/));
    searchFilters("qqq");
    fireEvent.click(keywordSearchButton("qqq"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
    expect(mapEvents("Filter Search Results Applied").map((e) => e[3])).toEqual(["Secondary"]);
  });

  test("ends the filter search and starts afresh when the map's URL changes", () => {
    mockUseUrlParams.mockReturnValue("?q=zzz&row=scheme%3Alevel&column=scheme%3Atheme");
    const { rerender } = render(<VisualisePage />);
    searchFilters("second");
    mockUseUrlParams.mockReturnValue("?q=yyy&row=scheme%3Alevel&column=scheme%3Atheme");
    rerender(<VisualisePage />);
    searchFilters("prim");
    expect(mapEvents("Filter Search Performed").map((e) => e[3])).toEqual(["second"]);
    expect(mapEvents("Filter Search Started")).toHaveLength(2);
  });

  test("forgets a value picked through the filter search once the panel is reset", () => {
    mockUseUrlParams.mockReturnValue("?q=zzz&row=scheme%3Alevel&column=scheme%3Atheme");
    render(<VisualisePage />);
    searchFilters("second");
    fireEvent.click(screen.getByLabelText(/^Secondary/));
    searchFilters("");
    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
    fireEvent.click(screen.getByLabelText(/^Secondary/));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(mapEvents("Filter Search Results Applied")).toEqual([]);
  });

  function mapEvents(action?: string) {
    return (window._paq ?? []).filter(
      (e) =>
        e[0] === "trackEvent" &&
        e[1] === "EvidenceMap" &&
        (action === undefined || e[2] === action),
    );
  }

  const FILTERED =
    "?concept=level%3Aprimary&country=KE&row=scheme%3Alevel&column=scheme%3Atheme";

  test("tracks the axis pair and every active filter once per distinct view", () => {
    mockUseUrlParams.mockReturnValue(FILTERED);
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(4, [["level:primary", "theme:literacy", 4]]),
      resultParams: parseSearchParams(FILTERED),
      loading: false,
      error: null,
    });
    const { rerender } = render(<VisualisePage />);

    expect(mapEvents()).toEqual([
      ["trackEvent", "EvidenceMap", "Map Viewed", "Education Level × Education Theme", undefined],
      ["trackEvent", "EvidenceMap", "Filter Applied", "Primary", undefined],
      ["trackEvent", "EvidenceMap", "Filter Applied", "Kenya", undefined],
      ["trackEvent", "EvidenceMap", "Filter Category Applied", "Education Level", undefined],
      ["trackEvent", "EvidenceMap", "Filter Category Applied", "Country", undefined],
    ]);

    // Same view re-rendered: no re-count.
    rerender(<VisualisePage />);
    expect(mapEvents()).toHaveLength(5);
  });

  test("tracks the view on screen, not one still being fetched", () => {
    // The URL has moved on to Secondary; the rendered map is still Primary's.
    mockUseUrlParams.mockReturnValue(
      "?concept=level%3Asecondary&row=scheme%3Alevel&column=scheme%3Atheme",
    );
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(4, [["level:primary", "theme:literacy", 4]]),
      resultParams: parseSearchParams(FILTERED),
      loading: true,
      error: null,
    });
    render(<VisualisePage />);

    expect(mapEvents("Filter Applied").map((e) => e[3])).toEqual([
      "Primary",
      "Kenya",
    ]);
  });

  test("names the two empty states apart, and fires neither on a populated map", () => {
    mockUseUrlParams.mockReturnValue("");
    // Nothing matches the filters at all.
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, []),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    const { unmount } = render(<VisualisePage />);
    expect(mapEvents("No Coverage").map((e) => e[3])).toEqual(["over-filtered"]);
    unmount();

    // References match, but none carry a value on both axes.
    window._paq = [];
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, [], 7),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    const second = render(<VisualisePage />);
    expect(mapEvents("No Coverage").map((e) => e[3])).toEqual(["no-coverage"]);
    second.unmount();

    window._paq = [];
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(4, [["level:primary", "theme:literacy", 4]]),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    render(<VisualisePage />);
    expect(mapEvents("No Coverage")).toEqual([]);
  });

  test("tracks the view toggle, cell and header clicks", () => {
    mockUseUrlParams.mockReturnValue("");
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(9, [["level:primary", "theme:literacy", 6]]),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);

    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Literacy: view matching results." }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Primary: view matching results." }),
    );
    fireEvent.click(
      container.querySelector<HTMLButtonElement>(".evidence-map__cell-button")!,
    );

    expect(mapEvents("View Toggled").map((e) => e[3])).toEqual(["table"]);
    expect(mapEvents("Column Clicked").map((e) => e[3])).toEqual(["Literacy"]);
    expect(mapEvents("Row Clicked").map((e) => e[3])).toEqual(["Primary"]);
    expect(mapEvents("Cell Clicked").map((e) => e[3])).toEqual([
      "Primary × Literacy",
    ]);
  });

  test("does not count local hierarchy changes as new map views", () => {
    nestedAxesCommunity();
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(90, PAGE_NESTED_CELLS),
      resultAxes: CROSS_AXES,
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    render(<VisualisePage />);
    expect(mapEvents("Map Viewed")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Expand Primary" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Literacy" }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));

    expect(mapEvents("Map Viewed")).toHaveLength(1);
    expect(mapEvents("Axes Changed")).toEqual([]);
    expect(mapEvents("View Toggled")).toEqual([]);
  });

  test("a clicked value carries its branch, the way a filter on it would", () => {
    mockUseUrlParams.mockReturnValue("");
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: NESTED_SCHEMES,
      loading: false,
      error: null,
    });
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(6, [["level:primary", "theme:literacy", 6]]),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    render(<VisualisePage />);

    fireEvent.click(
      screen.getByRole("button", { name: "Literacy: view matching results." }),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Primary, Literacy:/ }));

    expect(mapEvents("Column Clicked").map((e) => e[3])).toEqual([
      "Learning > Literacy",
    ]);
    expect(mapEvents("Cell Clicked").map((e) => e[3])).toEqual([
      "Primary × Learning > Literacy",
    ]);
  });

  test("counts a deliberate axis change apart from the views it produces", () => {
    // The map is on a swapped (non-default) pair, so resetting is a real change.
    mockUseUrlParams.mockReturnValue(
      "?row=scheme%3Atheme&column=scheme%3Alevel",
    );
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, []),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);

    // Landing on the swapped pair is a view, not a choice.
    expect(mapEvents("Axes Changed")).toEqual([]);

    const banner = container.querySelector<HTMLElement>(
      ".evidence-map-view__banner",
    )!;
    fireEvent.click(within(banner).getByRole("button", { name: "Reset all" }));
    expect(mapEvents("Axes Changed").map((e) => e[3])).toEqual([
      "Education Level × Education Theme",
    ]);
  });

  test("does not count an axis change when only the filters moved", () => {
    // Already on the default pair: resetting clears filters but not axes.
    mockUseUrlParams.mockReturnValue("?concept=level%3Aprimary");
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, []),
      resultParams: parseSearchParams("?concept=level%3Aprimary"),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);

    const banner = container.querySelector<HTMLElement>(
      ".evidence-map-view__banner",
    )!;
    fireEvent.click(within(banner).getByRole("button", { name: "Reset all" }));
    expect(mapEvents("Axes Changed")).toEqual([]);
  });

  test("distinguishes the banner's one-click reset from the panel's draft reset", () => {
    mockUseUrlParams.mockReturnValue("");
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(0, []),
      resultParams: parseSearchParams(""),
      loading: false,
      error: null,
    });
    const { container } = render(<VisualisePage />);

    const banner = container.querySelector<HTMLElement>(
      ".evidence-map-view__banner",
    )!;
    fireEvent.click(within(banner).getByRole("button", { name: "Reset all" }));
    const panel = container.querySelector<HTMLElement>(".map-config-panel")!;
    fireEvent.click(within(panel).getByRole("button", { name: "Reset all" }));

    expect(mapEvents("Reset All").map((e) => e[3])).toEqual([
      "banner",
      "panel",
    ]);
  });
});

describe("VisualisePage source", () => {
  function renderAt(search: string) {
    mockUseUrlParams.mockReturnValue(search);
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(5, [["level:primary", "theme:literacy", 5]]),
      resultAxes: CROSS_AXES,
      resultParams: parseSearchParams(search),
      loading: false,
      error: null,
    });
    return render(<VisualisePage />);
  }

  beforeEach(() => mockUseCommunity.mockReturnValue(mappedCommunity()));

  test("View results opens Search with the map's query and filters", () => {
    renderAt("?q=phonics&country=KE&row=scheme%3Alevel&column=scheme%3Atheme");
    expect(screen.getByRole("link", { name: /^view results/i })).toHaveAttribute(
      "href",
      "/test?q=phonics&country=KE",
    );
  });

  test("an edited search keeps the map's filters and axes", async () => {
    mockSearchReferences.mockResolvedValue({ total: { count: 3, is_lower_bound: false } });
    renderAt("?q=phonics&country=KE&row=scheme%3Alevel&column=scheme%3Atheme");
    mockNavigate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /search.*phonics/i }));
    const field = screen.getByLabelText("Search to map");
    fireEvent.input(field, { target: { value: "reading" } });
    fireEvent.keyDown(field, { key: "Enter" });

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        "/test/visualise?q=reading&country=KE&row=scheme%3Alevel&column=scheme%3Atheme",
      ),
    );
    expect(mockSearchReferences).toHaveBeenCalledWith(
      "reading",
      expect.objectContaining({ countryCodes: ["KE"] }),
    );
  });
});

describe("VisualisePage config panel hydration", () => {
  const FILTERED =
    "?concept=level%3Asecondary&row=scheme%3Alevel&column=scheme%3Atheme";

  function vocabWith(
    schemes: ConceptScheme[] | null,
    { loading = false, error = null }: { loading?: boolean; error?: Error | null } = {},
  ) {
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes,
      loading,
      error,
    });
  }

  beforeEach(() => {
    mockUseCommunity.mockReturnValue(mappedCommunity());
    mockUseUrlParams.mockReturnValue(FILTERED);
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(1, [["level:secondary", "theme:numeracy", 1]]),
      resultAxes: CROSS_AXES,
      resultParams: parseSearchParams(FILTERED),
      loading: false,
      error: null,
    });
  });

  test("withholds the draft until the vocabulary arrives", () => {
    vocabWith(null, { loading: true });
    render(<VisualisePage />);

    expect(screen.getByRole("heading", { name: "Configure map" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
    // Every facet request carries the URL's concept filters or isn't made.
    for (const [params] of mockUseSearchFacets.mock.calls) {
      expect(params.conceptFilters).toEqual([["level:secondary"]]);
    }
  });

  test("hydrates the URL's filters once the vocabulary arrives", () => {
    // The reported repro: the panel draws before the vocabulary resolves, so
    // it has to pick the filters up on the render that brings the schemes.
    vocabWith(null, { loading: true });
    const { rerender } = render(<VisualisePage />);
    vocabWith(SCHEMES);
    rerender(<VisualisePage />);

    expect(
      (screen.getByLabelText("Secondary") as HTMLInputElement).checked,
    ).toBe(true);
    // Clean on arrival: the panel can't drop the filter without a user edit.
    expect(
      (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  test("a vocabulary failure keeps the panel usable and carries the URL's concept filter through", () => {
    vocabWith(null, { error: new Error("boom") });
    render(<VisualisePage />);

    expect(screen.getByText(/Concept filters couldn't be loaded/)).toBeInTheDocument();
    expect(screen.getByLabelText("Rows (y)")).toBeInTheDocument();
    expect(
      (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

describe("VisualisePage on small screens", () => {
  const PANEL_OPEN_KEY = "evidence-map-panel-open";
  let matchMedia: { mockRestore(): void } | undefined;

  function screenMatches(...queries: string[]) {
    matchMedia = vi
      .spyOn(window, "matchMedia")
      .mockImplementation(
        (media) => ({ matches: queries.includes(media), media }) as MediaQueryList,
      );
  }

  beforeEach(() => {
    mockUseCommunity.mockReturnValue(mappedCommunity());
    mockUseCrossFacets.mockReturnValue({
      result: crossFacetResult(9, [["level:primary", "theme:literacy", 6]]),
      loading: false,
      error: null,
    });
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: SCHEMES,
      loading: false,
      error: null,
    });
  });

  afterEach(() => {
    matchMedia?.mockRestore();
    document.documentElement.style.removeProperty("--map-dense");
  });

  test("folds the panel to its rail below 1440px; rail and Hide panel toggle it and remember the choice", () => {
    screenMatches("(max-width: 1440px)");
    render(<VisualisePage />);

    expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Configure map" }));

    expect(screen.getByRole("button", { name: "Show results" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide panel" })).toHaveFocus();
    expect(localStorage.getItem(PANEL_OPEN_KEY)).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));

    expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
    expect(screen.getByRole("button", { name: "Configure map" })).toHaveFocus();
    expect(localStorage.getItem(PANEL_OPEN_KEY)).toBe("false");
  });

  test("Configure in panel opens the folded panel at its filters", () => {
    screenMatches("(max-width: 1440px)");
    render(<VisualisePage />);

    fireEvent.click(screen.getByRole("button", { name: /^filters/i }));
    fireEvent.click(screen.getByRole("button", { name: /configure in panel/i }));

    expect(screen.getByRole("button", { name: "Show results" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Filters" })).toHaveFocus();
  });

  test("a keyword search from the filter search redraws the map with the panel's ticks", async () => {
    mockSearchReferences.mockResolvedValue({ total: { count: 3, is_lower_bound: false } });
    render(<VisualisePage />);
    fireEvent.click(screen.getByLabelText("Secondary"));
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
    const url = mockNavigate.mock.calls.at(-1)?.[0];
    expect(url).toContain("q=zzz");
    expect(url).toContain("secondary");
    expect(mockSearchReferences).toHaveBeenCalledWith(
      "zzz",
      expect.objectContaining({ conceptFilters: [["level:secondary"]] }),
    );
  });

  test("keeps an unapplied draft across Hide and reopen", () => {
    render(<VisualisePage />);
    fireEvent.click(screen.getByLabelText("Secondary"));
    fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
    fireEvent.click(screen.getByRole("button", { name: "Configure map" }));

    expect((screen.getByLabelText("Secondary") as HTMLInputElement).checked).toBe(
      true,
    );
  });

  test("the panel keeps focus on Hide panel when the vocabulary arrives", () => {
    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: null,
      loading: true,
      error: null,
    });
    const { rerender } = render(<VisualisePage />);
    screen.getByRole("button", { name: "Hide panel" }).focus();

    mockUseVocabulary.mockReturnValue({
      labels: LABELS,
      broader: null,
      definitions: null,
      schemes: SCHEMES,
      loading: false,
      error: null,
    });
    rerender(<VisualisePage />);

    expect(screen.getByRole("button", { name: "Hide panel" })).toHaveFocus();
  });

  test("a remembered choice beats the screen-size default", () => {
    localStorage.setItem(PANEL_OPEN_KEY, "false");
    render(<VisualisePage />);
    expect(screen.getByRole("button", { name: "Configure map" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
  });

  test("the rail counts each applied filter value", () => {
    localStorage.setItem(PANEL_OPEN_KEY, "false");
    mockUseUrlParams.mockReturnValue(
      "?concept=level%3Asecondary&country=KE,NG&country_wb_income_group=LIC&row=scheme%3Alevel&column=scheme%3Atheme",
    );
    render(<VisualisePage />);
    expect(
      screen.getByRole("button", { name: "Configure map, 4 filters applied" }),
    ).toHaveTextContent("4");
  });

  test("defaults to small cells on a small screen, still overridable", () => {
    // jsdom loads no stylesheets, so stand in for variables.css's media query.
    document.documentElement.style.setProperty("--map-dense", "1");
    const { container } = render(<VisualisePage />);
    const geometry = () =>
      container
        .querySelector<HTMLElement>(".evidence-map")!
        .style.getPropertyValue("--evidence-map-cell-height");

    expect(geometry()).toBe(`${CELL_SIZES.small.cellHeight}px`);
    fireEvent.change(screen.getByLabelText("Cell size"), {
      target: { value: "large" },
    });
    expect(geometry()).toBe(`${CELL_SIZES.large.cellHeight}px`);
  });
});
