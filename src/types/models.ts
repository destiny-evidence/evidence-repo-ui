export interface CommunityFeatures {
  // Gates the "Generate AI summary" entry point and its drawer.
  aiSummaries: boolean;
  // Offer a Sign in / Create account choice on entry instead of forcing login.
  selfSignup: boolean;
  // Whether result cards show finding/estimate stat-badges.
  findingsAndEstimates: boolean;
  // Whether or not exports are available for this community.
  exportsEnabled: boolean;
  // Whether references can be searched and aggregated by country, gating every
  // country-derived feature; needs populated `countries` and `country_wb_*` facets.
  countrySearchable: boolean;
  // Gates the result-row selection UI (checkboxes + selection controls). Only
  // useful alongside export or AI summaries, which consume the selection.
  referenceSelection: boolean;
  // Codings are ancestor-closed (a coded child implies its parents are coded),
  // so a parent concept stands for its whole subtree. Enables nested
  // evidence-map axes and collapsible concept filters.
  ancestorClosedCodings: boolean;
}

// Cross-facet axis tokens sent in place of a concept-scheme URI, each described
// for the evidence map in evidenceMap.ts's LITERAL_AXES.
export type LiteralAxisToken = "countries" | "country_wb_income_groups";

// One axis a map counts along: a concept scheme or a literal facet.
export type MapAxis =
  | { kind: "scheme"; schemeUri: string }
  | { kind: "literal"; token: LiteralAxisToken };

// A community's evidence-map axis pair: `row` is the y-axis, `column` the x-axis.
export interface EvidenceMapAxes {
  row: MapAxis;
  column: MapAxis;
}

export interface EvidenceMapRenderLimits {
  readonly maxCells: number;
}

// A pinned filter card: the built-in "year"/"country"/"wbIncomeGroup" cards,
// or any concept scheme by URI. The `string & {}` arm keeps the named tokens
// auto-completable while still accepting arbitrary scheme URIs.
export type PinnedFilter = "year" | "country" | "wbIncomeGroup" | (string & {});

// The filters a visitor arriving with no search of their own lands on.
export interface SearchDefaults {
  // Newest publication year to include.
  endYear?: number;
}

// See buildCopy() in services/communities.ts for the shared fallbacks.
export interface CommunityCopy {
  searchPlaceholder: string;
  drawerTitle: string;
  // Plural noun for a count of evidence items: "investigations" / "references".
  countNoun: string;
  // Completes "{N} {countNoun} across {corpusDescriptor}", e.g. "education research".
  corpusDescriptor: string;
}

// Two entry points because the coder is read from different shapes: result rows
// carry the raw enhancement inline; the detail page and export resolve it via a
// linked-data enhancement's derived_from chain. See rawSourcePatterns().
export interface CodingInstitutionConfig {
  fromReference(reference: Reference): string | null;
  fromLinkedData(reference: Reference, lde: Enhancement): string | null;
}

export interface ExternalResource {
  title: string;
  description: string;
  href: string;
}

// Selects which client-side Excel workbook a community's export builds:
// the esea investigation hierarchy, or the reference-concepts sheet (one row
// per record, one column per concept scheme).
export type ExportVariant = "esea" | "reference-concepts";

export interface Community {
  slug: string;
  name: string;
  // Whether the slug-less pages (home, not-found) advertise this community. A
  // community stays unlisted while it's reachable by direct link but not ready
  // to be found.
  listed: boolean;
  defaultAnnotations: string[];
  vocabularyUrl: string;
  // Published vocabulary IDs whose linked data this community displays: the
  // one in vocabularyUrl plus any extras.
  vocabularyIds: readonly string[];
  contextUrl: string;
  filterExcludedSchemes: string[];
  // Concept schemes whose concepts are dropped from result-card pills.
  pillExcludedSchemes: string[];
  // Geographic concept schemes (country + regional/classification); shown first
  // (prioritized) on the detail page's Taxonomy codes card, and grouped together
  // (in this order) by the "geographicSchemes" filter slot. Empty for communities
  // with no geo schemes.
  geographicSchemes: string[];
  // Filter cards pinned to the top, in order; every remaining scheme follows
  // alphabetically. Absent ⇒ DEFAULT_PINNED_FILTERS (year, then country).
  pinnedFilters?: PinnedFilter[];
  // Filters a bare visit to /{slug} lands on; absent ⇒ the unfiltered corpus.
  searchDefaults?: SearchDefaults;
  features: CommunityFeatures;
  // Default evidence-map axes; absent ⇒ the map shows a "not configured" notice
  // (e.g. before a vocabulary is published).
  defaultEvidenceMapAxes?: EvidenceMapAxes;
  evidenceMapRenderLimits: EvidenceMapRenderLimits;
  copy: CommunityCopy;
  // Absent ⇒ no coder concept; the "Coded by" pill and export source are hidden.
  codingInstitution?: CodingInstitutionConfig;
  // Which Excel workbook the export builds when features.exportsEnabled is on.
  exportVariant?: ExportVariant;
  // Identifier columns the "reference-concepts" workbook writes for this
  // community, in order.
  exportIdentifiers?: readonly IdentifierColumn[];
  externalResources?: ExternalResource[];
  // Image URL shown in the header in place of the name and the "E" mark.
  logo?: string;
  // Browser-tab icon URL; absent ⇒ the default "E" mark.
  favicon?: string;
  // Release label shown under the header logo; absent ⇒ none shown.
  versionLabel?: string;
}

export type Visibility = "public" | "restricted" | "hidden";

