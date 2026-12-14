import type {
  CommunityFeatures,
  CrossFacetCell,
  EvidenceMapAxes,
  MapAxis,
  LiteralAxisToken,
  EvidenceMapRenderLimits,
} from "@/types/models";
import { toQueryString, type SearchParams } from "@/services/searchParams";
import {
  compareLabels,
  schemeDisplayLabel,
  type Concept,
  type ConceptScheme,
} from "@/services/vocabulary/vocabularyService";
import { heatMapPath } from "@/services/geoHeatMap";
import { isRouteUrl } from "@/services/navigation";
import { countryName } from "@/utils/country";
import { WB_INCOME_GROUPS, wbIncomeGroupName } from "@/utils/wbIncomeGroup";
import {
  AXIS_COUNTRIES,
  AXIS_INCOME_GROUPS,
  axisToken,
} from "@/services/crossFacets";

interface LiteralAxis {
  title: string;
  // Every value in display order, so zero-hit values still render. Empty ⇒ the
  // values come from the cells alone.
  categories: AxisCategory[];
  labelFor: (value: string) => string;
  // The search filter a value of this axis applies when deep-linked.
  filterKey: "countryCodes" | "wbIncomeGroupIds";
}

const LITERAL_AXES: Record<LiteralAxisToken, LiteralAxis> = {
  [AXIS_COUNTRIES]: {
    title: "Countries",
    categories: [],
    labelFor: countryName,
    filterKey: "countryCodes",
  },
  [AXIS_INCOME_GROUPS]: {
    title: "World Bank income groups",
    categories: WB_INCOME_GROUPS.map((g) => ({ key: g.id, label: g.name })),
    labelFor: wbIncomeGroupName,
    filterKey: "wbIncomeGroupIds",
  },
};

function isLiteralToken(token: string): token is LiteralAxisToken {
  return Object.hasOwn(LITERAL_AXES, token);
}

export function literalAxisTitle(token: LiteralAxisToken): string {
  return LITERAL_AXES[token].title;
}

// Literal axes are offered only where their facet is populated; against an
// empty facet the cross-facet query for that axis fails.
export function offeredLiteralAxes(
  features: Pick<CommunityFeatures, "countrySearchable">,
): LiteralAxisToken[] {
  return features.countrySearchable ? [AXIS_COUNTRIES, AXIS_INCOME_GROUPS] : [];
}

export function parseAxis(token: string): MapAxis {
  return isLiteralToken(token)
    ? { kind: "literal", token }
    : { kind: "scheme", schemeUri: token };
}

export interface AxisCategory {
  key: string;
  label: string;
  // The concept's SKOS definition, when the vocabulary carries one. Surfaced in
  // the row/column header tooltip so a reader can see the scope of that axis
  // value. Absent for literal axes and for cell-only keys the axis doesn't enumerate.
  definition?: string;
}

export interface AxisConcept {
  category: AxisCategory;
  depth: number;
  narrower: AxisConcept[];
}

export interface EvidenceMapModel {
  rows: AxisCategory[];
  columns: AxisCategory[];
  // undefined ⇒ empty intersection; the backend omits zero-count cells.
  getCount(rowKey: string, columnKey: string): number | undefined;
  maxCount: number;
}

export function exceedsEvidenceMapRenderLimits(
  rowCount: number,
  columnCount: number,
  limits: EvidenceMapRenderLimits,
): boolean {
  return rowCount * columnCount > limits.maxCells;
}

type AxisInput = Pick<ResolvedAxis, "categories" | "labelFor">;

/**
 * Rows and columns are the union of each axis's categories (so zero-hit values
 * still render) with any keys seen only in the cells (so data is never dropped).
 * Counts and the maximum come from the cells.
 */
export function buildEvidenceMapModel(
  cells: readonly CrossFacetCell[],
  rowAxis: AxisInput,
  columnAxis: AxisInput,
): EvidenceMapModel {
  const rowKeys = new Set<string>();
  const columnKeys = new Set<string>();
  const counts = new Map<string, Map<string, number>>();
  let maxCount = 0;

  for (const cell of cells) {
    const [rowKey, columnKey] = cell.axes;
    rowKeys.add(rowKey);
    columnKeys.add(columnKey);
    let row = counts.get(rowKey);
    if (!row) counts.set(rowKey, (row = new Map()));
    // Summed defensively; the endpoint emits one cell per pair.
    const next = (row.get(columnKey) ?? 0) + cell.count;
    row.set(columnKey, next);
    if (next > maxCount) maxCount = next;
  }

  return {
    rows: mergeCategories(rowAxis, rowKeys),
    columns: mergeCategories(columnAxis, columnKeys),
    getCount: (rowKey, columnKey) => counts.get(rowKey)?.get(columnKey),
    maxCount,
  };
}

