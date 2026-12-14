import {
  isSelected,
  toggleCountry,
  type CountryFilterState,
  type CountryRow,
} from "./countryFilterState";
import { MatchedText } from "./MatchedText";
import "./CountryFilter.css";

interface CountryFilterProps {
  rows: readonly CountryRow[];
  state: CountryFilterState;
  counts?: ReadonlyMap<string, number> | null;
  countsLoading?: boolean;
  countNoun?: string;
  highlight?: string;
  onChange: (next: CountryFilterState) => void;
}

const countFormatter = new Intl.NumberFormat();

function formatCount(n: number): string {
  return countFormatter.format(n);
}

export function CountryFilter({
  rows,
  state,
  counts = null,
  countsLoading = false,
  countNoun = "results",
  highlight,
  onChange,
}: CountryFilterProps) {
  return (
    <div class="country-filter">
      <ul class="country-filter__list">
        {rows.map((country) => {
          const count = counts?.get(country.code);
          const selected = isSelected(state, country.code);
          const showCountBadge = count !== undefined && count > 0;
          const countClass = `country-filter__count${
            countsLoading ? " is-updating" : ""
          }`;
          return (
            <li key={country.code} class="country-filter__item">
              <label class="country-filter__row">
                <input
                  class="country-filter__checkbox"
                  type="checkbox"
                  checked={selected}
                  onChange={() => onChange(toggleCountry(state, country.code))}
                />
                <span class="country-filter__label">
                  <MatchedText text={country.name} term={highlight} />
                </span>
                {showCountBadge && (
                  <span
                    class={countClass}
                    aria-label={`${formatCount(count)} ${countNoun}`}
                  >
                    {formatCount(count)}
                  </span>
                )}
              </label>
            </li>
          );
        })}
        {rows.length === 0 && (
          <li class="country-filter__empty">
            {countsLoading
              ? "Loading countries…"
              : "No countries match the current filters."}
          </li>
        )}
      </ul>
    </div>
  );
}