export interface SearchResultTotal {
  count: number;
  /** The count is a floor, not exact: the search timed out or terminated early. */
  is_lower_bound: boolean;
}

export interface SearchResultPage {
  count: number;
  number: number;
  // Results the backend will page through, however many match. Optional until
  // every repository response carries it.
  max_result_window?: number;
}

export interface SearchResult {
  total: SearchResultTotal;
  page: SearchResultPage;
  references: Reference[];
}

// Matching reference ids for a search, in result order, capped at the backend's
// result window (`reference_ids.length < total.count` flags truncation).
export interface ReferenceIdSearchResult {
  total: SearchResultTotal;
  reference_ids: string[];
}

export interface ConceptFacetCount {
  concept: string;
  count: number;
}

export interface CountryFacetCount {
  country: string;
  count: number;
}

export interface CountryWbRegionFacetCount {
  country_wb_region: string;
  count: number;
}

export interface CountryWbIncomeGroupFacetCount {
  country_wb_income_group: string;
  count: number;
}

// `mapped` is only returned when map axes are requested.
export interface FacetTotals {
  search: SearchResultTotal;
  mapped?: SearchResultTotal;
}

export interface ReferenceFacetResult {
  totals?: FacetTotals;
  concepts?: ConceptFacetCount[];
  countries?: CountryFacetCount[];
  country_wb_regions?: CountryWbRegionFacetCount[];
  country_wb_income_groups?: CountryWbIncomeGroupFacetCount[];
}

export interface CrossFacetCell {
  axes: [string, string];
  count: number;
}

export interface CrossFacetTotals {
  // Every reference matching the query and filters.
  search: SearchResultTotal;
  // The subset carrying a value on both axes, so plotted on the map.
  mapped: SearchResultTotal;
}

// As the endpoint returns it. `total` is a deprecated alias for `totals.mapped`.
export interface ReferenceCrossFacetResponse {
  totals?: CrossFacetTotals;
  total: SearchResultTotal;
  cells: CrossFacetCell[];
}

// Forward-compatible shape of the above with `total` collapsed into `totals`.
export interface ReferenceCrossFacetResult {
  totals: CrossFacetTotals;
  cells: CrossFacetCell[];
}

// The identifier types the repository mints.
export type IdentifierType =
  | "doi"
  | "eric"
  | "pm_id"
  | "pro_quest"
  | "open_alex"
  | "other";

// Selects one identifier off a reference. `other`-typed identifiers are further
// distinguished by `other_identifier_name` (e.g. "EPPI ItemId").
export type IdentifierRef =
  | { type: "other"; otherName: string }
  | { type: Exclude<IdentifierType, "other"> };

// An identifier plus the export column header to write it under.
export type IdentifierColumn = IdentifierRef & { header: string };

export interface ExternalIdentifier {
  identifier: string | number;
  identifier_type: string | null;
  other_identifier_name?: string | null;
}

export type EnhancementType =
  | "bibliographic"
  | "abstract"
  | "annotation"
  | "location"
  | "reference_association"
  | "linked_data"
  | "raw"
  | "full_text";

export type AuthorPosition = "first" | "middle" | "last";

export interface Authorship {
  display_name: string;
  orcid: string | null;
  position: AuthorPosition;
}

export interface Pagination {
  volume: string | null;
  issue: string | null;
  first_page: string | null;
  last_page: string | null;
}

export type PublicationVenueType =
  | "journal"
  | "repository"
  | "conference"
  | "ebook_platform"
  | "book_series"
  | "other";

export interface PublicationVenue {
  display_name: string | null;
  venue_type: PublicationVenueType | null;
}

export interface BibliographicMetadataEnhancement {
  enhancement_type: "bibliographic";
  authorship: Authorship[] | null;
  cited_by_count: number | null;
  created_date: string | null;
  updated_date: string | null;
  publication_date: string | null;
  publication_year: number | null;
  publisher: string | null;
  title: string | null;
  pagination: Pagination | null;
  publication_venue: PublicationVenue | null;
}

export interface AbstractContentEnhancement {
  enhancement_type: "abstract";
  process: string;
  abstract: string;
}

export interface LinkedDataEnhancement {
  enhancement_type: "linked_data";
  vocabulary_uri: string;
  data: Record<string, unknown>;
}

export interface OtherEnhancement {
  enhancement_type: Exclude<
    EnhancementType,
    "bibliographic" | "abstract" | "linked_data"
  >;
  [key: string]: unknown;
}

export type EnhancementContent =
  | BibliographicMetadataEnhancement
  | AbstractContentEnhancement
  | LinkedDataEnhancement
  | OtherEnhancement;

export interface Enhancement {
  id: string | null;
  reference_id: string;
  source: string;
  visibility: Visibility;
  robot_version: string | null;
  derived_from: string[] | null;
  created_at: string | null;
  content: EnhancementContent;
}

export interface Reference {
  id: string;
  visibility: Visibility;
  identifiers: ExternalIdentifier[] | null;
  enhancements: Enhancement[] | null;
}

export type SearchExportStatus = "pending" | "running" | "completed" | "failed";

export interface SearchExportRead {
  id: string;
  status: SearchExportStatus;
  result_url?: string | null;
  n_references?: number | null;
  truncated: boolean;
  error?: string | null;
}

// Export of an explicit id list. Same shape as SearchExportRead, minus
// truncated (an id list can't be truncated).
export interface ReferenceExportRead {
  id: string;
  status: SearchExportStatus;
  result_url?: string | null;
  n_references?: number | null;
  error?: string | null;
}