// Last path/fragment/CURIE segment — a label fallback for a scheme the
// vocabulary doesn't carry.
export function localName(uri: string): string {
  return uri.split(/[/#:]/).filter(Boolean).pop() ?? uri;
}

export interface ResolvedAxis {
  title: string;
  // Every value the axis can take (a scheme's concepts or a literal axis's fixed
  // list), so the grid renders zero-hit rows/columns. Empty ⇒ derived from the cells.
  categories: AxisCategory[];
  // Present for a resolved scheme; absent for literal axes and unknown schemes.
  tree?: AxisConcept[];
  labelFor: (value: string) => string;
}

/**
 * Resolve an axis to its title, categories, and per-value label function.
 */
export function resolveMapAxis(
  axis: MapAxis,
  schemes: readonly ConceptScheme[] | null,
  labels: ReadonlyMap<string, string> | null,
): ResolvedAxis {
  if (axis.kind === "literal") {
    const { title, categories, labelFor } = LITERAL_AXES[axis.token];
    return { title, categories, labelFor };
  }
  // Scheme URIs are full URIs after parsing, so this matches directly.
  const scheme = schemes?.find((s) => s.uri === axis.schemeUri);
  const tree = scheme ? buildConceptTree(scheme) : undefined;
  return {
    title: scheme
      ? schemeDisplayLabel(scheme.label)
      : localName(axis.schemeUri),
    categories: tree ? flattenTree(tree) : [],
    tree,
    labelFor: (value) => labels?.get(value) ?? value,
  };
}

// Build one ordered tree, skipping concepts already reached through another path.
export function buildConceptTree(scheme: ConceptScheme): AxisConcept[] {
  const seen = new Set<string>();
  const walk = (
    concepts: readonly Concept[],
    depth: number,
  ): AxisConcept[] => {
    const nodes: AxisConcept[] = [];
    for (const concept of concepts) {
      if (seen.has(concept.uri)) continue;
      seen.add(concept.uri);
      nodes.push({
        category: {
          key: concept.uri,
          label: concept.label,
          definition: concept.definition,
        },
        depth,
        narrower: walk(concept.narrower ?? [], depth + 1),
      });
    }
    return nodes;
  };
  return walk(scheme.topConcepts, 0);
}

export interface VisibleAxisCategory extends AxisCategory {
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

export interface AxisBandCell extends VisibleAxisCategory {
  // Visible leaves covered along the grid axis.
  span: number;
  // Header tiers covered across the grid axis.
  tierSpan: number;
  // Set only while expanded.
  firstChildKey?: string;
  parentKey?: string;
  parentLabel?: string;
}

export interface AxisBands {
  maxDepth: number;
  // Column-oriented cells grouped from shallowest to deepest tier.
  tiers: AxisBandCell[][];
  // Terminal categories used for grid cells and count lookup.
  leaves: AxisCategory[];
  // Row-oriented cells grouped by their matching terminal category.
  rail: AxisBandCell[][];
}

export function defaultExpandedKeys(
  tree: readonly AxisConcept[],
): Set<string> {
  return new Set(
    tree
      .filter((node) => node.narrower.length > 0)
      .map((node) => node.category.key),
  );
}

export function visibleTreeCategories(
  tree: readonly AxisConcept[],
  expandedKeys: ReadonlySet<string>,
): VisibleAxisCategory[] {
  const categories: VisibleAxisCategory[] = [];
  const walk = (nodes: readonly AxisConcept[]) => {
    for (const node of nodes) {
      const hasChildren = node.narrower.length > 0;
      const expanded = hasChildren && expandedKeys.has(node.category.key);
      categories.push({
        ...node.category,
        depth: node.depth,
        hasChildren,
        expanded,
      });
      if (expanded) walk(node.narrower);
    }
  };
  walk(tree);
  return categories;
}

// Derive column tiers and the row rail together so sibling offsets stay aligned.
export function buildAxisBands(
  tree: readonly AxisConcept[],
  expandedKeys: ReadonlySet<string>,
): AxisBands {
  if (tree.length === 0) {
    return { maxDepth: 0, tiers: [], leaves: [], rail: [] };
  }

  const visible = visibleTreeCategories(tree, expandedKeys);
  const maxDepth = visible.reduce(
    (deepest, category) => Math.max(deepest, category.depth),
    0,
  );
  const tiers: AxisBandCell[][] = Array.from(
    { length: maxDepth + 1 },
    () => [],
  );
  const leaves: AxisCategory[] = [];
  const rail: AxisBandCell[][] = [];

  const walk = (nodes: readonly AxisConcept[], parent?: AxisCategory) => {
    for (const node of nodes) {
      const hasChildren = node.narrower.length > 0;
      const expanded = hasChildren && expandedKeys.has(node.category.key);
      const cell: AxisBandCell = {
        ...node.category,
        depth: node.depth,
        hasChildren,
        expanded,
        span: 1,
        tierSpan: expanded ? 1 : maxDepth - node.depth + 1,
        firstChildKey: expanded ? node.narrower[0].category.key : undefined,
        parentKey: parent?.key,
        parentLabel: parent?.label,
      };
      tiers[node.depth].push(cell);

      if (expanded) {
        const firstLeaf = rail.length;
        walk(node.narrower, node.category);
        cell.span = rail.length - firstLeaf;
        rail[firstLeaf].unshift(cell);
      } else {
        leaves.push(node.category);
        rail.push([cell]);
      }
    }
  };
  walk(tree);
  return { maxDepth, tiers, leaves, rail };
}

// Hidden descendants must not return through the model's cell-only fallback.
export function restrictCellsToLeaves(
  cells: readonly CrossFacetCell[],
  rowLeafKeys: ReadonlySet<string> | null,
  columnLeafKeys: ReadonlySet<string> | null,
): readonly CrossFacetCell[] {
  if (!rowLeafKeys && !columnLeafKeys) return cells;
  return cells.filter(({ axes: [rowKey, columnKey] }) => {
    if (rowLeafKeys && !rowLeafKeys.has(rowKey)) return false;
    if (columnLeafKeys && !columnLeafKeys.has(columnKey)) return false;
    return true;
  });
}

// Flatten the tree in depth-first order so parents remain beside descendants.
function flattenTree(tree: readonly AxisConcept[]): AxisCategory[] {
  const out: AxisCategory[] = [];
  const walk = (nodes: readonly AxisConcept[]) => {
    for (const node of nodes) {
      out.push(node.category);
      walk(node.narrower);
    }
  };
  walk(tree);
  return out;
}

// Axis categories keep their given order — a scheme's hierarchy or a literal
// axis's fixed list. Cell-only keys the axis doesn't enumerate trail them,
// alphabetized; an axis with no categories (countries) is thus fully alphabetical.
function mergeCategories(
  axis: AxisInput,
  cellKeys: Set<string>,
): AxisCategory[] {
  const known = new Set(axis.categories.map((c) => c.key));
  const extras: AxisCategory[] = [];
  for (const key of cellKeys) {
    if (!known.has(key)) extras.push({ key, label: axis.labelFor(key) });
  }
  extras.sort((a, b) => compareLabels({ label: a.label, uri: a.key }, { label: b.label, uri: b.key }));
  return [...axis.categories, ...extras];
}

export type CellSize = "small" | "medium" | "large" | "xlarge";

export interface CellSizeStep {
  // Column width floor and ceiling.
  minColumnWidth: number;
  maxColumnWidth: number;
  // Row height
  cellHeight: number;
  // Width of one nested row-header tier.
  railWidth: number;
  // Gutter between the largest bubble and the cell's edges.
  cellPadding: number;
  // In-bubble count typography, one size per step.
  labelFontSize: number;
  labelPadding: number;
}

export interface CellSizeDimensions extends CellSizeStep {
  minRadius: number;
  maxRadius: number;
}

/**
 * A tabular numeral's advance in the body font, as a fraction of its font size.
 * Only an approximation, so the radius floor it feeds carries a little slack.
 */
export const DIGIT_RATIO = 0.6;

/**
 * The bubble range a step's geometry leaves: the largest bubble fills the row
 * bar the cell's own gutter, and the smallest is the floor a two-character
 * count needs. Three characters means a count of at least 100, which the log
 * ramp already lifts well clear of the floor; sizing the floor for it instead
 * cost most of the range.
 */
export function withRadii(step: CellSizeStep): CellSizeDimensions {
  return {
    ...step,
    minRadius: Math.ceil(step.labelFontSize * DIGIT_RATIO + step.labelPadding),
    maxRadius: (step.cellHeight - 2 * step.cellPadding) / 2,
  };
}

/** The smallest step. Every larger one is this, scaled. */
const SMALLEST_STEP: CellSizeStep = {
  minColumnWidth: 96,
  maxColumnWidth: 132,
  cellHeight: 48,
  railWidth: 128,
  cellPadding: 3,
  labelFontSize: 10,
  labelPadding: 3,
};

/**
 * One step up. Every dimension takes the same stride, so the steps stay
 * proportional to each other and only the smallest is authored.
 */
const CELL_SIZE_RATIO = 1.15;

// Rounded to whole pixels: a nested row header's sticky offset is a multiple of
// the rail width, so a fractional one accumulates down the depth.
function scaleStep(base: CellSizeStep, factor: number): CellSizeStep {
  const scaled = { ...base };
  for (const key of Object.keys(scaled) as (keyof CellSizeStep)[]) {
    scaled[key] = Math.round(base[key] * factor);
  }
  return scaled;
}

/** Grid geometry `steps` strides above the smallest. */
function cellSize(steps: number): CellSizeDimensions {
  return withRadii(scaleStep(SMALLEST_STEP, CELL_SIZE_RATIO ** steps));
}

/**
 * Grid geometry per cell-size step.
 */
export const CELL_SIZES: Record<CellSize, CellSizeDimensions> = {
  small: cellSize(0),
  medium: cellSize(1),
  large: cellSize(2),
  xlarge: cellSize(3),
};

export const DEFAULT_CELL_SIZE: CellSize = "medium";

/**
 * Radius (px) for a bubble of `count`, on a logarithmic ramp from `minRadius`
 * at the smallest count (1) to `maxRadius` at `maxCount`. Every 10× step in
 * count claims an equal slice of the radius range, so "ten times as many" reads
 * the same anywhere on the scale. Counts here span 1 to hundreds of thousands,
 * where an area-proportional ramp leaves everything below ~10³ within a pixel
 * of the floor. Size therefore ranks rather than measures; the in-bubble number
 * carries the exact value.
 */
export function bubbleRadius(
  count: number,
  maxCount: number,
  minRadius: number,
  maxRadius: number,
): number {
  if (count <= 0 || maxCount <= 0) return 0;
  // One distinct count in play ⇒ no range to map; show it at full size.
  if (maxCount <= 1) return maxRadius;
  // count ≥ 1 ⇒ fraction ≥ 0, so this never falls below minRadius; the clamp
  // guards a count passed above the maximum.
  const fraction = Math.min(1, Math.log(count) / Math.log(maxCount));
  return minRadius + (maxRadius - minRadius) * fraction;
}

const compactFormatter = new Intl.NumberFormat(undefined, {
  notation: "compact",
});

/**
 * Compact bubble label (e.g. 1.2K, 12K, 1M) so a count's width stays bounded as
 * the magnitude grows — otherwise a 5-digit number needs a near-maximum bubble
 * just to fit, and size stops reading as scale. Counts below 1000 render as-is;
 * the exact value lives in the tooltip and the table.
 */
export function formatCompact(count: number): string {
  return compactFormatter.format(count);
}

const MAX_LEGEND_TICKS = 5;

/**
 * Legend ticks for the logarithmic ramp: the floor (1), the powers of ten below
 * the maximum, and the maximum. Each an equal step up the radius range.
 */
export function legendTicks(maxCount: number): number[] {
  if (maxCount <= 0) return [];
  if (maxCount <= 3) return Array.from({ length: maxCount }, (_, i) => i + 1);
  // A power within 2× of the maximum is dropped: its bubble is all but the same
  // size, so the two swatches would read as one. Where more powers remain than
  // fit the row, keep those nearest the maximum — the low end is anchored by 1.
  const powers: number[] = [];
  for (let power = 10; power * 2 <= maxCount; power *= 10) powers.push(power);
  return [1, ...powers.slice(-(MAX_LEGEND_TICKS - 2)), maxCount];
}

/**
 * Search params for the cell at (row, column): the map's current filters plus
 * both axis values applied as filters (see applyAxisFilter). Page resets to 1
 * since the result set changes.
 */
export function cellSearchParams(
  base: SearchParams,
  axes: EvidenceMapAxes,
  row: AxisCategory,
  column: AxisCategory,
): SearchParams {
  let next = base;
  for (const [axis, category] of [
    [axes.row, row],
    [axes.column, column],
  ] as const) {
    next = applyAxisFilter(next, axis, category);
  }
  return { ...next, page: 1 };
}

/**
 * Search params for a single axis header: the map's current filters plus that
 * one axis value applied as a filter. Powers the clickable row/column headers,
 * which deep-link into Search filtered by just that category.
 */
export function axisSearchParams(
  base: SearchParams,
  axis: MapAxis,
  category: AxisCategory,
): SearchParams {
  return { ...applyAxisFilter(base, axis, category), page: 1 };
}

// Applies one axis value as a filter: a scheme axis contributes a single-concept
// filter group (AND'd with any existing groups, mirroring the cross-facet
// query); a literal axis adds its value to that axis's filter list.
function applyAxisFilter(
  base: SearchParams,
  axis: MapAxis,
  category: AxisCategory,
): SearchParams {
  if (axis.kind === "literal") {
    const key = LITERAL_AXES[axis.token].filterKey;
    if (base[key].includes(category.key)) return base;
    return { ...base, [key]: [...base[key], category.key] };
  }
  return { ...base, conceptFilters: [...base.conceptFilters, [category.key]] };
}

export const ROW_PARAM = "row";
export const COLUMN_PARAM = "column";

// Canonical map query: the search's query and filters, then the explicit axes.
// Page and sort mean nothing to a map, so they're dropped.
export function mapQueryString(
  params: SearchParams,
  axes: EvidenceMapAxes,
): string {
  const qs = new URLSearchParams(
    toQueryString({ ...params, page: 1, sort: undefined }),
  );
  qs.set(ROW_PARAM, axisToken(axes.row));
  qs.set(COLUMN_PARAM, axisToken(axes.column));
  return qs.toString();
}

export function buildVisualiseUrl(
  communitySlug: string,
  params: SearchParams,
  axes: EvidenceMapAxes,
): string {
  return `/${communitySlug}/visualise?${mapQueryString(params, axes)}`;
}

// history.state key set when a cell deep-links into Search; its value is the
// canonical map URL to return to. State (not a URL param) so a shared/bookmarked
// search link — where the recipient never came from a map — shows no back link.
const BACK_TO_VISUALISE = "backToVisualise";

// The open branches on each axis, carried between the map and Search. The axis
// token travels with the keys so a payload for other axes can be told apart.
export interface AxisExpansionState {
  axis: string;
  keys: string[];
}

export interface MapExpansion {
  row: AxisExpansionState;
  column: AxisExpansionState;
}

const MAP_EXPANSION = "mapExpansion";

export function backToVisualiseState(
  mapUrl: string,
  expansion: MapExpansion | null = null,
): Record<string, unknown> {
  return {
    [BACK_TO_VISUALISE]: mapUrl,
    ...(expansion ? mapExpansionState(expansion) : {}),
  };
}

export function mapExpansionState(
  expansion: MapExpansion,
): Record<string, unknown> {
  return { [MAP_EXPANSION]: expansion };
}

// Reads the open branches out of an opaque history.state. A partial or
// mistyped payload reads as null rather than half-restoring one axis.
export function mapExpansionFromState(state: unknown): MapExpansion | null {
  if (!state || typeof state !== "object" || !(MAP_EXPANSION in state)) {
    return null;
  }
  const expansion = (state as Record<string, unknown>)[MAP_EXPANSION];
  if (!expansion || typeof expansion !== "object") return null;
  const { row, column } = expansion as Record<string, unknown>;
  const parsedRow = axisExpansionFrom(row);
  const parsedColumn = axisExpansionFrom(column);
  if (!parsedRow || !parsedColumn) return null;
  return { row: parsedRow, column: parsedColumn };
}

function axisExpansionFrom(value: unknown): AxisExpansionState | null {
  if (!value || typeof value !== "object") return null;
  const { axis, keys } = value as Record<string, unknown>;
  if (typeof axis !== "string" || !Array.isArray(keys)) return null;
  if (keys.some((key) => typeof key !== "string")) return null;
  return { axis, keys: keys as string[] };
}

// Reads the return URL out of an opaque history.state, or null if absent.
export function backToVisualiseUrl(state: unknown): string | null {
  if (state && typeof state === "object" && BACK_TO_VISUALISE in state) {
    const url = (state as Record<string, unknown>)[BACK_TO_VISUALISE];
    if (typeof url === "string") return url;
  }
  return null;
}

// The return URL, only if it is one of this community's visualisations, so a
// stale state entry can't render a bad link.
export function communityBackToVisualiseUrl(
  state: unknown,
  communitySlug: string,
): string | null {
  const url = backToVisualiseUrl(state);
  if (!url) return null;
  const paths = [`/${communitySlug}/visualise`, heatMapPath(communitySlug)];
  return paths.some((path) => isRouteUrl(url, path)) ? url : null;
}
