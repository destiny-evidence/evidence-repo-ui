import type { Concept } from "@/services/vocabulary/vocabularyService";

export interface FilterMatch {
  /** Matches with their ancestors and descendants; null shows every value. */
  shown: ReadonlySet<string> | null;
  /** Matches and their ancestors, so the path to every match starts open. */
  expanded: ReadonlySet<string>;
}

// Diacritic-insensitive: typing "cote" matches "Côte d'Ivoire".
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Match one filter card against the search query. Value matches decide what
 * the card shows; a title-only match shows every value. Null: no match.
 */
export function matchFilter(
  title: string,
  values: readonly Concept[],
  query: string,
): FilterMatch | null {
  const needle = foldText(query.trim());
  const contains = (text: string) => foldText(text).includes(needle);
  const shown = new Set<string>();
  const expanded = new Set<string>();

  const showSubtree = (value: Concept) => {
    shown.add(value.uri);
    value.narrower?.forEach(showSubtree);
  };
  const visit = (level: readonly Concept[], ancestors: readonly string[]) => {
    for (const value of level) {
      if (contains(value.label) || value.altLabels?.some(contains)) {
        for (const uri of ancestors) shown.add(uri);
        for (const uri of [...ancestors, value.uri]) expanded.add(uri);
        showSubtree(value);
      }
      if (value.narrower) visit(value.narrower, [...ancestors, value.uri]);
    }
  };
  visit(values, []);

  if (shown.size > 0) return { shown, expanded };
  return contains(title) ? { shown: null, expanded } : null;
}
