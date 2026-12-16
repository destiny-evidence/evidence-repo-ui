import { describe, test, expect, vi } from "vitest";
import {
  act,
  render,
  screen,
  fireEvent,
  within,
  cleanup,
  waitFor,
} from "@testing-library/preact";

// Inert facet-count fetch across the suite (the panel previews the draft via it).
vi.mock("@/hooks/useSearchFacets", () => ({
  useSearchFacets: vi.fn(() => ({ counts: null, loading: false, error: null })),
}));

import { MapConfigPanel } from "@/components/visualise/MapConfigPanel";
import { ApiError } from "@/api/client";
import {
  AXIS_COUNTRIES,
  AXIS_INCOME_GROUPS,
  axisToken,
} from "@/services/crossFacets";
import type { ComponentProps } from "preact";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";
import type { EvidenceMapAxes } from "@/types/models";
import { deferred, makeSearchParams } from "../../fixtures";
import {
  DEEP_OUTCOME_SCHEME_FIXTURE,
  DOCUMENT_TYPE_SCHEME,
  OUTCOME_SCHEME_FIXTURE,
  URI_JOURNAL,
  filterSearchBox,
  keywordSearchButton,
  searchFilters,
} from "../filters/fixtures";

const SCHEMES: ConceptScheme[] = [OUTCOME_SCHEME_FIXTURE, DOCUMENT_TYPE_SCHEME];

// row = Outcome, column = Document type.
const AXES: EvidenceMapAxes = {
  row: { kind: "scheme", schemeUri: OUTCOME_SCHEME_FIXTURE.uri },
  column: { kind: "scheme", schemeUri: DOCUMENT_TYPE_SCHEME.uri },
};

function noop() {}

type PanelProps = ComponentProps<typeof MapConfigPanel>;

const baseProps: PanelProps = {
  schemes: SCHEMES,
  loading: false,
  hidden: false,
  onHide: () => {},
  appliedAxes: AXES,
  defaultAxes: AXES,
  appliedConceptFilters: [],
  appliedCountryCodes: [],
  appliedWbIncomeGroupIds: [],
  appliedStartYear: undefined,
  appliedEndYear: undefined,
  params: makeSearchParams(),
  countNoun: "investigations",
  onApply: noop,
  countMatches: () => Promise.resolve(1),
};

function renderPanel(overrides: Partial<PanelProps> = {}) {
  return render(<MapConfigPanel {...baseProps} {...overrides} />);
}

function rowSelect() {
  return screen.getByLabelText("Rows (y)") as HTMLSelectElement;
}
function columnSelect() {
  return screen.getByLabelText("Columns (x)") as HTMLSelectElement;
}
function showResults() {
  return screen.getByRole("button", { name: "Show results" });
}

