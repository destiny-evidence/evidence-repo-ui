import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, cleanup } from "@testing-library/preact";

// Module-level mock so FilterDrawer's internal facet-count fetch is inert
// across the suite; individual tests set the return when they care.
vi.mock("@/hooks/useSearchFacets", () => ({
  useSearchFacets: vi.fn(() => ({
    counts: null,
    loading: false,
    error: null,
  })),
}));

import { FilterDrawer, type AppliedFilters } from "@/components/filters/FilterDrawer";
import { useSearchFacets } from "@/hooks/useSearchFacets";
import type { ComponentProps } from "preact";
import { useState } from "preact/hooks";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";
import { makeSearchParams } from "../../fixtures";
import {
  DEEP_OUTCOME_SCHEME_FIXTURE,
  DOCUMENT_TYPE_SCHEME,
  OUTCOME_SCHEME_FIXTURE,
  URI_ACCESS,
  URI_JOURNAL,
  URI_EDUCATION_FINANCE,
  URI_LEARNING,
  URI_SCHOOL_FEES,
  filterSearchBox,
  keywordSearchButton,
  searchFilters,
} from "./fixtures";

const mockUseSearchFacets = vi.mocked(useSearchFacets);

const defaultParams = makeSearchParams();

function setCounts({
  concepts = new Map<string, number>(),
  countries = new Map<string, number>(),
  wbIncomeGroups = new Map<string, number>(),
  loading = false,
}: {
  concepts?: ReadonlyMap<string, number>;
  countries?: ReadonlyMap<string, number>;
  wbIncomeGroups?: ReadonlyMap<string, number>;
  loading?: boolean;
} = {}) {
  mockUseSearchFacets.mockReturnValue({
    counts: { concepts, countries, wbRegions: new Map(), wbIncomeGroups },
    totals: null,
    loading,
    error: null,
  });
}

beforeEach(() => {
  mockUseSearchFacets.mockReset();
  // Default: no counts. Tests that need counts override via setCounts().
  mockUseSearchFacets.mockReturnValue({
    counts: null,
    totals: null,
    loading: false,
    error: null,
  });
});

const TWO_SCHEMES: ConceptScheme[] = [
  OUTCOME_SCHEME_FIXTURE,
  DOCUMENT_TYPE_SCHEME,
];

function noop() {}

type DrawerProps = ComponentProps<typeof FilterDrawer>;

const baseDrawerProps: DrawerProps = {
  open: true,
  schemes: TWO_SCHEMES,
  appliedConceptFilters: [],
  appliedCountryCodes: [],
  appliedWbIncomeGroupIds: [],
  appliedStartYear: undefined,
  appliedEndYear: undefined,
  params: defaultParams,
  onApply: noop,
  onCancel: noop,
};

function renderDrawer(overrides: Partial<DrawerProps> = {}) {
  const result = render(<FilterDrawer {...baseDrawerProps} {...overrides} />);
  return {
    ...result,
    rerender: (next: Partial<DrawerProps> = {}) =>
      result.rerender(<FilterDrawer {...baseDrawerProps} {...next} />),
  };
}

