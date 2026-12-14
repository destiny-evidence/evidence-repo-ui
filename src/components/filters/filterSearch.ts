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

/**
 * Where the normalised `term` first occurs in `text`, as offsets into `text` that
 * take whole characters and the accents after them; null when it does not.
 */
export function matchRange(text: string, term: string): [number, number] | null {
  let normalised = "";
  // Where each normalised unit's character starts and ends in `text`.
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const char of text) {
    const piece = normaliseForSearch(char);
    normalised += piece;
    for (let i = 0; i < piece.length; i++) {
      starts.push(offset);
      ends.push(offset + char.length);
    }
    offset += char.length;
  }
  const at = normalised.indexOf(term);
  if (at < 0) return null;
  let end = ends[at + term.length - 1];
  while (end < text.length && /\p{M}/u.test(text[end])) end++;
  return [starts[at], end];
}

// Ignores case and accents, and reads ’ as ' and – as -, so typing
// "cote d'ivoire" matches "Côte d’Ivoire".
export function normaliseForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .toLowerCase();
}

function contains(text: string, term: string): boolean {
  return normaliseForSearch(text).includes(term);
}

/** The first alternate label containing `term`, when the name itself does not. */
export function altLabelMatch(value: Concept, term: string): string | undefined {
  if (contains(value.label, term)) return undefined;
  return value.altLabels?.find((alt) => contains(alt, term));
}

/**
 * Match one card against a normalised, trimmed term, or null. Value matches
 * decide what the card shows; a title-only match shows every value.
 */
export function matchFilter(
  title: string,
  values: readonly Concept[],
  term: string,
): FilterMatch | null {
  const shown = new Set<string>();
  const expanded = new Set<string>();
  let hits = 0;

  const showSubtree = (value: Concept) => {
    shown.add(value.uri);
    value.narrower?.forEach(showSubtree);
  };
  const visit = (level: readonly Concept[], ancestors: readonly string[]) => {
    for (const value of level) {
      if (contains(value.label, term) || value.altLabels?.some((alt) => contains(alt, term))) {
        hits++;
        for (const uri of ancestors) shown.add(uri);
        for (const uri of [...ancestors, value.uri]) expanded.add(uri);
        showSubtree(value);
      }
      if (value.narrower) visit(value.narrower, [...ancestors, value.uri]);
    }
  };
  visit(values, []);

  const titleHit = contains(title, term);
  if (hits > 0) return { term, titleHit, hits, shown, expanded };
  return titleHit ? { term, titleHit, hits, shown: null, expanded } : null;
}
