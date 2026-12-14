import { proxyVocabUrl } from "@/config";
import { expandCompactUri, extractPrefixes } from "./contextService";

type JsonLdRef = string | { "@id": string };

interface JsonLdGraphEntry {
  "@id"?: string;
  "@type"?: string | string[];
  "skos:prefLabel"?: string;
  "skos:altLabel"?: string | string[];
  "skos:definition"?: string;
  "skos:broader"?: JsonLdRef | JsonLdRef[];
  "skos:inScheme"?: JsonLdRef | JsonLdRef[];
  "skos:hasTopConcept"?: JsonLdRef | JsonLdRef[];
  "dct:title"?: string;
  "dct:description"?: string;
  "rdfs:label"?: string;
  [key: string]: unknown;
}

interface VocabularyJsonLd {
  "@graph"?: JsonLdGraphEntry[];
}

export interface Concept {
  uri: string;
  label: string;
  altLabels?: string[];
  definition?: string;
  narrower?: Concept[];
}

export interface ConceptScheme {
  uri: string;
  label: string;
  description?: string;
  topConcepts: Concept[];
}

/**
 * Display form of a SKOS scheme label: "Document Type Scheme" → "Document Type".
 * The trailing "Scheme" word is implementation detail of the SKOS model and
 * noise to the reader. Shared by the filter drawer and the evidence map so both
 * name schemes the same way.
 */
export function schemeDisplayLabel(label: string): string {
  return label.replace(/\s+Scheme$/i, "");
}

const SCHEME_DESCRIPTION_MAX_LENGTH = 200;

/**
 * Display form of a scheme description: long ones are cut at a word boundary
 * with an ellipsis so the tooltip doesn't cover the list it sits on.
 */
export function schemeDisplayDescription(
  description: string | undefined,
): string | undefined {
  if (!description || description.length <= SCHEME_DESCRIPTION_MAX_LENGTH) {
    return description;
  }
  const head = description.slice(0, SCHEME_DESCRIPTION_MAX_LENGTH + 1);
  const lastSpace = head.lastIndexOf(" ");
  const cut = lastSpace > 0 ? head.slice(0, lastSpace) : head.slice(0, -1);
  return `${cut.replace(/[\s.,;:—–-]+$/, "")}…`;
}

/**
 * The published vocabulary encodes sort order inside `skos:prefLabel`: a "Z_"
 * prefix pins catch-all concepts.
 * Strip it for display only, and only after sorting, so the intended order survives.
 */
function displayLabel(label: string): string {
  return label.replace(/^Z_/, "");
}

function stripSortPrefixes(concepts: Concept[]): void {
  for (const concept of concepts) {
    concept.label = displayLabel(concept.label);
    if (concept.narrower) stripSortPrefixes(concept.narrower);
  }
}

// Alpha-numeral collation for labels: `numeric` so "9–14 years" precedes
// "15–20 years" rather than sorting "15" before "9". Ties break on URI for a
// stable order. Used wherever concepts/schemes are ordered for display.
export function compareLabels(
  a: { label: string; uri?: string },
  b: { label: string; uri?: string },
): number {
  return (
    a.label.localeCompare(b.label, undefined, { numeric: true }) ||
    (a.uri ?? "").localeCompare(b.uri ?? "")
  );
}

export interface VocabularyData {
  labels: Map<string, string>;
  broader: Map<string, string>;
  definitions: Map<string, string>;
  inScheme: Map<string, string>;
  schemes: ConceptScheme[];
}

const SKOS_CONCEPT = "skos:Concept";
const SKOS_CONCEPT_SCHEME = "skos:ConceptScheme";

function toJsonLdUrl(vocabularyUrl: string): string {
  return toExtension(vocabularyUrl, "jsonld");
}

export function toTurtleUrl(vocabularyUrl: string): string {
  return toExtension(vocabularyUrl, "ttl");
}

function toExtension(vocabularyUrl: string, ext: "jsonld" | "ttl"): string {
  const url = new URL(vocabularyUrl);
  url.pathname =
    url.pathname
      .replace(/\/+$/, "")
      .replace(/\.(jsonld|json|ttl|rdf|xml)$/, "") + `.${ext}`;
  return url.toString();
}