describe("MapConfigPanel", () => {
  test("axis dropdowns reflect the applied axes and offer schemes + Countries", () => {
    renderPanel();
    expect(rowSelect().value).toBe(axisToken(AXES.row));
    expect(columnSelect().value).toBe(axisToken(AXES.column));

    // Both scheme labels (display form, "Scheme" stripped) and Countries are
    // present as options in each dropdown.
    const row = within(rowSelect());
    expect(row.getByRole("option", { name: "Outcome" })).toBeInTheDocument();
    expect(row.getByRole("option", { name: "Document type" })).toBeInTheDocument();
    expect(row.getByRole("option", { name: "Countries" })).toBeInTheDocument();
  });

  test("omits the Countries axis option where the country facet is unsupported", () => {
    renderPanel({ showCountryDerivedFilters: false });
    // Scheme axes are still offered...
    const row = within(rowSelect());
    expect(row.getByRole("option", { name: "Outcome" })).toBeInTheDocument();
    expect(row.getByRole("option", { name: "Document type" })).toBeInTheDocument();
    // ...but Countries is gone: with an empty country facet a Countries-axis
    // map issues a cross-facet query against a missing facet and fails.
    expect(row.queryByRole("option", { name: "Countries" })).toBeNull();
    expect(
      within(columnSelect()).queryByRole("option", { name: "Countries" }),
    ).toBeNull();
  });

  test("offers the World Bank income groups axis only behind showCountryDerivedFilters", () => {
    const { unmount } = renderPanel({ showCountryDerivedFilters: false });
    const option = { name: "World Bank income groups" };
    expect(within(rowSelect()).queryByRole("option", option)).toBeNull();
    unmount();

    const onApply = vi.fn();
    renderPanel({ onApply });
    expect(within(rowSelect()).getByRole("option", option)).toBeInTheDocument();
    expect(within(columnSelect()).getByRole("option", option)).toBeInTheDocument();

    fireEvent.change(columnSelect(), { target: { value: AXIS_INCOME_GROUPS } });
    fireEvent.click(showResults());
    expect(onApply.mock.calls[0][0].axes).toEqual({
      row: AXES.row,
      column: { kind: "literal", token: AXIS_INCOME_GROUPS },
    });
  });

  test("names an applied literal axis by its title even where it isn't offered", () => {
    renderPanel({
      showCountryDerivedFilters: false,
      appliedAxes: {
        row: AXES.row,
        column: { kind: "literal", token: AXIS_INCOME_GROUPS },
      },
    });
    expect(columnSelect().value).toBe(AXIS_INCOME_GROUPS);
    expect(
      within(columnSelect()).getByRole("option", { name: "World Bank income groups" }),
    ).toBeInTheDocument();
  });

  test("sorts the dropdown options alphabetically by label", () => {
    renderPanel();
    const labels = within(rowSelect())
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(labels).toEqual([
      "Countries",
      "Document type",
      "Outcome",
      "World Bank income groups",
    ]);
  });

  test("picking the other axis's field swaps the axes", () => {
    renderPanel();
    fireEvent.change(rowSelect(), {
      target: { value: DOCUMENT_TYPE_SCHEME.uri },
    });
    expect(rowSelect().value).toBe(DOCUMENT_TYPE_SCHEME.uri);
    expect(columnSelect().value).toBe(OUTCOME_SCHEME_FIXTURE.uri);
  });

  test("Swap axes swaps the axes", () => {
    renderPanel();
    expect(rowSelect().value).toBe(OUTCOME_SCHEME_FIXTURE.uri);
    fireEvent.click(screen.getByRole("button", { name: "Swap axes" }));
    expect(rowSelect().value).toBe(DOCUMENT_TYPE_SCHEME.uri);
    expect(columnSelect().value).toBe(OUTCOME_SCHEME_FIXTURE.uri);
  });

  test("Show results is disabled until something changes", () => {
    renderPanel();
    expect(showResults()).toHaveAttribute("aria-disabled", "true");
  });

  test("changing an axis enables Show results", () => {
    renderPanel();
    fireEvent.change(rowSelect(), { target: { value: AXIS_COUNTRIES } });
    expect(rowSelect().value).toBe(AXIS_COUNTRIES);
    expect(showResults()).not.toHaveAttribute("aria-disabled");
  });

  test("toggling a filter enables Show results", () => {
    renderPanel();
    fireEvent.click(screen.getByLabelText("Journal Article"));
    expect(showResults()).not.toHaveAttribute("aria-disabled");
  });

  test("Show results applies the drafted axes and filters together", () => {
    const onApply = vi.fn();
    renderPanel({ onApply });

    fireEvent.change(rowSelect(), { target: { value: AXIS_COUNTRIES } });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    fireEvent.click(showResults());

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0]).toEqual({
      axes: {
        row: { kind: "literal", token: AXIS_COUNTRIES },
        column: { kind: "scheme", schemeUri: DOCUMENT_TYPE_SCHEME.uri },
      },
      filters: {
        conceptFilters: [[URI_JOURNAL]],
        countryCodes: [],
        wbIncomeGroupIds: [],
        startYear: undefined,
        endYear: undefined,
      },
    });
  });

  test("Reset all restores the default axes and clears filter selections", () => {
    renderPanel();
    fireEvent.change(rowSelect(), { target: { value: AXIS_COUNTRIES } });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    expect(
      (screen.getByLabelText("Journal Article") as HTMLInputElement).checked,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    expect(rowSelect().value).toBe(axisToken(AXES.row));
    expect(
      (screen.getByLabelText("Journal Article") as HTMLInputElement).checked,
    ).toBe(false);
    // Back to equal-to-applied → Show results re-greys.
    expect(showResults()).toHaveAttribute("aria-disabled", "true");
  });

  test("the income group card follows the flag and its selection is applied and reset", () => {
    const onApply = vi.fn();
    renderPanel({
      onApply,
      expandOnMountFilters: ["wbIncomeGroup"],
    });
    fireEvent.click(screen.getByLabelText(/^Low income/));
    expect(showResults()).not.toHaveAttribute("aria-disabled");
    fireEvent.click(showResults());
    expect(onApply.mock.calls[0][0].filters).toMatchObject({ wbIncomeGroupIds: ["LIC"] });

    fireEvent.click(screen.getByLabelText(/^High income/));
    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
    expect((screen.getByLabelText(/^High income/) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText(/^Low income/) as HTMLInputElement).checked).toBe(false);

    cleanup();
    renderPanel({ showCountryDerivedFilters: false });
    expect(screen.queryByRole("button", { name: /World Bank income group/ })).toBeNull();
  });

  test("Reset all restores the community default axes, not the applied axes", () => {
    // defaults != applied, so the assertion can only pass if handleReset reads
    // defaultAxes (the base case where the two are equal can't tell them apart).
    renderPanel({
      defaultAxes: AXES,
      appliedAxes: {
        row: { kind: "literal", token: AXIS_COUNTRIES },
        column: { kind: "scheme", schemeUri: OUTCOME_SCHEME_FIXTURE.uri },
      },
    });
    // Hydrated from appliedAxes.
    expect(rowSelect().value).toBe(AXIS_COUNTRIES);

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    // Landed on the community defaults, not back on the applied axes.
    expect(rowSelect().value).toBe(axisToken(AXES.row));
    expect(columnSelect().value).toBe(axisToken(AXES.column));
    // Defaults differ from applied, so the reset draft is dirty.
    expect(showResults()).not.toHaveAttribute("aria-disabled");
  });

  test("hydrates the axis drafts from appliedAxes (independent of defaults)", () => {
    renderPanel({
      appliedAxes: {
        row: { kind: "literal", token: AXIS_COUNTRIES },
        column: { kind: "scheme", schemeUri: OUTCOME_SCHEME_FIXTURE.uri },
      },
    });
    expect(rowSelect().value).toBe(AXIS_COUNTRIES);
    expect(columnSelect().value).toBe(axisToken({
      kind: "scheme",
      schemeUri: OUTCOME_SCHEME_FIXTURE.uri,
    }));
  });
});