describe("FilterDrawer", () => {
  test("renders nothing when closed", () => {
    const { container } = renderDrawer({ open: false });
    expect(container.firstChild).toBeNull();
  });

  test("renders one FilterCard per scheme", () => {
    renderDrawer();
    expect(
      screen.getByRole("button", { name: /^Outcome/ }),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: /^Document type/ }),
    ).toBeDefined();
  });

  test("shows the dedicated Country card by default", () => {
    renderDrawer();
    expect(screen.getByText("Country")).toBeInTheDocument();
  });

  test("hides the dedicated Country card when showCountryDerivedFilters is false", () => {
    renderDrawer({ showCountryDerivedFilters: false });
    expect(screen.queryByText("Country")).toBeNull();
  });

  test("shows a subtitle nudge with the current query when params.q is set", () => {
    const { container } = renderDrawer({
      params: makeSearchParams({ q: "phonics" }),
    });
    // Bind on the class and the query value, not the surrounding wording —
    // the prose around the query is expected to iterate.
    const subtitle = container.querySelector(".drawer__subtitle");
    expect(subtitle).not.toBeNull();
    expect(subtitle?.textContent).toContain("phonics");
  });

  test("hides the subtitle nudge in browse mode (empty q or '*')", () => {
    const { rerender, container } = renderDrawer();
    expect(container.querySelector(".drawer__subtitle")).toBeNull();

    rerender({ params: makeSearchParams({ q: "*" }) });
    expect(container.querySelector(".drawer__subtitle")).toBeNull();
  });

  test("strips a trailing ' Scheme' from the scheme label", () => {
    const scheme: ConceptScheme = {
      uri: "https://vocab.esea.education/EducationLevelScheme",
      label: "Education Level Scheme",
      topConcepts: [{ uri: "x", label: "Primary" }],
    };
    renderDrawer({ schemes: [scheme] });
    expect(
      screen.getByRole("button", { name: /^Education Level/ }),
    ).toBeDefined();
    expect(
      screen.queryByRole("button", { name: /Scheme/ }),
    ).toBeNull();
  });

  test("opens with Show results disabled when nothing is selected", () => {
    renderDrawer();
    const apply = screen.getByRole("button", { name: "Show results" });
    expect((apply as HTMLButtonElement).disabled).toBe(true);
  });

  test("toggling a concept enables Show results", () => {
    renderDrawer();
    fireEvent.click(screen.getByLabelText("Journal Article"));
    const apply = screen.getByRole("button", { name: "Show results" });
    expect((apply as HTMLButtonElement).disabled).toBe(false);
  });

  test("Show results fires onApply with one OR-group per scheme", () => {
    const onApply = vi.fn();
    renderDrawer({ onApply });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    fireEvent.click(screen.getByLabelText("Returns to Education"));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));

    expect(onApply).toHaveBeenCalledTimes(1);
    const applied = onApply.mock.calls[0][0] as AppliedFilters;
    expect(applied.countryCodes).toEqual([]);
    // Concepts from different schemes → separate groups (AND'd across schemes),
    // in scheme order (Outcome first per TWO_SCHEMES).
    expect(applied.conceptFilters).toEqual([
      ["https://vocab.esea.education/OutcomeScheme/C00130"],
      [URI_JOURNAL],
    ]);
  });

  test("toggling parent concept emits only the parent URI (no cascade)", () => {
    // Toggling a parent adds only the parent URI — no cascade — so children
    // must be clicked individually.
    const onApply = vi.fn();
    renderDrawer({ schemes: [OUTCOME_SCHEME_FIXTURE], onApply });
    fireEvent.click(screen.getByLabelText("Access to Education"));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));

    const applied = onApply.mock.calls[0][0] as AppliedFilters;
    expect(applied.conceptFilters).toEqual([[URI_ACCESS]]);
  });

  test("Reset clears the draft without closing the drawer", () => {
    const onCancel = vi.fn();
    renderDrawer({ onCancel });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    expect(
      (screen.getByLabelText("Journal Article") as HTMLInputElement).checked,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    expect(
      (screen.getByLabelText("Journal Article") as HTMLInputElement).checked,
    ).toBe(false);
    // Update Results re-greys because the draft is back to equal-to-applied.
    expect(
      (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    // And Reset does not bubble out to Cancel.
    expect(onCancel).not.toHaveBeenCalled();
  });

  test("Cancel button lives in the drawer header and fires onCancel", () => {
    const onCancel = vi.fn();
    const { container } = renderDrawer({ onCancel });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(container.querySelector(".filter-drawer__header")?.contains(cancel))
      .toBe(true);
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test("opens its dialog with showModal()", () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    renderDrawer();
    expect(showModal.mock.contexts).toEqual([
      screen.getByRole("dialog", { name: "Refine the evidence" }),
    ]);
    showModal.mockRestore();
  });

  test("closing the dialog with Escape fires onCancel", () => {
    const onCancel = vi.fn();
    renderDrawer({ onCancel });
    // Escape reaches a modal dialog as a cancel event, which jsdom doesn't send.
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test("backdrop click does NOT fire onCancel", () => {
    const onCancel = vi.fn();
    const { container } = renderDrawer({ onCancel });
    const backdrop = container.querySelector(".filter-drawer__backdrop");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(onCancel).not.toHaveBeenCalled();
  });

  test("focus lands on the dialog panel when opened", () => {
    const { container } = renderDrawer();
    const panel = container.querySelector(".filter-drawer__panel");
    expect(panel).not.toBeNull();
    expect(document.activeElement).toBe(panel);
  });

  test("returns focus to the previously-focused element on close", () => {
    document.body.innerHTML = '<button id="trigger">open</button>';
    const trigger = document.getElementById("trigger") as HTMLButtonElement;
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    // As in a browser, an open modal dialog leaves the page behind it unfocusable.
    const focus = trigger.focus.bind(trigger);
    trigger.focus = () => {
      if (!document.querySelector("dialog[open]")) focus();
    };

    const { rerender } = renderDrawer();
    expect(document.activeElement).not.toBe(trigger);

    rerender({ open: false });
    expect(document.activeElement).toBe(trigger);

    // Tidy up so the next test starts with a fresh body.
    cleanup();
    document.body.innerHTML = "";
  });

  test("locks body scroll while open and restores prior value on close", () => {
    document.body.style.overflow = "auto";
    const { rerender } = renderDrawer();
    expect(document.body.style.overflow).toBe("hidden");

    rerender({ open: false });
    expect(document.body.style.overflow).toBe("auto");
  });

  test("hydrates the draft from appliedConceptFilters on open", () => {
    renderDrawer({
      schemes: [OUTCOME_SCHEME_FIXTURE],
      appliedConceptFilters: [[URI_LEARNING]],
    });
    expect(
      (screen.getByLabelText("Educational Outcomes and Learning") as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  test("toggling away from a hydrated selection enables Show results", () => {
    renderDrawer({
      schemes: [OUTCOME_SCHEME_FIXTURE],
      appliedConceptFilters: [[URI_LEARNING]],
    });
    fireEvent.click(screen.getByLabelText("Educational Outcomes and Learning"));
    expect(
      (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  test("renders facet counts on schemes that have no selection", () => {
    setCounts({ concepts: new Map([[URI_JOURNAL, 42]]) });
    const { container } = renderDrawer();
    expect(
      container.querySelector(".filter-options__count")?.textContent,
    ).toBe("42");
  });

  // Per-scheme count nodes — querying the DOM directly because the count
  // span's aria-label augments the input's accessible name in some
  // testing-library versions but not others, making getByLabelText brittle.
  function countNodesInSchemeContaining(
    container: Element,
    conceptLabel: string,
  ): NodeListOf<Element> {
    // Each FilterCard wraps one scheme. Find the card whose body contains
    // the named concept, then return its count nodes.
    const cards = container.querySelectorAll(".filter-card");
    for (const card of cards) {
      const labels = card.querySelectorAll(".filter-options__label");
      for (const label of labels) {
        if (label.textContent === conceptLabel) {
          return card.querySelectorAll(".filter-options__count");
        }
      }
    }
    return container.querySelectorAll(":not(*)");
  }

  test("renders sibling counts on a scheme that already has a selection", () => {
    // Toggle-semantic counts keep meaningful values for siblings of a
    // selected concept; the drawer no longer suppresses them.
    setCounts({
      concepts: new Map([
        [URI_LEARNING, 100],
        [URI_ACCESS, 50],
        [URI_JOURNAL, 7],
      ]),
    });
    const { container } = renderDrawer({
      appliedConceptFilters: [[URI_LEARNING]],
    });
    // Two badges in the Outcome card: Access (50) + Learning (100, selected).
    expect(
      countNodesInSchemeContaining(container, "Access to Education").length,
    ).toBe(2);
    const journalCounts = countNodesInSchemeContaining(
      container,
      "Journal Article",
    );
    expect(journalCounts.length).toBe(1);
    expect(journalCounts[0].textContent).toBe("7");
  });

  test("counts stay visible after toggling a concept in the same scheme", () => {
    setCounts({
      concepts: new Map([
        [URI_ACCESS, 50],
        [URI_LEARNING, 100],
        [URI_JOURNAL, 7],
      ]),
    });
    const { container } = renderDrawer();
    // Both schemes show their counts initially.
    expect(
      countNodesInSchemeContaining(container, "Access to Education").length,
    ).toBeGreaterThan(0);
    expect(
      countNodesInSchemeContaining(container, "Journal Article").length,
    ).toBe(1);

    // Count's aria-label augments the input's accessible name, so an exact
    // string match no longer hits — match a prefix.
    fireEvent.click(
      screen.getByLabelText(/^Educational Outcomes and Learning/),
    );

    // After selection, both schemes' counts remain visible.
    expect(
      countNodesInSchemeContaining(container, "Access to Education").length,
    ).toBe(2);
    expect(
      countNodesInSchemeContaining(container, "Journal Article").length,
    ).toBe(1);
  });

  describe("default expansion", () => {
    function cardButton(name: RegExp) {
      return screen.getByRole("button", { name });
    }

    test("collapses every card by default", () => {
      renderDrawer();
      expect(
        cardButton(/Publication year/).getAttribute("aria-expanded"),
      ).toBe("false");
      expect(cardButton(/Country/).getAttribute("aria-expanded")).toBe(
        "false",
      );
      expect(cardButton(/Document type/).getAttribute("aria-expanded")).toBe(
        "false",
      );
    });

    test("expands cards listed in expandOnMountFilters", () => {
      renderDrawer({ expandOnMountFilters: ["year", "country"] });
      expect(
        cardButton(/Publication year/).getAttribute("aria-expanded"),
      ).toBe("true");
      expect(cardButton(/Country/).getAttribute("aria-expanded")).toBe("true");
    });
  });

  describe("country filter integration", () => {
    test("renders the Country card after Publication year but before any scheme card", () => {
      const { container } = renderDrawer();
      const titles = Array.from(
        container.querySelectorAll(".filter-card__title"),
      ).map((n) => n.textContent);
      expect(titles[0]).toBe("Publication year");
      expect(titles[1]).toBe("Country");
    });

    test("selecting a country and applying emits the code on appliedCountryCodes", () => {
      const onApply = vi.fn();
      setCounts({ countries: new Map([["DE", 230]]) });
      renderDrawer({ schemes: [], onApply });
      fireEvent.click(screen.getByLabelText(/^Germany/));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      expect(onApply).toHaveBeenCalledTimes(1);
      expect(onApply.mock.calls[0][0]).toEqual({
        countryCodes: ["DE"],
        wbIncomeGroupIds: [],
        conceptFilters: [],
        startYear: undefined,
        endYear: undefined,
      });
    });

    test("hydrates country selection from appliedCountryCodes", () => {
      renderDrawer({ schemes: [], appliedCountryCodes: ["DE"] });
      expect(
        (screen.getByLabelText("Germany") as HTMLInputElement).checked,
      ).toBe(true);
      // No change vs applied → Show results stays disabled.
      expect(
        (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    test("Reset clears both scheme and country drafts", () => {
      setCounts({ countries: new Map([["DE", 230]]) });
      renderDrawer();
      fireEvent.click(screen.getByLabelText("Journal Article"));
      fireEvent.click(screen.getByLabelText(/^Germany/));

      fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

      expect(
        (screen.getByLabelText("Journal Article") as HTMLInputElement).checked,
      ).toBe(false);
      expect(
        (screen.getByLabelText(/^Germany/) as HTMLInputElement).checked,
      ).toBe(false);
    });

    test("applies concept and country facets together", () => {
      const onApply = vi.fn();
      setCounts({ countries: new Map([["FR", 12]]) });
      renderDrawer({ schemes: [DOCUMENT_TYPE_SCHEME], onApply });
      fireEvent.click(screen.getByLabelText("Journal Article"));
      fireEvent.click(screen.getByLabelText(/^France/));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      const applied = onApply.mock.calls[0][0] as AppliedFilters;
      expect(applied.countryCodes).toEqual(["FR"]);
      expect(applied.conceptFilters).toEqual([[URI_JOURNAL]]);
    });
  });

  describe("year range integration", () => {
    function startYearInput() {
      return screen.getByLabelText("Start year") as HTMLInputElement;
    }
    function endYearInput() {
      return screen.getByLabelText("End year") as HTMLInputElement;
    }

    test("hydrates the year inputs from appliedStartYear / appliedEndYear", () => {
      renderDrawer({
        schemes: [],
        appliedStartYear: 2010,
        appliedEndYear: 2020,
      });
      expect(startYearInput().value).toBe("2010");
      expect(endYearInput().value).toBe("2020");
      // Hydrated draft equals applied → Show results stays disabled.
      expect(
        (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    test("editing a year enables Show results", () => {
      renderDrawer({ schemes: [] });
      fireEvent.input(startYearInput(), { target: { value: "1990" } });
      expect(
        (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    test("applying a one-sided range emits undefined for the missing side", () => {
      const onApply = vi.fn();
      renderDrawer({ schemes: [], onApply });
      fireEvent.input(startYearInput(), { target: { value: "1990" } });
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      expect(onApply).toHaveBeenCalledTimes(1);
      expect(onApply.mock.calls[0][0]).toEqual({
        countryCodes: [],
        wbIncomeGroupIds: [],
        conceptFilters: [],
        startYear: 1990,
        endYear: undefined,
      });
    });

    test("start > end shows inline error and disables Show results", () => {
      renderDrawer({ schemes: [], expandOnMountFilters: ["year"] });
      fireEvent.input(startYearInput(), { target: { value: "2020" } });
      fireEvent.input(endYearInput(), { target: { value: "2010" } });

      expect(screen.getByRole("alert")).toHaveTextContent(
        /start year must not exceed end year/i,
      );
      expect(
        (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    test("non-numeric end year flags an error and blocks Show results", () => {
      renderDrawer({ schemes: [], expandOnMountFilters: ["year"] });
      fireEvent.input(endYearInput(), { target: { value: "abc" } });

      expect(screen.getByRole("alert")).toHaveTextContent(
        /end year must be a 4-digit number/i,
      );
      expect(
        (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    test("Reset clears year inputs alongside facet drafts", () => {
      renderDrawer({
        schemes: [],
        appliedStartYear: 2010,
        appliedEndYear: 2020,
      });
      expect(startYearInput().value).toBe("2010");
      fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
      expect(startYearInput().value).toBe("");
      expect(endYearInput().value).toBe("");
    });

    test("clearing a previously-applied range applies undefined years", () => {
      const onApply = vi.fn();
      renderDrawer({
        schemes: [],
        appliedStartYear: 2010,
        appliedEndYear: 2020,
        onApply,
      });
      fireEvent.input(startYearInput(), { target: { value: "" } });
      fireEvent.input(endYearInput(), { target: { value: "" } });
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));

      expect(onApply.mock.calls[0][0]).toEqual({
        countryCodes: [],
        wbIncomeGroupIds: [],
        conceptFilters: [],
        startYear: undefined,
        endYear: undefined,
      });
    });

    test("eager loading: editing a year re-keys the facet hook with the new range", () => {
      renderDrawer({ params: makeSearchParams({ q: "phonics" }) });
      const before = mockUseSearchFacets.mock.calls.at(-1)?.[0];
      expect(before?.startYear).toBeUndefined();

      fireEvent.input(startYearInput(), { target: { value: "2015" } });

      const after = mockUseSearchFacets.mock.calls.at(-1)?.[0];
      expect(after?.startYear).toBe(2015);
      expect(after?.q).toBe("phonics");
    });
  });

  test("re-hydrates when reopened after appliedConceptFilters change", () => {
    const initial: readonly (readonly string[])[] = [[URI_LEARNING]];
    const { rerender } = renderDrawer({
      schemes: [OUTCOME_SCHEME_FIXTURE],
      appliedConceptFilters: initial,
    });
    expect(
      (screen.getByLabelText("Educational Outcomes and Learning") as HTMLInputElement)
        .checked,
    ).toBe(true);

    // Close → URL changes externally → reopen.
    const next: readonly (readonly string[])[] = [[URI_ACCESS]];
    rerender({
      open: false,
      schemes: [OUTCOME_SCHEME_FIXTURE],
      appliedConceptFilters: next,
    });
    rerender({
      schemes: [OUTCOME_SCHEME_FIXTURE],
      appliedConceptFilters: next,
    });

    expect(
      (screen.getByLabelText("Access to Education") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Educational Outcomes and Learning") as HTMLInputElement)
        .checked,
    ).toBe(false);
  });

  test("eager loading: toggling a concept re-keys the facet hook with the new draft", () => {
    renderDrawer({ params: makeSearchParams({ q: "phonics" }) });
    const before = mockUseSearchFacets.mock.calls.at(-1)?.[0];
    expect(before?.countryCodes).toEqual([]);
    expect(before?.conceptFilters).toEqual([]);
    expect(before?.q).toBe("phonics");

    fireEvent.click(screen.getByLabelText("Journal Article"));

    const after = mockUseSearchFacets.mock.calls.at(-1)?.[0];
    expect(after?.countryCodes).toEqual([]);
    expect(after?.conceptFilters).toEqual([[URI_JOURNAL]]);
    expect(after?.q).toBe("phonics");
  });

  test("eager loading: toggling a country re-keys the facet hook with the new draft", () => {
    setCounts({ countries: new Map([["DE", 230]]) });
    renderDrawer({ params: makeSearchParams({ q: "phonics" }) });
    const before = mockUseSearchFacets.mock.calls.at(-1)?.[0];
    expect(before?.countryCodes).toEqual([]);

    fireEvent.click(screen.getByLabelText(/^Germany/));

    // Post-toggle: the most recent call carries the freshly-drafted country.
    const after = mockUseSearchFacets.mock.calls.at(-1)?.[0];
    expect(after?.countryCodes).toEqual(["DE"]);
    expect(after?.q).toBe("phonics");
  });
});

describe("World Bank income group filter integration", () => {
  const INCOME_COUNTS = new Map([["HIC", 109], ["LIC", 72]]);

  test("renders the card after Country, collapsed, only when showCountryDerivedFilters", () => {
    const { container } = renderDrawer();
    const titles = Array.from(
      container.querySelectorAll(".filter-card__title"),
    ).map((n) => n.textContent);
    expect(titles.slice(0, 3)).toEqual([
      "Publication year",
      "Country",
      "World Bank income group",
    ]);
    expect(
      screen.getByRole("button", { name: /World Bank income group/ })
        .getAttribute("aria-expanded"),
    ).toBe("false");

    cleanup();
    renderDrawer({ showCountryDerivedFilters: false });
    expect(
      screen.queryByRole("button", { name: /World Bank income group/ }),
    ).toBeNull();
  });

  test("requests the income group and country counts only when their cards show", () => {
    const lastFacets = () => mockUseSearchFacets.mock.calls.at(-1)![1];
    renderDrawer({ showCountryDerivedFilters: false });
    expect(lastFacets()).not.toContain("country_wb_income_groups");
    expect(lastFacets()).not.toContain("countries");

    cleanup();
    renderDrawer();
    expect(lastFacets()).toContain("country_wb_income_groups");
    expect(lastFacets()).toContain("countries");
  });

  test("lists all four groups in fixed order with counts, disabling the empty ones", () => {
    setCounts({ wbIncomeGroups: INCOME_COUNTS });
    renderDrawer({expandOnMountFilters: ["wbIncomeGroup"] });
    const rows = screen.getAllByRole("checkbox", { name: /income/ }) as HTMLInputElement[];
    expect(rows.map((r) => r.closest("label")?.textContent)).toEqual([
      "High income109",
      "Upper middle income",
      "Lower middle income",
      "Low income72",
    ]);
    expect(rows.map((r) => r.disabled)).toEqual([false, true, true, false]);
  });

  test("summarises the selected groups on the card header", () => {
    setCounts({ wbIncomeGroups: INCOME_COUNTS });
    renderDrawer({ expandOnMountFilters: ["wbIncomeGroup"] });
    fireEvent.click(screen.getByLabelText(/^Low income/));
    fireEvent.click(screen.getByLabelText(/^High income/));
    expect(
      screen.getByRole("button", { name: /^World Bank income group/ }),
    ).toHaveTextContent("2 selected");
  });

  test("selecting groups and applying emits their ids in display order", () => {
    const onApply = vi.fn();
    setCounts({ wbIncomeGroups: INCOME_COUNTS });
    renderDrawer({schemes: [], expandOnMountFilters: ["wbIncomeGroup"], onApply });
    fireEvent.click(screen.getByLabelText(/^Low income/));
    fireEvent.click(screen.getByLabelText(/^High income/));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0]).toEqual({
      countryCodes: [],
      wbIncomeGroupIds: ["HIC", "LIC"],
      conceptFilters: [],
      startYear: undefined,
      endYear: undefined,
    });
  });

  test("hydrates the selection from appliedWbIncomeGroupIds and stays clean", () => {
    renderDrawer({
      schemes: [],
      appliedWbIncomeGroupIds: ["LIC"],
      expandOnMountFilters: ["wbIncomeGroup"],
    });
    expect((screen.getByLabelText(/^Low income/) as HTMLInputElement).checked).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Show results" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  test("Reset all clears the income group draft along with the others", () => {
    setCounts({ countries: new Map([["DE", 230]]), wbIncomeGroups: INCOME_COUNTS });
    renderDrawer({expandOnMountFilters: ["wbIncomeGroup"] });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    fireEvent.click(screen.getByLabelText(/^Germany/));
    fireEvent.click(screen.getByLabelText(/^Low income/));

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    expect((screen.getByLabelText(/^Low income/) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText(/^Germany/) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText("Journal Article") as HTMLInputElement).checked).toBe(false);
  });

  test("applies concept, country and income group facets together", () => {
    const onApply = vi.fn();
    setCounts({ countries: new Map([["DE", 230]]), wbIncomeGroups: INCOME_COUNTS });
    renderDrawer({expandOnMountFilters: ["wbIncomeGroup"], onApply });
    fireEvent.click(screen.getByLabelText("Journal Article"));
    fireEvent.click(screen.getByLabelText(/^Germany/));
    fireEvent.click(screen.getByLabelText(/^High income/));
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));

    expect(onApply.mock.calls[0][0]).toMatchObject({
      conceptFilters: [[URI_JOURNAL]],
      countryCodes: ["DE"],
      wbIncomeGroupIds: ["HIC"],
    });
  });

  test("eager loading: toggling a group re-keys the facet hook with the new draft", () => {
    setCounts({ wbIncomeGroups: INCOME_COUNTS });
    renderDrawer({
      expandOnMountFilters: ["wbIncomeGroup"],
      params: makeSearchParams({ q: "phonics" }),
    });
    expect(mockUseSearchFacets.mock.calls.at(-1)?.[0]?.wbIncomeGroupIds).toEqual([]);

    fireEvent.click(screen.getByLabelText(/^Low income/));

    const after = mockUseSearchFacets.mock.calls.at(-1)?.[0];
    expect(after?.wbIncomeGroupIds).toEqual(["LIC"]);
    expect(after?.q).toBe("phonics");
  });
});

describe("collapsible concept filters", () => {
  test("flag on collapses deep children behind a toggle in the scheme card", () => {
    renderDrawer({
      schemes: [DEEP_OUTCOME_SCHEME_FIXTURE],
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
    renderDrawer({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE] });
    fireEvent.click(screen.getByRole("button", { name: /Outcome/ }));
    expect(screen.getByLabelText("School Fees")).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: "Child concepts of Education Finance",
      }),
    ).toBeNull();
  });
});

describe("FilterDrawer search", () => {
  function cardTitles(container: Element) {
    return Array.from(
      container.querySelectorAll(".filter-card:not([hidden]) .filter-card__title"),
      (title) => title.textContent,
    );
  }

  const documentTypeCard = () =>
    screen.getByRole("button", { name: /^Document type/ });

  function conceptLabels() {
    const card = screen
      .getByRole("button", { name: /^Outcome/ })
      .closest(".filter-card")!;
    return Array.from(
      card.querySelectorAll(".filter-options__label"),
      (label) => label.textContent,
    );
  }

  test("hides the cards that match neither by title nor by value", () => {
    const { container } = renderDrawer();
    searchFilters("journal");
    expect(cardTitles(container)).toEqual(["Document type"]);
  });

  test("opens a card when its values match, but not when only its title does", () => {
    renderDrawer();
    searchFilters("journal");
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "true");
    searchFilters("document");
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "false");
  });

  test("only a new search term resets the cards the user opened or closed", () => {
    renderDrawer();
    searchFilters("journal");
    fireEvent.click(documentTypeCard());
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "false");
    searchFilters("JOURNAL ");
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "false");
    searchFilters("journa");
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "true");
  });

  test("clearing the search restores every card, closed, and keeps focus in the box", () => {
    const { container } = renderDrawer();
    searchFilters("journal");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    const box = filterSearchBox();
    expect(box).toHaveValue("");
    expect(document.activeElement).toBe(box);
    expect(cardTitles(container)).toHaveLength(5);
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "false");
  });

  test("Escape clears the search first, then is left to close the drawer", () => {
    const { container } = renderDrawer();
    searchFilters("journal");
    const box = filterSearchBox();
    // A prevented Escape never becomes the dialog's close request.
    expect(fireEvent.keyDown(box, { key: "Escape" })).toBe(false);
    expect(box).toHaveValue("");
    expect(cardTitles(container)).toHaveLength(5);
    expect(fireEvent.keyDown(box, { key: "Escape" })).toBe(true);
  });

  test("finds countries by name, ignoring case and surrounding spaces", () => {
    setCounts({ countries: new Map([["KE", 12], ["FR", 3]]) });
    renderDrawer();
    searchFilters(" KENYA ");
    expect(screen.getByRole("button", { name: /^Country/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Kenya")).toBeInTheDocument();
    expect(screen.queryByText("France")).toBeNull();
  });

  test("an option un-ticked before a search can be re-ticked after it", () => {
    setCounts({ wbIncomeGroups: new Map([["HIC", 109]]) });
    renderDrawer({
      appliedWbIncomeGroupIds: ["LIC"],
      expandOnMountFilters: ["wbIncomeGroup"],
    });
    fireEvent.click(screen.getByLabelText(/^Low income/));
    searchFilters("journal");
    searchFilters("");
    expect(screen.getByLabelText(/^Low income/)).toBeEnabled();
  });

  test("keeps an invalid publication year open during and after a search, out of the count", () => {
    setCounts({ countries: new Map([["KE", 12]]) });
    const { container } = renderDrawer();
    fireEvent.input(screen.getByLabelText("Start year"), {
      target: { value: "20" },
    });
    const error = () => screen.getByText("Start year must be a 4-digit number.");
    searchFilters("kenya");
    expect(cardTitles(container)).toEqual(["Publication year", "Country"]);
    expect(error()).toBeVisible();
    expect(
      container.querySelector(".filter-list-search__status"),
    ).toHaveTextContent("1 value matches “kenya”");
    searchFilters("year");
    expect(error()).toBeVisible();
    searchFilters("");
    expect(error()).toBeVisible();
  });

  test("keeps the year card while its field has focus, and hides it once focus leaves", () => {
    setCounts({ countries: new Map([["KE", 12]]) });
    const { container } = renderDrawer();
    const start = screen.getByLabelText("Start year");
    fireEvent.input(start, { target: { value: "20" } });
    searchFilters("kenya");
    fireEvent.click(screen.getByLabelText(/^Kenya/));
    act(() => start.focus());
    fireEvent.input(start, { target: { value: "2020" } });
    expect(document.activeElement).toBe(start);
    expect(start).toBeVisible();
    expect(cardTitles(container)).toEqual(["Publication year", "Country"]);
    expect(screen.getByLabelText(/^Kenya/)).toBeChecked();
    expect(screen.getByRole("button", { name: "Show results" })).toBeEnabled();
    act(() => filterSearchBox().focus());
    expect(cardTitles(container)).toEqual(["Country"]);
  });

  test("forgets a card's focus once the search box takes it, though the focused row was removed", () => {
    setCounts({ countries: new Map([["KE", 12]]) });
    const { container } = renderDrawer({ appliedCountryCodes: ["DE"] });
    const germany = screen.getByLabelText(/^Germany/);
    act(() => germany.focus());
    fireEvent.click(germany);
    expect(screen.queryByLabelText(/^Germany/)).toBeNull();
    act(() => filterSearchBox().focus());
    searchFilters("zzz");
    expect(cardTitles(container)).toEqual([]);
  });

  test("narrows a concept card to the matches, their ancestors and their descendants", () => {
    renderDrawer({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE] });
    searchFilters("fees");
    expect(conceptLabels()).toEqual([
      "Access to Education",
      "Education Finance",
      "School Fees",
    ]);
    searchFilters("access");
    expect(conceptLabels()).toEqual([
      "Access to Education",
      "Education Finance",
      "School Fees",
      "Enrolment and Attendance",
    ]);
  });

  test("opens the path to each match in a collapsible concept card, leaving its children closed", () => {
    renderDrawer({
      schemes: [DEEP_OUTCOME_SCHEME_FIXTURE],
      collapsibleConceptFilters: true,
    });
    searchFilters("fees");
    expect(conceptLabels()).toEqual([
      "Access to Education",
      "Education Finance",
      "School Fees",
    ]);
    searchFilters("access");
    expect(conceptLabels()).toEqual([
      "Access to Education",
      "Education Finance",
      "Enrolment and Attendance",
    ]);
  });

  test("a new query, or clearing it, resets which concepts are open", () => {
    renderDrawer({
      schemes: [DEEP_OUTCOME_SCHEME_FIXTURE],
      collapsibleConceptFilters: true,
    });
    searchFilters("access");
    fireEvent.click(
      screen.getByRole("button", { name: "Child concepts of Education Finance" }),
    );
    expect(conceptLabels()).toContain("School Fees");
    searchFilters("acces");
    expect(conceptLabels()).not.toContain("School Fees");
    searchFilters("fees");
    searchFilters("");
    expect(conceptLabels()).toEqual([
      "Access to Education",
      "Education Finance",
      "Enrolment and Attendance",
      "Educational Outcomes and Learning",
      "Returns to Education",
    ]);
  });

  test("a concept card that loads during a search opens the path to its matches", () => {
    const { rerender } = renderDrawer({
      schemes: [],
      collapsibleConceptFilters: true,
    });
    searchFilters("fees");
    rerender({
      schemes: [DEEP_OUTCOME_SCHEME_FIXTURE],
      collapsibleConceptFilters: true,
    });
    expect(conceptLabels()).toEqual([
      "Access to Education",
      "Education Finance",
      "School Fees",
    ]);
  });

  test("a concept un-ticked before a search can be re-ticked after it", () => {
    setCounts({ concepts: new Map([[URI_ACCESS, 5]]) });
    renderDrawer({
      schemes: [DEEP_OUTCOME_SCHEME_FIXTURE],
      appliedConceptFilters: [[URI_LEARNING]],
    });
    fireEvent.click(screen.getByLabelText("Educational Outcomes and Learning"));
    searchFilters("fees");
    searchFilters("");
    expect(
      screen.getByLabelText("Educational Outcomes and Learning"),
    ).toBeEnabled();
  });

  test("marks the matched text in card titles and value rows", () => {
    setCounts({ countries: new Map([["KE", 12]]) });
    const { container } = renderDrawer();
    const marks = () =>
      Array.from(
        container.querySelectorAll(".filter-card:not([hidden]) mark"),
        (mark) => mark.textContent,
      );
    searchFilters("outcome");
    expect(marks()).toEqual(["Outcome", "Outcome"]);
    searchFilters("KEN");
    expect(marks()).toEqual(["Ken"]);
    searchFilters("low");
    expect(marks()).toEqual(["Low", "Low"]);
  });

  test("shows the alternate label a value was found by, marked, unless its name matches too", () => {
    const { container } = renderDrawer();
    searchFilters("wage");
    expect(
      screen.getByLabelText(/^Returns to Education Matches: wage gains/),
    ).toBeInTheDocument();
    expect(
      Array.from(container.querySelectorAll(".filter-card:not([hidden]) mark"), (m) => m.textContent),
    ).toEqual(["wage"]);
    searchFilters("financing");
    const row = screen
      .getByLabelText(/^Education Finance Matches: education financing/)
      .closest("label");
    // Its definition's tooltip, and the dotted underline inside it, cover the name alone.
    expect(row?.querySelector(".tooltip")).toHaveTextContent(/^Education Finance$/);
    searchFilters("financ");
    expect(screen.getByLabelText(/^Education Finance/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Education Finance Matches/)).toBeNull();
  });

  test("with nothing matching, shows all filters again on request, ticks kept", () => {
    const { container } = renderDrawer({ expandOnMountFilters: ["wbIncomeGroup"] });
    fireEvent.click(screen.getByLabelText(/^Low income/));
    searchFilters("zzz");
    expect(screen.getByText("No matching filters.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all 5 filters" }));
    expect(filterSearchBox()).toHaveValue("");
    expect(cardTitles(container)).toHaveLength(5);
    expect(screen.getByLabelText(/^Low income/)).toBeChecked();
  });

  test("waits for the country counts before reporting no match", () => {
    mockUseSearchFacets.mockReturnValue({
      counts: null,
      totals: null,
      loading: true,
      error: null,
    });
    const { container, rerender } = renderDrawer();
    searchFilters("kenya");
    expect(screen.getByText("Loading country options…")).toBeInTheDocument();
    expect(screen.queryByText("No matching filters.")).toBeNull();
    expect(
      container.querySelector(".filter-list-search__status"),
    ).toBeEmptyDOMElement();
    setCounts({ countries: new Map([["KE", 12]]) });
    rerender();
    expect(screen.getByLabelText(/^Kenya/)).toBeInTheDocument();
  });

  test("says country options depend on the counts, or can't be searched without them", () => {
    setCounts({ countries: new Map([["KE", 12]]) });
    const { rerender } = renderDrawer();
    searchFilters("ghana");
    expect(
      screen.getByText("Country options depend on your current search and filters."),
    ).toBeInTheDocument();
    mockUseSearchFacets.mockReturnValue({
      counts: null,
      totals: null,
      loading: false,
      error: new Error("facets failed"),
    });
    rerender();
    expect(
      screen.getByText(
        "Countries can't be searched while filter counts are unavailable.",
      ),
    ).toBeInTheDocument();
  });

  test("offers a single filter in the singular", () => {
    renderDrawer({ schemes: null, showCountryDerivedFilters: false });
    searchFilters("zzz");
    fireEvent.click(screen.getByRole("button", { name: "Show 1 filter" }));
    expect(filterSearchBox()).toHaveValue("");
  });

  test("shows the list's notices before the no-match state", () => {
    mockUseSearchFacets.mockReturnValue({
      counts: null,
      totals: null,
      loading: false,
      error: new Error("facets failed"),
    });
    renderDrawer({ schemes: null });
    searchFilters("zzz");
    const noMatch = screen.getByText("No matching filters.");
    for (const notice of [
      screen.getByText(/^Concept filters couldn't be loaded/),
      screen.getByText("Filter counts unavailable."),
    ]) {
      expect(notice.compareDocumentPosition(noMatch)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  test("without a country card, neither waits for counts nor mentions countries", () => {
    mockUseSearchFacets.mockReturnValue({
      counts: null,
      totals: null,
      loading: true,
      error: null,
    });
    renderDrawer({ showCountryDerivedFilters: false });
    searchFilters("zzz");
    expect(screen.getByText("No matching filters.")).toBeInTheDocument();
    expect(screen.queryByText(/^Country options/)).toBeNull();
  });

  test("a keyword search from the filter search applies the ticks with the typed text", () => {
    const onApply = vi.fn();
    renderDrawer({ onApply, expandOnMountFilters: ["wbIncomeGroup"] });
    fireEvent.click(screen.getByLabelText(/^Low income/));
    searchFilters(" zzz ");
    fireEvent.click(keywordSearchButton("zzz"));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ wbIncomeGroupIds: ["LIC"] }),
      "zzz",
    );
  });

  test("a keyword search for the keyword in use closes the drawer, or applies what is pending", () => {
    const onApply = vi.fn();
    const onCancel = vi.fn();
    const props = {
      params: makeSearchParams({ q: "zzz" }),
      onApply,
      onCancel,
      expandOnMountFilters: ["wbIncomeGroup" as const],
    };
    renderDrawer(props);
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    expect(onApply).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
    // Closing unmounts the drawer, so the next visit starts afresh.
    cleanup();
    renderDrawer(props);
    fireEvent.click(screen.getByLabelText(/^Low income/));
    searchFilters("zzz");
    fireEvent.click(keywordSearchButton("zzz"));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ wbIncomeGroupIds: ["LIC"] }),
      "zzz",
    );
  });

  test("the keyword search waits for a valid year", () => {
    renderDrawer();
    fireEvent.input(screen.getByLabelText("Start year"), {
      target: { value: "20" },
    });
    searchFilters("zzz");
    expect(keywordSearchButton("zzz")).toBeDisabled();
  });

  test("narrows the income group card to the matching groups", () => {
    renderDrawer();
    searchFilters("low");
    expect(screen.getByLabelText(/^Low income/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Lower middle income/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^High income/)).toBeNull();
  });

  test("treats a term that is only accents as no search", () => {
    const { container } = renderDrawer();
    searchFilters("^");
    expect(cardTitles(container)).toHaveLength(5);
    expect(documentTypeCard()).toHaveAttribute("aria-expanded", "false");
    expect(
      container.querySelector(".filter-list-search__status"),
    ).toBeEmptyDOMElement();
  });

  describe("analytics", () => {
    beforeEach(() => {
      window._paq = [];
    });
    afterEach(() => {
      window._paq = undefined;
    });

    test("records the first filter search of an opening, and each click on its keyword search", () => {
      renderDrawer();
      searchFilters("^");
      searchFilters("j");
      searchFilters("journal");
      searchFilters("");
      searchFilters("zzz");
      fireEvent.click(keywordSearchButton("zzz"));
      expect((window._paq ?? []).filter((e) => e[1] === "Filters")).toEqual([
        ["trackEvent", "Filters", "Filter Search Started", undefined, undefined],
        ["trackEvent", "Filters", "Filter Search Performed", "journal", undefined],
        ["trackEvent", "Filters", "Keyword Search From No Filter Search Matches", "zzz", undefined],
        ["trackEvent", "Filters", "Filter Search Performed", "zzz", undefined],
      ]);
    });

    test("records each value ticked during a filter search, named as Applied names it", () => {
      setCounts({
        concepts: new Map([[URI_SCHOOL_FEES, 3], [URI_EDUCATION_FINANCE, 5], [URI_JOURNAL, 4]]),
        countries: new Map([["DE", 230]]),
        wbIncomeGroups: new Map([["LIC", 72]]),
      });
      renderDrawer({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE, DOCUMENT_TYPE_SCHEME] });
      fireEvent.click(screen.getByLabelText(/^Journal Article/));
      searchFilters("fees");
      fireEvent.click(screen.getByLabelText(/^School Fees/));
      fireEvent.click(screen.getByLabelText(/^Education Finance/));
      fireEvent.click(screen.getByLabelText(/^Education Finance/));
      searchFilters("germ");
      fireEvent.click(screen.getByLabelText(/^Germany/));
      searchFilters("low");
      fireEvent.click(screen.getByLabelText(/^Low income/));
      expect(
        (window._paq ?? [])
          .filter((e) => e[2] === "Filter Search Results Clicked")
          .map((e) => [e[1], e[3]]),
      ).toEqual([
        ["Filters", "Access to Education > Education Finance > School Fees"],
        ["Filters", "Access to Education > Education Finance"],
        ["Filters", "Germany"],
        ["Filters", "Low income"],
      ]);
    });

    const performed = () =>
      (window._paq ?? []).filter((e) => e[2] === "Filter Search Performed").map((e) => e[3]);

    test("records each filter search when it ends, named with the last thing typed", () => {
      const { rerender } = renderDrawer();
      searchFilters("jour");
      searchFilters("journal");
      searchFilters("");
      searchFilters("^");
      searchFilters("");
      searchFilters(" outcome ");
      rerender({ open: false });
      expect(performed()).toEqual(["journal", "outcome"]);
    });

    test("names a search deleted letter by letter by what was typed, not what was left", () => {
      renderDrawer();
      for (const text of ["f", "fe", "fee", "fees", "fee", "fe", "f", ""]) searchFilters(text);
      for (const text of ["r", "re", "reg", "re", "rev", "re", "r", ""]) searchFilters(text);
      expect(performed()).toEqual(["fees", "rev"]);
    });

    test("records a keyword search that closes the drawer as one filter search", () => {
      function ClosesOnApply() {
        const [open, setOpen] = useState(true);
        return <FilterDrawer {...baseDrawerProps} open={open} onApply={() => setOpen(false)} />;
      }
      render(<ClosesOnApply />);
      searchFilters("zzz");
      fireEvent.click(keywordSearchButton("zzz"));
      expect(performed()).toEqual(["zzz"]);
    });

    const appliedPicks = () =>
      (window._paq ?? [])
        .filter((e) => e[2] === "Filter Search Results Applied")
        .map((e) => [e[1], e[3]]);

    test("records each value picked through a filter search when Show results applies it", () => {
      setCounts({
        concepts: new Map([[URI_SCHOOL_FEES, 3], [URI_JOURNAL, 4]]),
        countries: new Map([["DE", 230], ["FR", 12]]),
        wbIncomeGroups: new Map([["LIC", 72]]),
      });
      renderDrawer({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE, DOCUMENT_TYPE_SCHEME] });
      searchFilters("fees");
      fireEvent.click(screen.getByLabelText(/^School Fees/));
      searchFilters("germ");
      fireEvent.click(screen.getByLabelText(/^Germany/));
      searchFilters("fran");
      fireEvent.click(screen.getByLabelText(/^France/));
      fireEvent.click(screen.getByLabelText(/^France/));
      searchFilters("low");
      fireEvent.click(screen.getByLabelText(/^Low income/));
      searchFilters("");
      fireEvent.click(screen.getByLabelText(/^Journal Article/));
      expect(appliedPicks()).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));
      expect(appliedPicks()).toEqual([
        ["Filters", "Access to Education > Education Finance > School Fees"],
        ["Filters", "Germany"],
        ["Filters", "Low income"],
      ]);
    });

    test("forgets a pick that is unticked or reset before it is applied", () => {
      setCounts({
        concepts: new Map([[URI_SCHOOL_FEES, 3]]),
        countries: new Map([["DE", 230]]),
      });
      renderDrawer({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE] });
      searchFilters("fees");
      fireEvent.click(screen.getByLabelText(/^School Fees/));
      fireEvent.click(screen.getByLabelText(/^School Fees/));
      searchFilters("");
      fireEvent.click(screen.getByLabelText(/^School Fees/));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));
      searchFilters("germ");
      fireEvent.click(screen.getByLabelText(/^Germany/));
      searchFilters("");
      fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
      fireEvent.click(screen.getByLabelText(/^Germany/));
      fireEvent.click(screen.getByRole("button", { name: "Show results" }));
      expect(appliedPicks()).toEqual([]);
    });

    test("reports no picks when a keyword search changes nothing and the drawer cancels", () => {
      setCounts({ concepts: new Map([[URI_JOURNAL, 4]]) });
      const onCancel = vi.fn();
      renderDrawer({
        schemes: [DOCUMENT_TYPE_SCHEME],
        appliedConceptFilters: [[URI_JOURNAL]],
        params: makeSearchParams({ q: "phonics" }),
        onCancel,
      });
      searchFilters("journal");
      fireEvent.click(screen.getByLabelText(/^Journal Article/));
      fireEvent.click(screen.getByLabelText(/^Journal Article/));
      searchFilters("phonics");
      fireEvent.click(keywordSearchButton("phonics"));
      expect(onCancel).toHaveBeenCalledOnce();
      expect(appliedPicks()).toEqual([]);
    });

    test("records the picks a keyword search applies", () => {
      setCounts({ concepts: new Map([[URI_SCHOOL_FEES, 3]]) });
      renderDrawer({ schemes: [DEEP_OUTCOME_SCHEME_FIXTURE] });
      searchFilters("fees");
      fireEvent.click(screen.getByLabelText(/^School Fees/));
      searchFilters("zzz");
      fireEvent.click(keywordSearchButton("zzz"));
      expect(appliedPicks()).toEqual([
        ["Filters", "Access to Education > Education Finance > School Fees"],
      ]);
    });

    test("records a search started again after the drawer reopens", () => {
      const { rerender } = renderDrawer();
      searchFilters("journal");
      rerender({ open: false });
      rerender({ open: true });
      searchFilters("journal");
      expect(
        (window._paq ?? []).filter((e) => e[2] === "Filter Search Started"),
      ).toHaveLength(2);
    });
  });

  test("announces how many filters and values match, and nothing before a search", () => {
    const { container } = renderDrawer();
    const status = container.querySelector(".filter-list-search__status")!;
    expect(status).toBeEmptyDOMElement();
    searchFilters("outcome");
    expect(status).toHaveTextContent("1 filter and 1 value match “outcome”");
    searchFilters("ou");
    expect(status).toHaveTextContent("3 filters and 2 values match “ou”");
    searchFilters("journal");
    expect(status).toHaveTextContent("1 value matches “journal”");
    searchFilters("zzz");
    expect(status).toHaveTextContent("No filters or values match “zzz”");
  });
});