const PUBLISHED_VOCABULARY_PATH = /^\/published\/([^/]+)\/([^/]+)\/vocabulary\.\w+$/;

function parsePublishedVocabularyUrl(vocabularyUrl: string): { id: string; version: string } {
  let pathname: string;
  try {
    pathname = new URL(vocabularyUrl).pathname;
  } catch {
    throw new Error(`Vocabulary URL ${vocabularyUrl} is not a valid URL.`);
  }
  const match = PUBLISHED_VOCABULARY_PATH.exec(pathname);
  if (!match) {
    throw new Error(
      `Vocabulary URL ${vocabularyUrl} does not match ` +
        "/published/{id}/{version}/vocabulary.{ext}.",
    );
  }
  return { id: match[1], version: match[2] };
}

/**
 * The ID a published vocabulary is minted under, from a
 * `/published/{id}/{version}/vocabulary.{ext}` URL.
 */
export function publishedVocabularyId(vocabularyUrl: string): string {
  return parsePublishedVocabularyUrl(vocabularyUrl).id;
}

// A final release sorts after its own pre-releases: 1.3.0-pre2 < 1.3.0.
function parseVersion(version: string): [number[], number] {
  const [release, pre] = version.split("-pre");
  const preNumber = pre === undefined ? Number.MAX_SAFE_INTEGER : Number(pre);
  return [release.split(".").map(Number), preNumber];
}

function compareVersions(a: string, b: string): number {
  const [partsA, preA] = parseVersion(a);
  const [partsB, preB] = parseVersion(b);
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return preA - preB;
}

/**
 * Codings from the configured vocabulary display with the configured version, so
 * their labels and definitions match the filters, unless coded against a newer one.
 */
export function displayVocabularyUrl(codedUrl: string, configuredUrl: string): string {
  const coded = parsePublishedVocabularyUrl(codedUrl);
  const configured = parsePublishedVocabularyUrl(configuredUrl);
  return coded.id === configured.id && compareVersions(coded.version, configured.version) <= 0
    ? configuredUrl
    : codedUrl;
}

function extractRefId(ref: JsonLdRef | undefined): string | undefined {
  if (!ref) return undefined;
  if (typeof ref === "string") return ref;
  if (typeof ref === "object" && "@id" in ref) return ref["@id"];
  return undefined;
}

function extractFirstRefId(
  value: JsonLdRef | JsonLdRef[] | undefined,
): string | undefined {
  if (!value) return undefined;
  const first = Array.isArray(value) ? value[0] : value;
  return extractRefId(first);
}

function extractAllRefIds(
  value: JsonLdRef | JsonLdRef[] | undefined,
): string[] {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items
    .map(extractRefId)
    .filter((id): id is string => typeof id === "string");
}

interface RawScheme {
  uri: string;
  label: string;
  description?: string;
  topConceptUris: string[];
}

/**
 * Build concept lookup maps and the scheme tree from the vocabulary @graph.
 *
 * SKOS allows polyhierarchy; `broader` keeps only the first parent and the
 * scheme tree mirrors that single-parent view.
 *
 * All `@id`s are expanded to full URIs via the document's own `@context` prefix
 * map. The published vocabulary mints concept IDs as absolute URIs but writes
 * scheme IDs as compact CURIEs (`esea:…`); expanding here normalizes both so a
 * scheme's `uri` matches the form the cross-facets endpoint and concept URIs use.
 * Falls back to the raw value when no prefix matches (e.g. no `@context`).
 */
