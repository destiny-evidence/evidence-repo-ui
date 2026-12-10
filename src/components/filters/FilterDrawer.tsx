import { Drawer } from "@/components/common/Drawer";
import { FilterCardList, type FilterCardOptions } from "./FilterCardList";
import { FilterActions } from "./FilterActions";
import { facetTypesFor } from "./filterOrder";
import {
  useFilterDraft,
  type AppliedFilters,
  type FilterDraftInputs,
} from "./useFilterDraft";
import { useSearchPicks } from "./useSearchPicks";
import { track } from "@/analytics/matomo";
import "./FilterDrawer.css";

export type { AppliedFilters };

interface FilterDrawerProps extends FilterDraftInputs, FilterCardOptions {
  open: boolean;
  title?: string;
  // `q`: the filter search's text, when its keyword search applies.
  onApply: (next: AppliedFilters, q?: string) => void;
  onCancel: () => void;
}

// Gates hook execution on `open` — users who never refine don't fetch facets.
export function FilterDrawer({ open, ...rest }: FilterDrawerProps) {
  if (!open) return null;
  return <FilterDrawerPanel {...rest} />;
}

type FilterDrawerPanelProps = Omit<FilterDrawerProps, "open">;

function FilterDrawerPanel({
  title = "Refine the evidence",
  schemes,
  appliedConceptFilters,
  appliedCountryCodes,
  appliedWbIncomeGroupIds,
  appliedStartYear,
  appliedEndYear,
  params,
  onApply,
  onCancel,
  ...cardOptions
}: FilterDrawerPanelProps) {
  const draft = useFilterDraft({
    schemes,
    appliedConceptFilters,
    appliedCountryCodes,
    appliedWbIncomeGroupIds,
    appliedStartYear,
    appliedEndYear,
    params,
    facets: facetTypesFor(cardOptions),
  });

  const searchPicks = useSearchPicks("Filters");

  function handleApply() {
    const applied = draft.buildApplied();
    if (!applied) return;
    searchPicks.reportApplied(applied);
    onApply(applied);
  }

  function handleSearchText(q: string, filters: AppliedFilters) {
    // Applying would change nothing but add a history entry.
    if (q === params.q && !draft.dirty) {
      onCancel();
      return;
    }
    searchPicks.reportApplied(filters);
    onApply(filters, q);
  }

  return (
    <Drawer
      open
      block="filter-drawer"
      title={title}
      // "*" is the browse-mode sentinel — don't echo it as a query.
      subtitle={
        params.q !== "" && params.q !== "*" ? (
          <p class="drawer__subtitle">
            Searching for “{params.q}”
          </p>
        ) : undefined
      }
      headerAction={
        <button
          type="button"
          class="filter-actions__btn filter-actions__btn--reset"
          onClick={onCancel}
        >
          Cancel
        </button>
      }
      footer={
        <FilterActions
          onReset={() => {
            track({ category: "Filters", action: "Reset All" });
            searchPicks.clear();
            draft.reset();
          }}
          onApply={handleApply}
          applyDisabled={!draft.canApply}
        />
      }
      onClose={onCancel}
    >
      <FilterCardList
        draft={draft}
        analyticsCategory="Filters"
        searchPicks={searchPicks}
        onSearchText={handleSearchText}
        {...cardOptions}
      />
    </Drawer>
  );
}
