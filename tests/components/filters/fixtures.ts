import { fireEvent, screen } from "@testing-library/preact";
import type { ConceptScheme } from "@/services/vocabulary/vocabularyService";

// Real concept URIs from ESEA's OutcomeScheme. Exported so tests can
// assert on URI identity without redefining these opaque values.
export const URI_ACCESS = "https://vocab.esea.education/OutcomeScheme/C00096";
export const URI_EDUCATION_FINANCE =
  "https://vocab.esea.education/OutcomeScheme/C00097";
export const URI_ENROLMENT =
  "https://vocab.esea.education/OutcomeScheme/C00098";
export const URI_LEARNING = "https://vocab.esea.education/OutcomeScheme/C00122";
export const URI_RETURNS = "https://vocab.esea.education/OutcomeScheme/C00130";

// Trimmed slice of ESEA's OutcomeScheme — three top-level outcomes, two
// narrower concepts under the first. Labels and definitions live inline
// so tests asserting on display strings keep the literal as a second
// opinion on fixture content.
export const OUTCOME_SCHEME_FIXTURE: ConceptScheme = {
  uri: "https://vocab.esea.education/OutcomeScheme",
  label: "Outcome",
  topConcepts: [
    {
      uri: URI_ACCESS,
      label: "Access to Education",
      narrower: [
        {
          uri: URI_EDUCATION_FINANCE,
          label: "Education Finance",
          definition:
            "Outcomes covering the funding mechanisms that determine access to education.",
          altLabels: ["education financing"],
        },
        {
          uri: URI_ENROLMENT,
          label: "Enrolment and Attendance",
        },
      ],
    },
    {
      uri: URI_LEARNING,
      label: "Educational Outcomes and Learning",
    },
    {
      uri: URI_RETURNS,
      label: "Returns to Education",
      altLabels: ["wage gains"],
    },
  ],
};

export const URI_SCHOOL_FEES =
  "https://vocab.esea.education/OutcomeScheme/C00099";

// OUTCOME_SCHEME_FIXTURE deepened to three levels: a grandchild under
// Education Finance. Separate fixture — existing tests assert the exact
// two-level shape of the original.
export const DEEP_OUTCOME_SCHEME_FIXTURE: ConceptScheme = {
  ...OUTCOME_SCHEME_FIXTURE,
  topConcepts: OUTCOME_SCHEME_FIXTURE.topConcepts.map((concept) =>
    concept.uri === URI_ACCESS
      ? {
          ...concept,
          narrower: concept.narrower!.map((child) =>
            child.uri === URI_EDUCATION_FINANCE
              ? {
                  ...child,
                  narrower: [{ uri: URI_SCHOOL_FEES, label: "School Fees" }],
                }
              : child,
          ),
        }
      : concept,
  ),
};

export const URI_JOURNAL =
  "https://vocab.esea.education/DocumentTypeScheme/C00008";

// A single-concept scheme, useful alongside OUTCOME_SCHEME_FIXTURE for asserting
// cross-scheme behaviour (one OR-group per scheme).
export const DOCUMENT_TYPE_SCHEME: ConceptScheme = {
  uri: "https://vocab.esea.education/DocumentTypeScheme",
  label: "Document type",
  topConcepts: [{ uri: URI_JOURNAL, label: "Journal Article" }],
};

export const filterSearchBox = () => screen.getByLabelText("Search filters");

export function searchFilters(text: string) {
  fireEvent.input(filterSearchBox(), { target: { value: text } });
}

export const keywordSearchButton = (text: string) =>
  screen.getByRole("button", { name: `Search titles and abstracts for “${text}”` });