describe("keyword search from the filter search", () => {
  test("checks the keyword has results, then applies it with the axes chosen meanwhile", async () => {
    const onApply = vi.fn();
    const check = deferred<number>();
    const countMatches = vi.fn(() => check.promise);
    renderPanel({ onApply, countMatches });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
    expect(countMatches).toHaveBeenCalledWith("zzz", expect.anything());
    fireEvent.change(rowSelect(), { target: { value: DOCUMENT_TYPE_SCHEME.uri } });
    check.resolve(4);
    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        axes: { row: AXES.column, column: AXES.row },
        filters: expect.anything(),
        q: "zzz",
      }),
    );
  });

  test("keeps the draft and says why when the keyword has no results or can't be checked", async () => {
    const onApply = vi.fn();
    const countMatches = vi
      .fn()
      .mockResolvedValueOnce(0)
      .mockRejectedValueOnce(new Error("search failed"));
    renderPanel({ onApply, countMatches });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    expect(await screen.findByRole("alert")).toHaveTextContent("No investigations match “zzz”.");
    fireEvent.click(keywordSearchButton("zzz"));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn’t check the search. Try again.",
      ),
    );
    expect(onApply).not.toHaveBeenCalled();
    expect(filterSearchBox()).toHaveValue("zzz");
  });

  test("adds “with these filters” when a keyword finds nothing and a filter is ticked", async () => {
    renderPanel({ countMatches: vi.fn().mockResolvedValue(0) });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No investigations match “zzz” with these filters.",
    );
  });

  test("explains text the search can't read instead of counting it, until the text changes", () => {
    const countMatches = vi.fn();
    renderPanel({ countMatches });
    searchFilters("HIV/AIDS");
    fireEvent.click(keywordSearchButton("HIV/AIDS"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Slashes can’t be searched. Put \"HIV/AIDS\" in quotes to search it as one phrase.",
    );
    expect(countMatches).not.toHaveBeenCalled();
    searchFilters("HIV/AID");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("explains a keyword the search rejects that the local check let through", async () => {
    const countMatches = vi.fn().mockRejectedValue(new ApiError(400, "Bad Query String"));
    renderPanel({ countMatches });
    searchFilters("NOT NOT phonics");
    fireEvent.click(keywordSearchButton("NOT NOT phonics"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Part of this query can’t be searched. Check the operators, brackets and quotes.",
    );
  });

  test("drops a check that finishes after the search text or filters change, or after unmount", async () => {
    const onApply = vi.fn();
    const checks = [deferred<number>(), deferred<number>(), deferred<number>()];
    const countMatches = vi.fn();
    for (const check of checks) countMatches.mockReturnValueOnce(check.promise);
    const { unmount } = renderPanel({
      onApply,
      countMatches,
      appliedWbIncomeGroupIds: ["LIC"],
    });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    searchFilters("zzzz");
    await act(async () => checks[0].resolve(5));
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
    await act(async () => checks[1].resolve(5));
    fireEvent.click(keywordSearchButton("zzz"));
    unmount();
    await act(async () => checks[2].resolve(5));
    expect(countMatches).toHaveBeenCalledTimes(3);
    expect(onApply).not.toHaveBeenCalled();
  });

  test("nothing applies once the panel unmounts, even as the count settles", async () => {
    let unmounted = false;
    const appliedWhileUnmounted: boolean[] = [];
    const check = deferred<number>();
    const { unmount } = renderPanel({
      onApply: () => appliedWhileUnmounted.push(unmounted),
      countMatches: () => check.promise,
    });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await act(async () => {
      void check.promise.then(() => {
        unmount();
        unmounted = true;
      });
      check.resolve(7);
      await new Promise((settled) => setTimeout(settled));
    });
    expect(appliedWhileUnmounted).not.toContain(true);
  });

  test("an edit ends a check for good, even when the edit is reversed; the next click checks afresh", async () => {
    const onApply = vi.fn();
    const checks = [deferred<number>(), deferred<number>(), deferred<number>()];
    const countMatches = vi.fn();
    for (const check of checks) countMatches.mockReturnValueOnce(check.promise);
    renderPanel({ onApply, countMatches });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    searchFilters("zzzz");
    searchFilters("zzz");
    await act(async () => checks[0].resolve(5));
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(keywordSearchButton("zzz"));
    fireEvent.click(screen.getByLabelText("Journal Article"));
    fireEvent.click(screen.getByLabelText("Journal Article"));
    await act(async () => checks[1].reject(new Error("search failed")));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(keywordSearchButton("zzz"));
    await act(async () => checks[2].resolve(5));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});

describe("keyword search for the keyword in use", () => {
  test("applies and checks nothing until the axes or filters change, and clears the filter search", async () => {
    const onApply = vi.fn();
    const countMatches = vi.fn().mockResolvedValue(3);
    renderPanel({ onApply, countMatches, params: makeSearchParams({ q: "zzz" }) });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await waitFor(() => expect(filterSearchBox()).toHaveValue(""));
    expect(onApply).not.toHaveBeenCalled();
    expect(countMatches).not.toHaveBeenCalled();
    fireEvent.change(rowSelect(), { target: { value: DOCUMENT_TYPE_SCHEME.uri } });
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        axes: { row: AXES.column, column: AXES.row },
        filters: expect.anything(),
        q: "zzz",
      }),
    );
    expect(countMatches).toHaveBeenCalledTimes(1);
  });
});

describe("collapsible concept filters", () => {
  test("flag on collapses deep children behind a toggle in the scheme card", () => {
    renderPanel({
      schemes: [DEEP_OUTCOME_SCHEME_FIXTURE, DOCUMENT_TYPE_SCHEME],
      collapsibleConceptFilters: true,
    });
    fireEvent.click(screen.getByRole("button", { name: /Outcome/ }));
    expect(screen.queryByLabelText("School Fees")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Child concepts of Education Finance",
      }),
    );
    expect(screen.getByLabelText("School Fees")).toBeDefined();
  });

  test("flag off renders the full tree with no toggles", () => {
    renderPanel({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE, DOCUMENT_TYPE_SCHEME] });
    fireEvent.click(screen.getByRole("button", { name: /Outcome/ }));
    expect(screen.getByLabelText("School Fees")).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: "Child concepts of Education Finance",
      }),
    ).toBeNull();
  });
});

