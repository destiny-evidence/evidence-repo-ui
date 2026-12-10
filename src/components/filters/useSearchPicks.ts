import { useRef } from "preact/hooks";
import { track } from "@/analytics/matomo";
import type { FilterListCategory } from "@/analytics/events";
import type { AppliedFilters } from "./useFilterDraft";

export interface SearchPicks {
  record: (id: string, name: string) => void;
  forget: (id: string) => void;
  clear: () => void;
  reportApplied: (filters: AppliedFilters) => void;
}

/** Values ticked during a filter search, reported again when they are applied. */
export function useSearchPicks(category: FilterListCategory): SearchPicks {
  const picks = useRef(new Map<string, string>());
  return {
    record: (id, name) => {
      picks.current.set(id, name);
    },
    forget: (id) => {
      picks.current.delete(id);
    },
    clear: () => {
      picks.current.clear();
    },
    reportApplied: (filters) => {
      const applied = new Set([
        ...filters.conceptFilters.flat(),
        ...filters.countryCodes,
        ...filters.wbIncomeGroupIds,
      ]);
      for (const [id, name] of picks.current) {
        if (applied.has(id)) track({ category, action: "Filter Search Results Applied", name });
      }
    },
  };
}
