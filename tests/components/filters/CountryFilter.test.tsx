import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/preact";
import { CountryFilter } from "@/components/filters/CountryFilter";
import {
  countryStateFromCodes,
  emptyCountryState,
} from "@/components/filters/countryFilterState";

const GERMANY = { code: "DE", name: "Germany" };
const FRANCE = { code: "FR", name: "France" };

describe("CountryFilter", () => {
  test("countsLoading + no rows → \"Loading countries…\" hint", () => {
    render(
      <CountryFilter
        rows={[]}
        state={emptyCountryState()}
        counts={null}
        countsLoading={true}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/Loading countries/i)).toBeDefined();
  });

  test("countsLoading is shown during refetch even with prior counts", () => {
    // Under eager loading, counts may stay populated while a new fetch is
    // in flight. If the new query has no matches, the empty state should
    // read as "Loading…" until the refetch settles, not "No countries match".
    render(
      <CountryFilter
        rows={[]}
        state={emptyCountryState()}
        counts={new Map()}
        countsLoading={true}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/Loading countries/i)).toBeDefined();
  });

  test("counts loaded but no rows → \"No countries match\" message", () => {
    render(
      <CountryFilter
        rows={[]}
        state={emptyCountryState()}
        counts={new Map()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/No countries match the current filters/i)).toBeDefined();
  });

  test("renders count badge for countries present in the aggregation", () => {
    render(
      <CountryFilter
        rows={[FRANCE, GERMANY]}
        state={emptyCountryState()}
        counts={new Map([["DE", 230], ["FR", 76]])}
        onChange={vi.fn()}
      />,
    );
    const germanyRow = screen.getByLabelText(/^Germany/).closest("label")!;
    expect(germanyRow.textContent).toContain("230");
    const franceRow = screen.getByLabelText(/^France/).closest("label")!;
    expect(franceRow.textContent).toContain("76");
  });

  test("does not render a count badge for a 0-count selected country", () => {
    render(
      <CountryFilter
        rows={[FRANCE, GERMANY]}
        state={countryStateFromCodes(["FR"])}
        counts={new Map([["DE", 230], ["FR", 0]])}
        onChange={vi.fn()}
      />,
    );
    const franceRow = screen.getByLabelText<HTMLInputElement>(/^France/).closest(
      "label",
    )!;
    expect(franceRow.querySelector(".country-filter__count")).toBeNull();
  });

  test("applies the is-updating class to counts while loading", () => {
    const { container } = render(
      <CountryFilter
        rows={[GERMANY]}
        state={emptyCountryState()}
        counts={new Map([["DE", 100]])}
        countsLoading={true}
        onChange={vi.fn()}
      />,
    );
    expect(
      container.querySelector(".country-filter__count.is-updating"),
    ).not.toBeNull();
  });
});