export function buildVocabularyData(doc: VocabularyJsonLd): VocabularyData {
  const prefixes = extractPrefixes(doc as Record<string, unknown>);
  const expand = (uri: string): string => expandCompactUri(uri, prefixes);

  const labels = new Map<string, string>();
  const altLabels = new Map<string, string[]>();
  const broader = new Map<string, string>();
  const definitions = new Map<string, string>();
  const inScheme = new Map<string, string>();
  const rawSchemes: RawScheme[] = [];

  for (const entry of doc["@graph"] ?? []) {
    if (!entry["@id"]) continue;
    const id = expand(entry["@id"]);
    const types = Array.isArray(entry["@type"])
      ? entry["@type"]
      : [entry["@type"]];

    if (types.includes(SKOS_CONCEPT)) {
      if (entry["skos:prefLabel"]) {
        labels.set(id, entry["skos:prefLabel"]);
      }
      const alt = entry["skos:altLabel"];
      if (alt) {
        altLabels.set(id, Array.isArray(alt) ? alt : [alt]);
      }
      if (entry["skos:definition"]) {
        definitions.set(id, entry["skos:definition"]);
      }
      const broaderUri = extractFirstRefId(entry["skos:broader"]);
      if (broaderUri) {
        broader.set(id, expand(broaderUri));
      }
      const schemeUri = extractFirstRefId(entry["skos:inScheme"]);
      if (schemeUri) {
        inScheme.set(id, expand(schemeUri));
      }
      continue;
    }

    if (types.includes(SKOS_CONCEPT_SCHEME)) {
      const label = entry["dct:title"] ?? entry["rdfs:label"];
      if (!label) continue;
      rawSchemes.push({
        uri: id,
        label,
        description: entry["dct:description"],
        topConceptUris: extractAllRefIds(entry["skos:hasTopConcept"]).map(
          expand,
        ),
      });
    }
  }

  const childrenByUri = new Map<string, string[]>();
  for (const [child, parent] of broader) {
    const siblings = childrenByUri.get(parent);
    if (siblings) siblings.push(child);
    else childrenByUri.set(parent, [child]);
  }

  function buildConcept(uri: string, visited: Set<string>): Concept | null {
    if (visited.has(uri)) return null;
    const label = labels.get(uri);
    if (!label) return null;
    visited.add(uri);

    const concept: Concept = { uri, label };
    const alternates = altLabels.get(uri);
    if (alternates) concept.altLabels = alternates;
    const definition = definitions.get(uri);
    if (definition) concept.definition = definition;

    const narrower = (childrenByUri.get(uri) ?? [])
      .map((childUri) => buildConcept(childUri, visited))
      .filter((c): c is Concept => c !== null)
      .sort(compareLabels);
    if (narrower.length > 0) concept.narrower = narrower;

    return concept;
  }

  const schemes: ConceptScheme[] = rawSchemes.map((raw) => ({
    uri: raw.uri,
    label: raw.label,
    ...(raw.description ? { description: raw.description } : {}),
    topConcepts: raw.topConceptUris
      .map((uri) => buildConcept(uri, new Set()))
      .filter((c): c is Concept => c !== null)
      .sort(compareLabels),
  }));

  for (const scheme of schemes) stripSortPrefixes(scheme.topConcepts);
  for (const [uri, label] of labels) labels.set(uri, displayLabel(label));

  return { labels, broader, definitions, inScheme, schemes };
}

/**
 * Fetch a vocabulary.jsonld file and build the concept label and broader maps.
 *
 * @param vocabularyUrl Vocabulary URL — any existing extension or trailing slash
 *   is normalized to ".jsonld" automatically.
 */
export async function fetchVocabulary(
  vocabularyUrl: string,
): Promise<VocabularyData> {
  const url = proxyVocabUrl(toJsonLdUrl(vocabularyUrl));
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch vocabulary: ${response.status} ${url}`);
  }
  const doc: VocabularyJsonLd = await response.json();
  return buildVocabularyData(doc);
}

const vocabularyCache = new Map<string, Promise<VocabularyData>>();

/** @internal Clear the vocabulary cache. Exported for testing only. */
export function _resetVocabularyCache(): void {
  vocabularyCache.clear();
}

/** Cached vocabulary fetch — deduplicates concurrent requests. */
export function getCachedVocabulary(
  vocabularyUrl: string,
): Promise<VocabularyData> {
  const key = toJsonLdUrl(vocabularyUrl);
  let cached = vocabularyCache.get(key);
  if (!cached) {
    cached = fetchVocabulary(vocabularyUrl).catch((err) => {
      vocabularyCache.delete(key);
      throw err;
    });
    vocabularyCache.set(key, cached);
  }
  return cached;
}
