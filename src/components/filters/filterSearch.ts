import type { Concept } from "@/services/vocabulary/vocabularyService";

export interface FilterMatch {
  /** The search term this match answers. */
  term: string;
  titleHit: boolean;
  /** Values matching by name or alternate label. */
  hits: number;
  /** Matches with their ancestors and descendants; null shows every value. */
  shown: ReadonlySet<string> | null;
  /** Matches and their ancestors, so the path to every match starts open. */
  expanded: ReadonlySet<string>;
}

// The items a search shows; all of them when `shown` is null or absent.
export function narrow<T>(
  items: readonly T[],
  shown: ReadonlySet<string> | null | undefined,
  id: (item: T) => string,
): readonly T[] {
  return shown ? items.filter((item) => shown.has(id(item))) : items;
}

// Diacritic-insensitive: typing "cote" matches "Côte d'Ivoire".
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Match one filter card against a search term, already folded and trimmed.
 * Value matches decide what the card shows; a title-only match shows every
 * value. Null: no match.
 */
export function matchFilter(
  title: string,
  values: readonly Concept[],
  term: string,
): FilterMatch | null {
  const contains = (text: string) => foldText(text).includes(term);
  const shown = new Set<string>();
  const expanded = new Set<string>();
  let hits = 0;

  const showSubtree = (value: Concept) => {
    shown.add(value.uri);
    value.narrower?.forEach(showSubtree);
  };
  const visit = (level: readonly Concept[], ancestors: readonly string[]) => {
    for (const value of level) {
      if (contains(value.label) || value.altLabels?.some(contains)) {
        hits++;
        for (const uri of ancestors) shown.add(uri);
        for (const uri of [...ancestors, value.uri]) expanded.add(uri);
        showSubtree(value);
      }
      if (value.narrower) visit(value.narrower, [...ancestors, value.uri]);
    }
  };
  visit(values, []);

  const titleHit = contains(title);
  if (hits > 0) return { term, titleHit, hits, shown, expanded };
  return titleHit ? { term, titleHit, hits, shown: null, expanded } : null;
}
