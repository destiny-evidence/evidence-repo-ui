import type {
  Reference,
  Enhancement,
  EnhancementContent,
  AbstractContentEnhancement,
  BibliographicMetadataEnhancement,
  LinkedDataEnhancement,
  ExternalIdentifier,
  IdentifierRef,
  Pagination,
} from "@/types/models";
import {
  decodeHtmlEntities,
  stripAbstractLabelPrefix,
} from "@/services/textUtils";
import { publishedVocabularyId } from "@/services/vocabulary/vocabularyService";

export function isDict(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function ensureArray(v: unknown): unknown[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

export function first(v: unknown): unknown {
  return Array.isArray(v) ? v[0] : v;
}

// The value of an evrepo term on a linked-data node, under its bare name or,
// when absent, its `evrepo:` compact IRI.
export function readTerm(node: Record<string, unknown>, term: string): unknown {
  return node[term] ?? node[`evrepo:${term}`];
}

// The investigation node of a linked-data `data` dict: `hasInvestigation` when
// present (dict or array-wrapped, take first), else the dict itself
// (vocabularies that omit the wrapper).
export function getInvestigation(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const inv = first(readTerm(data, "hasInvestigation"));
  return isDict(inv) ? inv : data;
}

/**
 * Return the highest-priority of `candidates`, or null.
 *
 * Search-result references arrive with enhancements from the canonical
 * reference (`enhancement.reference_id === reference.id`) alongside any
 * deduplicated duplicates. Canonical data wins even when a duplicate
 * was created more recently. Within the chosen bucket the most recent
 * enhancement by `created_at` wins. We only fall back to the duplicate
 * bucket when no candidate belongs to the canonical reference.
 */
function latestPreferringCanonical<E extends Enhancement>(
  reference: Reference,
  candidates: readonly E[],
): E | null {
  const canonical: E[] = [];
  const duplicate: E[] = [];
  for (const e of candidates) {
    if (e.reference_id === reference.id) canonical.push(e);
    else duplicate.push(e);
  }
  const bucket = canonical.length ? canonical : duplicate;
  if (bucket.length === 0) return null;
  // created_at is an ISO-8601 timestamp; lexical sort matches chronological.
  return bucket.reduce((best, e) =>
    (e.created_at ?? "") > (best.created_at ?? "") ? e : best,
  );
}

/**
 * Return the highest-priority community agnostic enhancement 
 * of the given type on a reference, or null. 
 */
export function extractLatestCommunityAgnosticEnhancement<
  T extends Exclude<EnhancementContent, LinkedDataEnhancement>,
>(
  reference: Reference,
  enhancementType: T["enhancement_type"],
): (Enhancement & { content: T }) | null {
  type Narrowed = Enhancement & { content: T };
  const candidates = (reference.enhancements ?? []).filter(
    (e): e is Narrowed => e.content.enhancement_type === enhancementType,
  );
  return latestPreferringCanonical(reference, candidates);
}

export function extractBibliographic(
  reference: Reference,
): BibliographicMetadataEnhancement | null {
  return (
    extractLatestCommunityAgnosticEnhancement<BibliographicMetadataEnhancement>(
      reference,
      "bibliographic",
    )?.content ?? null
  );
}

function isFromVocabulary(
  content: LinkedDataEnhancement,
  vocabularyIds: readonly string[],
): boolean {
  try {
    return vocabularyIds.includes(publishedVocabularyId(content.vocabulary_uri));
  } catch {
    return false;
  }
}

// The highest-priority linked-data enhancement coded against one of
// `vocabularyIds`.
export function extractLinkedDataEnhancement(
  reference: Reference,
  vocabularyIds: readonly string[],
): (Enhancement & { content: LinkedDataEnhancement }) | null {
  type Narrowed = Enhancement & { content: LinkedDataEnhancement };
  const candidates = (reference.enhancements ?? []).filter(
    (e): e is Narrowed =>
      e.content.enhancement_type === "linked_data" &&
      isFromVocabulary(e.content, vocabularyIds),
  );
  return latestPreferringCanonical(reference, candidates);
}

export function extractLinkedData(
  reference: Reference,
  vocabularyIds: readonly string[],
): LinkedDataEnhancement | null {
  return extractLinkedDataEnhancement(reference, vocabularyIds)?.content ?? null;
}

// Entity decoding + label-prefix strip only. Mojibake from upstream parsers
// (e.g. UTF-8 double-encoded as Latin-1 leaking through the EEF EPPI parser,
// rendering "3–6" as "3â€" 6") renders as-is — the fix belongs upstream in
// the parser, not as silent client-side repair.
function normalizeAbstractContent(
  content: AbstractContentEnhancement,
): AbstractContentEnhancement {
  const abstract = stripAbstractLabelPrefix(
    decodeHtmlEntities(content.abstract),
  );
  return abstract === content.abstract ? content : { ...content, abstract };
}

// Canonical bucket wins first. Within that bucket, longest body wins; equal
// lengths use latest created_at. This avoids the W4411634320 truncated re-ingest.
// Source/process are deliberately ignored so EEF, OpenAlex, and future abstract
// robots all participate by enhancement_type.
export function extractAbstract(
  reference: Reference,
): AbstractContentEnhancement | null {
  type AbstractEnh = Enhancement & { content: AbstractContentEnhancement };
  const canonical: AbstractEnh[] = [];
  const duplicate: AbstractEnh[] = [];
  for (const e of reference.enhancements ?? []) {
    if (e.content.enhancement_type !== "abstract") continue;
    const narrowed = e as AbstractEnh;
    if (e.reference_id === reference.id) canonical.push(narrowed);
    else duplicate.push(narrowed);
  }
  const bucket = canonical.length ? canonical : duplicate;
  if (bucket.length === 0) return null;
  const winner = bucket.reduce((best, e) => {
    const lenDiff = e.content.abstract.length - best.content.abstract.length;
    if (lenDiff > 0) return e;
    if (lenDiff < 0) return best;
    return (e.created_at ?? "") > (best.created_at ?? "") ? e : best;
  });
  return normalizeAbstractContent(winner.content);
}

// Counts are read straight from raw JSON-LD so badges render on first paint
// without waiting on vocabulary resolution. Returns null when there is no
// linked-data enhancement, preserving the `—` fallback path.
export function extractFindingsAndEstimatesCount(
  ld: LinkedDataEnhancement | null,
): { findings: number; estimates: number } | null {
  if (!ld) return null;
  const investigation = getInvestigation(ld.data);
  const findings = ensureArray(investigation["hasFinding"]).filter(isDict);
  let estimates = 0;
  for (const f of findings) {
    estimates += ensureArray(f["hasEffectEstimate"]).filter(isDict).length;
  }
  return { findings: findings.length, estimates };
}

// Return the first identifier matching `ref`, or null. Stringify numbers.
export function extractIdentifier(
  identifiers: ExternalIdentifier[] | null,
  ref: IdentifierRef,
): string | null {
  if (!identifiers) return null;
  const match = identifiers.find(
    (i) =>
      i.identifier_type === ref.type &&
      (ref.type !== "other" || i.other_identifier_name === ref.otherName),
  );
  const value = match?.identifier;
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : null;
}

export function extractDoi(
  identifiers: ExternalIdentifier[] | null,
): string | null {
  if (!identifiers) return null;
  const doi = identifiers.find(
    (i) => i.identifier_type === "doi",
  );
  return typeof doi?.identifier === "string" ? doi.identifier : null;
}

export function extractOpenAlexId(
  identifiers: ExternalIdentifier[] | null,
): string | null {
  if (!identifiers) return null;
  const openAlex = identifiers.find(
    (i) => i.identifier_type === "open_alex",
  );
  return typeof openAlex?.identifier === "string" ? openAlex.identifier : null;
}

// Editorial citation format: `volume(issue), first_page–last_page`.
// Uses en dash (U+2013) for page ranges per typographic convention.
// Returns "" when nothing meaningful to render.
export function formatPagination(pagination: Pagination | null): string {
  if (!pagination) return "";
  const { volume, issue, first_page, last_page } = pagination;

  let volumeIssue = "";
  if (volume && issue) volumeIssue = `${volume}(${issue})`;
  else if (volume) volumeIssue = volume;
  else if (issue) volumeIssue = `(${issue})`;

  let pages = "";
  if (first_page && last_page && last_page !== first_page) {
    pages = `${first_page}–${last_page}`;
  } else if (first_page) {
    pages = first_page;
  } else if (last_page) {
    pages = last_page;
  }

  if (volumeIssue && pages) return `${volumeIssue}, ${pages}`;
  return volumeIssue || pages;
}
