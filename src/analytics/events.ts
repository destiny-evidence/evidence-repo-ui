export type AnalyticsEventPayload = { name?: string; value?: number };

// Typed Matomo custom events, discriminated on `category` + `action`. Matomo
// carries only a string `name` and numeric `value` beyond the two labels, and
// both are generic slots — so each variant notes what they hold.
// Actions the evidence map and geographic heat map report alike.
export type MapCategory = "EvidenceMap" | "GeographicHeatMap";
// A filter list reports under its host's category: the drawer's or the map's.
export type FilterListCategory = "Filters" | MapCategory;

// Named apart per surface, since Event Actions groups an action across categories.
// `started`: empty to a term; `titlesClicked`: the no-match "Search titles and
// abstracts" button, applied or not, named with the text typed.
export const FILTER_SEARCH_EVENTS = {
  Filters: {
    started: { category: "Filters", action: "Filter Search Started" },
    titlesClicked: {
      category: "Filters",
      action: "Filter Search Titles and Abstracts Clicked",
    },
  },
  EvidenceMap: {
    started: { category: "EvidenceMap", action: "Map Filter Search Started" },
    titlesClicked: {
      category: "EvidenceMap",
      action: "Map Filter Search Titles and Abstracts Clicked",
    },
  },
  GeographicHeatMap: {
    started: { category: "GeographicHeatMap", action: "Heat Map Filter Search Started" },
    titlesClicked: {
      category: "GeographicHeatMap",
      action: "Heat Map Filter Search Titles and Abstracts Clicked",
    },
  },
} as const;
type FilterSearchEvents = (typeof FILTER_SEARCH_EVENTS)[FilterListCategory];
type FilterSearchEvent =
  | FilterSearchEvents["started"]
  | (FilterSearchEvents["titlesClicked"] & { name: string });

export type AnalyticsEvent =
  // name: sort key (relevance | newest | oldest)
  | { category: "Search"; action: "Sort Changed"; name: string }
  // name: results | no-results · value: result count
  | { category: "Search"; action: "Performed"; name: string; value: number }
  // value: page navigated to
  | { category: "Search"; action: "Page Changed"; value: number }
  // the search hint's "Learn more" link through to the syntax help doc
  | { category: "Search"; action: "Help Opened" }
  // value: active filter count when opened
  | { category: "Filters"; action: "Drawer Opened"; value: number }
  // name: specific value (concept uri | country code | year-range); one per active value
  | { category: "Filters"; action: "Applied"; name: string }
  // name: category (concept-scheme uri | country | year-range); one per active category
  | { category: "Filters"; action: "Category Applied"; name: string }
  | { category: "Filters"; action: "Reset All" }
  | FilterSearchEvent
  // name: `${rowDim} x ${colDim}` — every view, defaults included: what gets
  // looked at, not what gets chosen.
  | { category: "EvidenceMap"; action: "Map Viewed"; name: string }
  // name: `${rowDim} x ${colDim}` — the pair switched to; only on a real change.
  | { category: "EvidenceMap"; action: "Axes Changed"; name: string }
  // name: specific value (concept uri | country code | year-range); one per active value
  | { category: MapCategory; action: "Filter Applied"; name: string }
  // name: category (concept-scheme uri | country | year-range); one per active category
  | { category: MapCategory; action: "Filter Category Applied"; name: string }
  // name: bubble | table
  | { category: "EvidenceMap"; action: "View Toggled"; name: string }
  // name: small | medium | large | xlarge
  | { category: "EvidenceMap"; action: "Cell Size Changed"; name: string }
  // name: open | hidden — the configure panel's rail / Hide button
  | { category: MapCategory; action: "Panel Toggled"; name: string }
  // name: search (a query or filters) | repository — from Search's Visualise menu
  | { category: MapCategory; action: "Visualised From Search"; name: string }
  // name: updated (a new query) | cleared — from the map's Search popover, or its
  // filter search applying a new keyword
  | { category: MapCategory; action: "Search Changed"; name: string }
  // name: `${rowValue} x ${columnValue}` — the cell's two axis values
  | { category: "EvidenceMap"; action: "Cell Clicked"; name: string }
  // name: axis value clicked in the header
  | { category: "EvidenceMap"; action: "Row Clicked"; name: string }
  | { category: "EvidenceMap"; action: "Column Clicked"; name: string }
  // name: panel (draft reset) | banner (over-filtered shortcut)
  | { category: MapCategory; action: "Reset All"; name: string }
  // name: over-filtered (nothing matches the filters) | no-coverage (matches
  // exist, but none can be placed on the map)
  | { category: MapCategory; action: "No Coverage"; name: string }
  // every view of the heat map, defaults included
  | { category: "GeographicHeatMap"; action: "Map Viewed" }
  // name: country, as filters report it — its popup opened
  | { category: "GeographicHeatMap"; action: "Country Selected"; name: string }
  // name: country, as filters report it — through to its search results
  | { category: "GeographicHeatMap"; action: "Country Clickthrough"; name: string }
  // name: select | deselect
  | { category: "Selection"; action: "Toggled"; name: string }
  // value: selected count after selecting all
  | { category: "Selection"; action: "Select All"; value: number }
  // value: selected count that was cleared
  | { category: "Selection"; action: "Cleared"; value: number }
  // value: 1-based result rank
  | { category: "Record"; action: "Opened"; value?: number }
  | { category: "Record"; action: "DOI Clicked" }
  // name: reference_id, value: coded concepts on the record
  | {
      category: "Enrichment";
      action: "Request Coding Shown";
      name: string;
      value: number;
    }
  // name: reference_id, value: coded concepts on the record
  | {
      category: "Enrichment";
      action: "Request Coding Clicked";
      name: string;
      value: number;
    }
  // name: the format's menu label · value: references the export covers
  | { category: "Export"; action: "Requested"; name: string; value: number }
  | { category: "Export"; action: "Completed"; name: string; value: number }
  | { category: "Export"; action: "Error"; name: string; value: number }
  // name: resource title
  | { category: "Resources"; action: "Link Clicked"; name: string }
  | { category: "Feedback"; action: "Nav Clicked" }
  // name: Search | Evidence map | Geographic heat map
  | { category: "Navigation"; action: "Tab Clicked"; name: string }
  // value: references the summary was asked for
  | { category: "AISummary"; action: "Generate Requested"; value: number }
  // value: ms from request to summary
  | { category: "AISummary"; action: "Completed"; value: number }
  // name: drawer | chip — which Cancel · value: ms waited before giving up
  | { category: "AISummary"; action: "Cancelled"; name: string; value: number }
  // value: ms from request to failure
  | { category: "AISummary"; action: "Error"; value: number }
  // name: button | close — the explicit action, or closing the drawer on a
  // running job, which backgrounds it rather than cancelling
  | { category: "AISummary"; action: "Run In Background"; name: string }
  // name: generating | done — whether the job had finished by the time they came
  // back for it.
  | { category: "AISummary"; action: "Reopened"; name: string }
  | { category: "AISummary"; action: "Downloaded" }
  | { category: "AISummary"; action: "Flagged" }
  | { category: "AISummary"; action: "Search Opened" }
  // name: reference_id — the record a quote's "View record" link opened
  | { category: "AISummary"; action: "Record Opened"; name: string };