describe("vocabulary not yet available", () => {
  test("while loading, the panel holds its heading and withholds Show results", () => {
    renderPanel({ schemes: null, loading: true, appliedConceptFilters: [[URI_JOURNAL]] });
    expect(screen.getByRole("heading", { name: "Configure map" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading filters…");
    // Committing here would drop the applied filters the draft can't yet read.
    expect(screen.queryByRole("button", { name: "Show results" })).toBeNull();
    expect(screen.queryByLabelText("Rows (y)")).toBeNull();
  });

  test("a vocabulary failure keeps axes, year and country usable and carries applied concept filters through", () => {
    const onApply = vi.fn();
    renderPanel({ schemes: null, appliedConceptFilters: [[URI_JOURNAL]], onApply });
    expect(screen.getByText(/Concept filters couldn't be loaded/)).toBeInTheDocument();
    expect(screen.getByText("Publication year")).toBeInTheDocument();
    expect(screen.queryByLabelText("Journal Article")).toBeNull();
    // Clean on arrival: the applied filter can't be shown, but it isn't
    // counted as dropped either.
    expect(showResults()).toHaveAttribute("aria-disabled", "true");

    fireEvent.change(rowSelect(), { target: { value: AXIS_COUNTRIES } });
    fireEvent.click(showResults());
    expect(onApply.mock.calls[0][0].filters.conceptFilters).toEqual([[URI_JOURNAL]]);
  });

  test("Reset all clears concept filters the panel can't display", () => {
    const onApply = vi.fn();
    renderPanel({ schemes: null, appliedConceptFilters: [[URI_JOURNAL]], onApply });
    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
    expect(showResults()).not.toHaveAttribute("aria-disabled");
    fireEvent.click(showResults());
    expect(onApply.mock.calls[0][0].filters.conceptFilters).toEqual([]);
  });

  test("a vocabulary with nothing filterable still counts as loaded", () => {
    renderPanel({ schemes: [] });
    expect(screen.getByLabelText("Rows (y)")).toBeInTheDocument();
    expect(screen.getByText("Publication year")).toBeInTheDocument();
    expect(showResults()).toHaveAttribute("aria-disabled", "true");
  });
});
