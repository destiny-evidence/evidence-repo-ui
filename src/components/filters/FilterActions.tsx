import "./FilterActions.css";

interface FilterActionsProps {
  onReset: () => void;
  onApply: () => void;
  applyDisabled: boolean;
}

/**
 * The "Reset all" / "Show results" footer shared by the search drawer and the
 * evidence-map config panel.
 */
export function FilterActions({ onReset, onApply, applyDisabled }: FilterActionsProps) {
  return (
    <footer class="filter-actions">
      <button
        type="button"
        class="filter-actions__btn filter-actions__btn--reset"
        onClick={onReset}
      >
        Reset all
      </button>
      <button
        type="button"
        class="filter-actions__btn filter-actions__btn--apply"
        // aria-disabled, not disabled: it stays in the Tab order, so keyboard and
        // screen-reader users still find it.
        aria-disabled={applyDisabled ? "true" : undefined}
        onClick={applyDisabled ? undefined : onApply}
      >
        Show results
      </button>
    </footer>
  );
}
