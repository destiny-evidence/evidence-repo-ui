import { useMemo } from "preact/hooks";
import type { CodingInstitutionConfig, Reference } from "@/types/models";
import type {
  CodedAnnotation,
  InvestigationData,
  ResolvedConcept,
} from "@/types/investigation";
import {
  extractAbstract,
  extractBibliographic,
  extractDoi,
  extractFindingsAndEstimatesCount,
  extractLinkedDataEnhancement,
  formatPagination,
} from "@/services/referenceUtils";
import { parseInvestigation } from "@/services/investigationParser";
import { conceptsToTags } from "@/services/conceptLabels";
import { navigateWithState, recordDetailPath } from "@/services/navigation";
import { backToSearchState } from "@/services/searchParams";
import { displayVocabularyUrl } from "@/services/vocabulary/vocabularyService";
import { useVocabulary } from "@/hooks/useVocabulary";
import { useContextPrefixes } from "@/hooks/useContextPrefixes";
import { NewTabLink } from "@/components/common/NewTabLink";
import { TagGroup } from "@/components/common/TagGroup";
import { track } from "@/analytics/matomo";
import "./ResultRow.css";
import { NewTabLinkIcon } from "../common/icons";

interface ResultRowProps {
  communitySlug: string;
  // Published vocabulary IDs for the community we wish the row to render.
  vocabularyIds: readonly string[];
  vocabularyUrl: string;
  reference: Reference;
  // 1-based rank in the results list, tracked when the row is opened. Omitted
  // when rendered outside a ranked list, so no position is reported.
  position?: number;
  codingInstitution?: CodingInstitutionConfig;
  // When false, hides the finding/estimate stat-badges.
  findingsAndEstimates?: boolean;
  // Concept schemes whose members are dropped from pills (e.g. geo).
  pillExcludedSchemes?: readonly string[];
  // When true, renders a selection checkbox in a left column.
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
}

const MAX_AUTHORS_SHOWN = 3;
export const PILL_CAP = 8;
// Stable default so the pill useMemo isn't busted by a fresh [] each render.
const NO_PILL_EXCLUSIONS: readonly string[] = [];

function formatAuthors(authors: { display_name: string }[]): string {
  if (authors.length === 0) return "";
  if (authors.length <= MAX_AUTHORS_SHOWN) {
    return authors.map((a) => a.display_name).join(", ");
  }
  const head = authors.slice(0, MAX_AUTHORS_SHOWN).map((a) => a.display_name).join(", ");
  return `${head}, +${authors.length - MAX_AUTHORS_SHOWN} more`;
}

// Investigation-level concepts (document type, study design) first, then
// per-finding context/intervention/outcome concepts and sample features.
// De-duped by URI; insertion order preserved so investigation pills lead.
function aggregatePillConcepts(
  inv: InvestigationData,
): CodedAnnotation<ResolvedConcept>[] {
  const seen = new Set<string>();
  const out: CodedAnnotation<ResolvedConcept>[] = [];
  const add = (a: CodedAnnotation<ResolvedConcept>) => {
    const uri = a.value.uri;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      out.push(a);
    }
  };
  const addAll = (xs?: CodedAnnotation<ResolvedConcept>[]) => xs?.forEach(add);

  addAll(inv.documentTypes);
  addAll(inv.studyDesigns);
  for (const f of inv.findings) {
    addAll(f.context?.educationLevels);
    addAll(f.context?.settings);
    addAll(f.intervention?.educationThemes);
    addAll(f.outcome?.outcomes);
    addAll(f.sampleFeatures);
  }
  return out;
}

