import type {
  Community,
  CommunityCopy,
  CommunityFeatures,
  EvidenceMapRenderLimits,
  IdentifierColumn,
} from "@/types/models";
import { rawSourcePatterns } from "@/services/codingInstitution";
import { publishedVocabularyId } from "@/services/vocabulary/vocabularyService";
import destinyLogo from "@/assets/destiny-logo.svg";
import destinyFavicon from "@/assets/destiny-favicon.png";

function requireEnv(name: string, value: string | undefined): string {
  if (typeof value !== "string" || value === "") {
    throw new Error(
      `Missing required environment variable ${name}. ` +
        "Set it in the build environment or your .env file.",
    );
  }
  return value;
}

// `extraIds` is a comma-separated list of further published vocabulary IDs,
// e.g. test vocabularies coded against in staging.
function vocabulary(
  urlEnvName: string,
  url: string | undefined,
  extraIds: string | undefined,
): Pick<Community, "vocabularyUrl" | "vocabularyIds"> {
  const vocabularyUrl = requireEnv(urlEnvName, url);
  const extras = (extraIds ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return {
    vocabularyUrl,
    vocabularyIds: [publishedVocabularyId(vocabularyUrl), ...extras],
  };
}

export const DEFAULT_FEATURES: CommunityFeatures = {
  aiSummaries: false,
  selfSignup: false,
  findingsAndEstimates: true,
  exportsEnabled: false,
  countrySearchable: true,
  // Selection UI still only shows where a consumer (AI summary / selection
  // export) is enabled — see selectionEnabled.
  referenceSelection: true,
  ancestorClosedCodings: false,
};

// Mirrors destiny-repository's current cross-facet bucket ceiling (the API's
// own limit on a facet return), so the UI refuses before the API would.
export const DEFAULT_EVIDENCE_MAP_RENDER_LIMITS: EvidenceMapRenderLimits = {
  maxCells: 50_000,
};

// Every community's reference-concepts export leads with the DOI.
const DOI_IDENTIFIER: IdentifierColumn = { header: "DOI", type: "doi" };

// The HPV geographic ConceptSchemes (country + regional/classification). Full
// scheme URIs to match inScheme. Ordered specific → broad: the country, then its
// classification, then the regional groupings (alphabetical) — the order they
// group in as filter cards.
const HPV_GEO_SCHEMES = [
  "https://vocab.aliveevidence.org/hpv/Country",
  "https://vocab.aliveevidence.org/hpv/CountryClassification",
  "https://vocab.aliveevidence.org/hpv/UNICEFRegion",
  "https://vocab.aliveevidence.org/hpv/WHORegion",
  "https://vocab.aliveevidence.org/hpv/WorldBankRegion",
];

// Shared copy fallbacks; a community overrides only what diverges.
function buildCopy(
  name: string,
  overrides: Partial<CommunityCopy>,
): CommunityCopy {
  return {
    searchPlaceholder: "Search titles and abstracts",
    drawerTitle: "Refine the evidence",
    countNoun: "investigations",
    corpusDescriptor: `${name.toLowerCase()} research`,
    ...overrides,
  };
}

const COMMUNITIES: Community[] = [
  {
    slug: "esea",
    name: "Education",
    listed: false,
    defaultAnnotations: ["domain-inclusion/jacobs-education"],
    ...vocabulary(
      "VITE_ESEA_VOCABULARY_URL",
      import.meta.env.VITE_ESEA_VOCABULARY_URL,
      import.meta.env.VITE_ESEA_EXTRA_VOCABULARY_IDS,
    ),
    contextUrl: requireEnv(
      "VITE_ESEA_CONTEXT_URL",
      import.meta.env.VITE_ESEA_CONTEXT_URL,
    ),
    filterExcludedSchemes: [
      "https://vocab.esea.education/ImplementationDescriptionScheme",
    ],
    pillExcludedSchemes: [],
    geographicSchemes: [],
    features: { ...DEFAULT_FEATURES, exportsEnabled: true },
    defaultEvidenceMapAxes: {
      row: {
        kind: "scheme",
        schemeUri: "https://vocab.esea.education/EducationLevelScheme",
      },
      column: {
        kind: "scheme",
        schemeUri: "https://vocab.esea.education/EducationThemeScheme",
      },
    },
    evidenceMapRenderLimits: DEFAULT_EVIDENCE_MAP_RENDER_LIMITS,
    copy: buildCopy("Education", {}),
    exportVariant: "esea",
    codingInstitution: rawSourcePatterns([
      [/(^|[^a-z])eef([^a-z]|$)/, "EEF"],
      [/(^|[^a-z])iiie([^a-z]|$)/, "3IE"],
      [/(^|[^a-z])essa([^a-z]|$)/, "ESSA"],
      [/(^|[^a-z])wwhge([^a-z]|$)/, "WWHGE"],
    ]),
    externalResources: [
      {
        title: "Onboarding toolkit",
        description:
          "What to do this month, how the taxonomy works in practice, and what your peers are working on.",
        href: "https://srer-cohort-2026.netlify.app",
      },
    ],
  },
  {
    slug: "hpv",
    name: "HPV Vaccine Delivery",
    listed: true,
    defaultAnnotations: ["domain-inclusion/hpv"],
    ...vocabulary(
      "VITE_HPV_VOCABULARY_URL",
      import.meta.env.VITE_HPV_VOCABULARY_URL,
      import.meta.env.VITE_HPV_EXTRA_VOCABULARY_IDS,
    ),
    contextUrl: requireEnv(
      "VITE_HPV_CONTEXT_URL",
      import.meta.env.VITE_HPV_CONTEXT_URL,
    ),
    filterExcludedSchemes: [],
    pillExcludedSchemes: HPV_GEO_SCHEMES,
    geographicSchemes: HPV_GEO_SCHEMES,
    pinnedFilters: [
      "https://vocab.aliveevidence.org/hpv/ThematicFocusPrimary",
      "https://vocab.aliveevidence.org/hpv/ThematicFocusSecondary",
      "year",
      ...HPV_GEO_SCHEMES,
    ],
    features: {
      ...DEFAULT_FEATURES,
      aiSummaries: true,
      selfSignup: true,
      findingsAndEstimates: false,
      countrySearchable: false,
      exportsEnabled: true,
    },
    defaultEvidenceMapAxes: {
      row: {
        kind: "scheme",
        schemeUri: "https://vocab.aliveevidence.org/hpv/WHORegion",
      },
      column: {
        kind: "scheme",
        schemeUri: "https://vocab.aliveevidence.org/hpv/ThematicFocusPrimary",
      },
    },
    evidenceMapRenderLimits: DEFAULT_EVIDENCE_MAP_RENDER_LIMITS,
    copy: buildCopy("HPV Vaccine Delivery", {
      countNoun: "references",
      corpusDescriptor: "HPV vaccine delivery research",
    }),
    exportVariant: "reference-concepts",
    exportIdentifiers: [
      DOI_IDENTIFIER,
      { header: "EPPI ItemId", type: "other", otherName: "EPPI ItemId" },
    ],
    externalResources: [
      {
        title: "Report v6 December 2026",
        description:
          "The methods used and results for this repository version.",
        href: "https://aliveevidence.org/wp-content/uploads/2026/12/HPV_Repo_Report_v6_18112026.pdf",
      },
      {
        title: "Protocol v6 December 2026",
        description:
          "The scope, eligibility criteria and planned methods for maintaining the repository.",
        href: "https://aliveevidence.org/wp-content/uploads/2026/12/HPV-repo-protocol-v6.pdf",
      },
      {
        title: "HPV Taxonomy v2.3",
        description: "The taxonomy underpinning the Repository.",
        href: "https://vocab.evidence-repository.org/019d3e6a-04d6-76e9-9f7a-b8b26c1e0976/2.3/",
      },
      {
        title: "Changelog",
        description: "Updates and modifications to the Repository.",
        href: "https://aliveevidence.org/hpv-changelog/",
      },
      {
        title: "Tutorial",
        description:
          "Written tutorials explaining how to use the key features of the Repository.",
        href: "https://docs.google.com/document/d/1MaSLw84RumH8U0hXsyw7opRwYFq8UphJMjYVO9L-e44/edit?usp=sharing",
      },
    ],
  },
  {
    slug: "destiny",
    name: "DESTINY",
    logo: destinyLogo,
    favicon: destinyFavicon,
    versionLabel: "V0.2 (beta)",
    listed: true,
    defaultAnnotations: ["domain-inclusion/destiny-high-recall"],
    ...vocabulary(
      "VITE_DESTINY_VOCABULARY_URL",
      import.meta.env.VITE_DESTINY_VOCABULARY_URL,
      import.meta.env.VITE_DESTINY_EXTRA_VOCABULARY_IDS,
    ),
    contextUrl: requireEnv(
      "VITE_DESTINY_CONTEXT_URL",
      import.meta.env.VITE_DESTINY_CONTEXT_URL,
    ),
    filterExcludedSchemes: [],
    pillExcludedSchemes: [],
    geographicSchemes: [],
    searchDefaults: { endYear: new Date().getFullYear() + 1 },
    features: {
      ...DEFAULT_FEATURES,
      selfSignup: true,
      findingsAndEstimates: false,
      exportsEnabled: true,
      ancestorClosedCodings: true,
    },
    exportVariant: "reference-concepts",
    exportIdentifiers: [
      DOI_IDENTIFIER,
      { header: "OpenAlex ID", type: "open_alex" },
    ],
    defaultEvidenceMapAxes: {
      row: {
        kind: "scheme",
        schemeUri:
          "https://vocab.destiny-evidence.org/climate-factors-extreme-weather-events",
      },
      column: {
        kind: "scheme",
        schemeUri: "https://vocab.destiny-evidence.org/health-outcomes",
      },
    },
    evidenceMapRenderLimits: DEFAULT_EVIDENCE_MAP_RENDER_LIMITS,
    copy: buildCopy("DESTINY", {
      corpusDescriptor: "climate and health research",
    }),
    externalResources: [
      {
        title: "About DESTINY repository",
        description:
          "Methods and versions",
        href: "https://destiny-evidence.org/destiny-repository/",
      },
    ],
  },
  {
    slug: "gpd",
    name: "Global Policing Database",
    listed: false,
    defaultAnnotations: ["domain-inclusion/gpd"],
    ...vocabulary(
      "VITE_GPD_VOCABULARY_URL",
      import.meta.env.VITE_GPD_VOCABULARY_URL,
      import.meta.env.VITE_GPD_EXTRA_VOCABULARY_IDS,
    ),
    contextUrl: requireEnv(
      "VITE_GPD_CONTEXT_URL",
      import.meta.env.VITE_GPD_CONTEXT_URL,
    ),
    filterExcludedSchemes: [],
    pillExcludedSchemes: [],
    geographicSchemes: [],
    features: {
      ...DEFAULT_FEATURES,
      findingsAndEstimates: false,
      countrySearchable: false,
    },
    defaultEvidenceMapAxes: {
      row: {
        kind: "scheme",
        schemeUri: "https://vocab.gpd.org/intervention-category/",
      },
      column: {
        kind: "scheme",
        schemeUri: "https://vocab.gpd.org/outcome-measures/",
      },
    },
    evidenceMapRenderLimits: DEFAULT_EVIDENCE_MAP_RENDER_LIMITS,
    copy: buildCopy("Global Policing Database", {
      corpusDescriptor: "policing research",
    }),
    externalResources: [],
  },
];

// findCommunity normalises lookups to lowercase, so an uppercase registered slug would be unreachable.
export function assertLowercaseSlugs(communities: readonly Community[]): void {
  for (const { slug } of communities) {
    if (slug !== slug.toLowerCase()) {
      throw new Error(
        `Community slug "${slug}" must be lowercase (findCommunity normalises lookups to lowercase).`,
      );
    }
  }
}
assertLowercaseSlugs(COMMUNITIES);

export function findCommunity(slug: string): Community | undefined {
  // Slugs are acronyms (ESEA, HPV) registered lowercase; normalise input so a user typing /ESEA resolves.
  return COMMUNITIES.find((c) => c.slug === slug.toLowerCase());
}

// The communities the slug-less pages (home, not-found) point a lost visitor
// at, in registry order.
export function listedCommunities(): Community[] {
  return COMMUNITIES.filter((c) => c.listed);
}