export function ResultRow({
  communitySlug,
  vocabularyIds,
  vocabularyUrl,
  reference,
  position,
  codingInstitution: codingConfig,
  findingsAndEstimates = true,
  pillExcludedSchemes = NO_PILL_EXCLUSIONS,
  selectable = false,
  selected = false,
  onToggle,
}: ResultRowProps) {
  const bib = extractBibliographic(reference);
  const doi = extractDoi(reference.identifiers);
  const abstract = extractAbstract(reference)?.abstract ?? null;

  const linkedDataEnhancement = extractLinkedDataEnhancement(
    reference,
    vocabularyIds,
  );
  const linkedData = linkedDataEnhancement?.content ?? null;
  const counts = extractFindingsAndEstimatesCount(linkedData);
  const rawContext = linkedData?.data?.["@context"];
  const contextUrl = typeof rawContext === "string" ? rawContext : undefined;

  const { labels, definitions, inScheme } = useVocabulary(
    linkedData
      ? displayVocabularyUrl(linkedData.vocabulary_uri, vocabularyUrl)
      : undefined,
  );
  const { context } = useContextPrefixes(contextUrl);

  const pillTags = useMemo(() => {
    if (!linkedData?.data || !labels || !context) return null;
    const investigation = parseInvestigation(
      linkedData.data,
      context.prefixes,
      labels,
    );
    // Some communities carry flat investigation-level hasAppliedConcept; others
    // build pills from the documentType/findings walk. The two shapes are disjoint.
    const sourced =
      investigation.appliedConcepts.length > 0
        ? investigation.appliedConcepts.map((value) => ({ value }))
        : aggregatePillConcepts(investigation);
    const excluded = new Set(pillExcludedSchemes);
    const concepts =
      excluded.size === 0
        ? sourced
        : sourced.filter((a) => !excluded.has(inScheme?.get(a.value.uri) ?? ""));
    // Flat pills (no parent breadcrumb) — pass an empty `broader` map.
    // Definitions still drive the hover tooltip.
    return conceptsToTags(
      concepts,
      labels,
      new Map(),
      definitions ?? new Map(),
    );
  }, [linkedData, labels, definitions, inScheme, context, pillExcludedSchemes]);

  const title = bib?.title ?? reference.id;
  const authors = bib?.authorship ? formatAuthors(bib.authorship) : "";
  const venue = bib?.publication_venue?.display_name ?? "";
  const pagination = formatPagination(bib?.pagination ?? null);
  const year = bib?.publication_year !== null && bib?.publication_year !== undefined
    ? String(bib.publication_year)
    : "";
  // Credit the coder the linked data derives from; a newer raw from an
  // unrelated ingestor is not the coder. Latest-raw remains the fallback.
  const codingInstitution =
    (linkedDataEnhancement
      ? codingConfig?.fromLinkedData(reference, linkedDataEnhancement)
      : null) ??
    codingConfig?.fromReference(reference) ??
    null;

  const findingsLabel = counts ? String(counts.findings) : "—";
  const estimatesLabel = counts ? String(counts.estimates) : "—";

  // If a single extra pill would be hidden behind "+1 more", just show it —
  // the real estate is the same.
  const showAllPills = pillTags !== null && pillTags.length <= PILL_CAP + 1;
  const visibleTags = !pillTags
    ? []
    : showAllPills
      ? pillTags
      : pillTags.slice(0, PILL_CAP);
  const overflow = pillTags ? pillTags.length - visibleTags.length : 0;
  const href = recordDetailPath(communitySlug, reference.id);

  function handleOpen(event: MouseEvent) {
    track({ category: "Record", action: "Opened", value: position });
    navigateWithState(
      event,
      href,
      backToSearchState(
        `${window.location.pathname}${window.location.search}`,
        window.history.state,
      ),
    );
  }

  // Stretched-link pattern: the .row-link <a> wraps left-column content, and
  // its ::before extends a transparent overlay across the whole .result-row
  // (the positioned ancestor). Sibling DOI link uses z-index: 2 to stay
  // clickable above the overlay; .row-right and stat-badges deliberately
  // stay un-positioned so their clicks fall through to the row link.
  return (
    <article
      class={`result-row${selectable ? " result-row--selectable" : ""}${
        selectable && selected ? " is-selected" : ""
      }`}
    >
      {selectable && (
        // The label fills the left gutter so near-misses select rather than
        // open the record. Raised above the stretched-link overlay (see CSS);
        // stop the click from bubbling to the row so it never navigates.
        <label class="row-check" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            class="ui-checkbox"
            checked={selected}
            aria-label={selected ? `Deselect ${title}` : `Select ${title}`}
            onChange={() => onToggle?.()}
          />
        </label>
      )}
      <a
        class="row-link"
        href={href}
        aria-label={title}
        onClick={handleOpen}
      >
        <div class="row-title">
          {title}
          {year && <span class="year"> ({year})</span>}
        </div>
        {authors && <div class="row-authors">{authors}</div>}
        {(venue || pagination) && (
          <div class="row-venue">
            {venue}
            {venue && pagination ? ", " : ""}
            {pagination}
          </div>
        )}
        {abstract && <div class="row-abstract lg-line-clamp">{abstract}</div>}
      </a>
      <div class="row-right">
        {doi && (
          <NewTabLink
            class="doi-link"
            href={`https://doi.org/${doi}`}
            aria-label={`DOI: ${doi}`}
            event={{ category: "Record", action: "DOI Clicked" }}
            icon=<NewTabLinkIcon size={9}/>
          >
            DOI
          </NewTabLink>
        )}
        {findingsAndEstimates && (
          <>
            <span class="stat-badge">
              <span class="stat-num">{findingsLabel}</span> findings
            </span>
            <span class="stat-badge">
              <span class="stat-num">{estimatesLabel}</span> estimates
            </span>
          </>
        )}
        {codingInstitution && (
          <span class="row-coder" data-testid="coder-text">
            {codingInstitution}
          </span>
        )}
      </div>
      {pillTags && pillTags.length > 0 && (
        <div class="row-pills">
          <TagGroup tags={visibleTags} />
          {overflow > 0 && (
            <span class="tag-group__tag tag-group__tag--more">
              +{overflow} more
            </span>
          )}
        </div>
      )}
    </article>
  );
}
