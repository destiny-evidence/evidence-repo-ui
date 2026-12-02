import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/preact";
import { PILL_CAP, ResultRow } from "@/components/search/ResultRow";
import { rawSourcePatterns } from "@/services/codingInstitution";
import { backToSearchFromState } from "@/services/searchParams";
import { useVocabulary } from "@/hooks/useVocabulary";
import {
  abstractEnh,
  bibliographicEnh,
  linkedDataEnh,
  makeCommunity,
  makeReference,
  makeVocabResult,
  rawEnh,
} from "../../fixtures";

const CODING = rawSourcePatterns([[/(^|[^a-z])eef([^a-z]|$)/, "EEF"]]);
const VOCABULARY_IDS = makeCommunity().vocabularyIds;
const VOCABULARY_URL = makeCommunity().vocabularyUrl;

const vocabState = {
  labels: null as Map<string, string> | null,
  broader: null as Map<string, string> | null,
  definitions: null as Map<string, string> | null,
  inScheme: null as Map<string, string> | null,
};
const contextState = {
  context: null as { prefixes: Map<string, string> } | null,
};

vi.mock("@/hooks/useVocabulary", () => ({
  useVocabulary: vi.fn(() =>
    makeVocabResult({
      labels: vocabState.labels,
      broader: vocabState.broader,
      definitions: vocabState.definitions,
      inScheme: vocabState.inScheme,
    }),
  ),
}));

vi.mock("@/hooks/useContextPrefixes", () => ({
  useContextPrefixes: () => ({
    context: contextState.context,
    loading: false,
    error: null,
  }),
}));

beforeEach(() => {
  vi.mocked(useVocabulary).mockClear();
  vocabState.labels = null;
  vocabState.broader = null;
  vocabState.definitions = null;
  vocabState.inScheme = null;
  contextState.context = null;
});

const REF_ID = "ref-1";

function makeRef(opts: Parameters<typeof makeReference>[0] = {}) {
  return makeReference({
    id: REF_ID,
    doi: "10.1000/abc",
    bibliographic: {
      title: "On phonics instruction",
      authors: ["Smith, J.", "Jones, K."],
      year: 2020,
      venue: "Journal of Education",
    },
    abstract: "This is the abstract body text used for the snippet preview.",
    ...opts,
  });
}

describe("ResultRow", () => {
  test("displays codings from another version of the vocabulary with the configured one", () => {
    const ref = makeRef({
      enhancements: [
        linkedDataEnh(REF_ID, {
          vocabularyUri: "https://vocab.example/published/test-vocab/0.9/vocabulary.ttl",
        }),
      ],
    });
    render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    expect(useVocabulary).toHaveBeenCalledWith(VOCABULARY_URL);
  });

  test("renders title, authors, venue, year", () => {
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);
    expect(screen.getByText("On phonics instruction")).toBeInTheDocument();
    expect(screen.getByText(/Smith, J\./)).toBeInTheDocument();
    expect(screen.getByText(/Journal of Education/)).toBeInTheDocument();
    expect(screen.getByText(/2020/)).toBeInTheDocument();
  });

  test("renders abstract snippet", () => {
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);
    expect(screen.getByText(/abstract body text/)).toBeInTheDocument();
  });

  test("primary content (title, authors, venue, abstract) is all wrapped in the row anchor", () => {
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);
    const rowLink = screen.getByRole("link", {
      name: /on phonics instruction/i,
    });
    expect(rowLink).toHaveAttribute("href", `/esea/references/${REF_ID}`);
    expect(rowLink).toContainElement(
      screen.getByText("On phonics instruction"),
    );
    expect(rowLink).toContainElement(screen.getByText(/Smith, J\./));
    expect(rowLink).toContainElement(screen.getByText(/Journal of Education/));
    expect(rowLink).toContainElement(screen.getByText(/2020/));
    expect(rowLink).toContainElement(screen.getByText(/abstract body text/));
    // DOI is NOT inside the row anchor (would be invalid nested-interactive HTML).
    expect(rowLink.querySelector('a[href^="https://doi.org"]')).toBeNull();
  });

  test("row anchor carries the stretched-link class so CSS can extend its hit area", () => {
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />,
    );
    const link = container.querySelector(".row-link");
    expect(link).not.toBeNull();
    expect(link?.tagName).toBe("A");
  });

  test("DOI link is a sibling to the row anchor, with href = doi.org/<doi>", () => {
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);
    const doi = screen.getByRole("link", { name: /^doi/i });
    expect(doi).toHaveAttribute("href", "https://doi.org/10.1000/abc");
    expect(doi).toHaveAttribute("target", "_blank");
  });

  test("DOI link is not rendered when no DOI identifier present", () => {
    render(
      <ResultRow
        communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
        reference={makeRef({ doi: undefined })}
      />,
    );
    expect(screen.queryByRole("link", { name: /^doi/i })).toBeNull();
  });

  test("falls back to — for findings/estimates badges when reference has no linked-data", () => {
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />,
    );
    const nums = container.querySelectorAll(".stat-num");
    expect(nums).toHaveLength(2);
    expect(nums[0]).toHaveTextContent("—");
    expect(nums[1]).toHaveTextContent("—");
    expect(container.querySelector(".row-right")).toHaveTextContent(/findings/);
    expect(container.querySelector(".row-right")).toHaveTextContent(
      /estimates/,
    );
    expect(container.querySelector(".row-pills")).toBeNull();
  });

  test("renders real findings/estimates counts from linked-data", () => {
    const ref = makeRef({
      investigation: {
        hasFinding: [
          { hasEffectEstimate: [{}, {}] },
          { hasEffectEstimate: [{}] },
        ],
      },
    });
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    const nums = container.querySelectorAll(".stat-num");
    expect(nums[0]).toHaveTextContent("2"); // 2 findings
    expect(nums[1]).toHaveTextContent("3"); // 3 estimates
  });

  test("counts render even when vocabulary is unresolved (pills wait)", () => {
    // labels/context left null — pills cannot resolve, but counts are
    // derived synchronously from raw JSON-LD.
    const ref = makeRef({
      investigation: { hasFinding: [{ hasEffectEstimate: [{}] }] },
    });
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    const nums = container.querySelectorAll(".stat-num");
    expect(nums[0]).toHaveTextContent("1");
    expect(nums[1]).toHaveTextContent("1");
    expect(container.querySelector(".row-pills")).toBeNull();
  });

  test("renders concept pills under the abstract once vocabulary resolves", () => {
    vocabState.labels = new Map([
      ["http://ex/Trial", "Randomised trial"],
      ["http://ex/Maths", "Mathematics"],
    ]);
    vocabState.broader = new Map();
    vocabState.definitions = new Map();
    contextState.context = { prefixes: new Map() };

    const ref = makeRef({
      investigation: {
        documentType: { codedValue: { "@id": "http://ex/Trial" } },
        hasFinding: [
          {
            evaluates: {
              educationTheme: [{ codedValue: { "@id": "http://ex/Maths" } }],
            },
          },
        ],
      },
    });
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    const pills = container.querySelector(".row-pills");
    expect(pills).not.toBeNull();
    expect(pills).toHaveTextContent("Randomised trial");
    expect(pills).toHaveTextContent("Mathematics");
    expect(pills?.querySelector(".tag-group__tag--more")).toBeNull();
  });

  test("includes study design among the result pills (ESEA walk)", () => {
    vocabState.labels = new Map([["http://ex/QED", "Quasi-experimental design"]]);
    vocabState.broader = new Map();
    vocabState.definitions = new Map();
    contextState.context = { prefixes: new Map() };

    const ref = makeRef({
      investigation: {
        studyDesign: { codedValue: { "@id": "http://ex/QED" } },
        hasFinding: [],
      },
    });
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    const pills = container.querySelector(".row-pills");
    expect(pills).not.toBeNull();
    expect(pills).toHaveTextContent("Quasi-experimental design");
  });

  test("caps pill list at PILL_CAP and renders +N more", () => {
    const overflow = 4;
    const labels = new Map<string, string>();
    const findings: unknown[] = [];
    for (let i = 0; i < PILL_CAP + overflow; i++) {
      const uri = `http://ex/concept-${i}`;
      labels.set(uri, `Concept ${i}`);
      findings.push({
        hasOutcome: { outcome: [{ codedValue: { "@id": uri } }] },
      });
    }
    vocabState.labels = labels;
    vocabState.broader = new Map();
    vocabState.definitions = new Map();
    contextState.context = { prefixes: new Map() };

    const ref = makeRef({ investigation: { hasFinding: findings } });
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    const pills = container.querySelector(".row-pills");
    expect(pills).not.toBeNull();
    const tagEls = pills!.querySelectorAll(
      ".tag-group__tag:not(.tag-group__tag--more)",
    );
    expect(tagEls).toHaveLength(PILL_CAP);
    expect(pills!.querySelector(".tag-group__tag--more")).toHaveTextContent(
      `+${overflow} more`,
    );
  });

  test("renders the extra pill instead of '+1 more' when only one would be hidden", () => {
    const labels = new Map<string, string>();
    const findings: unknown[] = [];
    for (let i = 0; i < PILL_CAP + 1; i++) {
      const uri = `http://ex/concept-${i}`;
      labels.set(uri, `Concept ${i}`);
      findings.push({
        hasOutcome: { outcome: [{ codedValue: { "@id": uri } }] },
      });
    }
    vocabState.labels = labels;
    vocabState.broader = new Map();
    vocabState.definitions = new Map();
    contextState.context = { prefixes: new Map() };

    const ref = makeRef({ investigation: { hasFinding: findings } });
    const { container } = render(
      <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />,
    );
    const pills = container.querySelector(".row-pills");
    const tagEls = pills!.querySelectorAll(
      ".tag-group__tag:not(.tag-group__tag--more)",
    );
    expect(tagEls).toHaveLength(PILL_CAP + 1);
    expect(pills!.querySelector(".tag-group__tag--more")).toBeNull();
  });

  test("does not render coding institution when no raw enhancement is present", () => {
    render(
      <ResultRow
        communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
        reference={makeRef()}
        codingInstitution={CODING}
      />,
    );
    expect(screen.queryByTestId("coder-text")).toBeNull();
  });

  test("does not render coding institution when the community has no config", () => {
    const ref = makeRef({
      enhancements: [
        {
          id: "raw-1",
          reference_id: "ref-1",
          source: "eef-eppi-review",
          visibility: "public",
          robot_version: null,
          derived_from: null,
          created_at: "2024-01-01",
          content: { enhancement_type: "raw" },
        },
      ],
    });
    render(<ResultRow communitySlug="hpv" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />);
    expect(screen.queryByTestId("coder-text")).toBeNull();
  });

  test("renders coding institution at the bottom of the right column", () => {
    const ref = makeRef({
      enhancements: [
        {
          id: "raw-1",
          reference_id: "ref-1",
          source: "eef-eppi-review",
          visibility: "public",
          robot_version: null,
          derived_from: null,
          created_at: "2024-01-01",
          content: { enhancement_type: "raw" },
        },
      ],
    });
    const { container } = render(
      <ResultRow
        communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
        reference={ref}
        codingInstitution={CODING}
      />,
    );
    const coder = screen.getByTestId("coder-text");
    expect(coder).toHaveTextContent("EEF");
    const right = container.querySelector(".row-right");
    expect(right?.lastElementChild).toBe(coder);
  });

  test("renders without throwing when bibliographic missing; row-anchor falls back to id", () => {
    const ref = makeRef({ enhancements: [] });
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />);
    const rowLink = screen.getByRole("link", { name: new RegExp(REF_ID, "i") });
    expect(rowLink).toHaveAttribute("href", `/esea/references/${REF_ID}`);
  });

  test("strips leading 'Abstract' section label from the row snippet (EEF ingestor artefact)", () => {
    const ref = makeRef({
      abstract: "Abstract This paper aims to investigate &gt;8 hours.",
    });
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />);
    expect(
      screen.getByText("This paper aims to investigate >8 hours."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Abstract This/)).toBeNull();
  });

  test("selects the longer abstract when two abstract enhancements differ in length (longest-wins via extractAbstract)", () => {
    const ref = makeReference({
      id: REF_ID,
      doi: "10.1000/abc",
      enhancements: [
        bibliographicEnh(REF_ID, { title: "Two-abstract ref", year: 2020 }),
        abstractEnh(REF_ID, {
          id: "abs-newer-shorter",
          text: "TRUNCATED TAIL",
          createdAt: "2026-05-01T00:00:00Z",
        }),
        abstractEnh(REF_ID, {
          id: "abs-older-longer",
          text: "FULL INTACT ABSTRACT BODY".padEnd(800, "."),
          createdAt: "2024-01-02T00:00:00Z",
        }),
      ],
    });
    render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={ref} />);
    expect(screen.getByText(/FULL INTACT ABSTRACT BODY/)).toBeInTheDocument();
    expect(screen.queryByText("TRUNCATED TAIL")).toBeNull();
  });

  test("omits the findings/estimates stat-badges when findingsAndEstimates is false", () => {
    const { container } = render(
      <ResultRow
        communitySlug="hpv" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
        reference={makeRef()}
        findingsAndEstimates={false}
      />,
    );
    expect(container.querySelectorAll(".stat-badge")).toHaveLength(0);
    expect(container.querySelector(".row-right")).not.toHaveTextContent(
      /findings|estimates/,
    );
  });

  test("sources pills from hasAppliedConcept when present (HPV shape)", () => {
    const study = "https://vocab.aliveevidence.org/hpv/StudyDesign/HPVV0148";
    vocabState.labels = new Map([[study, "Cohort study"]]);
    vocabState.broader = new Map();
    vocabState.definitions = new Map();
    vocabState.inScheme = new Map();
    contextState.context = { prefixes: new Map() };

    const ref = makeRef({ investigation: { hasAppliedConcept: [study] } });
    render(
      <ResultRow
        communitySlug="hpv" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
        reference={ref}
        findingsAndEstimates={false}
      />,
    );
    expect(screen.queryByText("Cohort study")).not.toBeNull();
  });

  test("drops applied concepts whose scheme is in pillExcludedSchemes", () => {
    const country = "https://vocab.aliveevidence.org/hpv/Country/NG";
    const study = "https://vocab.aliveevidence.org/hpv/StudyDesign/HPVV0148";
    vocabState.labels = new Map([
      [country, "Nigeria"],
      [study, "Cohort study"],
    ]);
    vocabState.broader = new Map();
    vocabState.definitions = new Map();
    vocabState.inScheme = new Map([
      [country, "https://vocab.aliveevidence.org/hpv/Country"],
      [study, "https://vocab.aliveevidence.org/hpv/StudyDesign"],
    ]);
    contextState.context = { prefixes: new Map() };

    const ref = makeRef({
      investigation: { hasAppliedConcept: [country, study] },
    });
    render(
      <ResultRow
        communitySlug="hpv" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
        reference={ref}
        findingsAndEstimates={false}
        pillExcludedSchemes={["https://vocab.aliveevidence.org/hpv/Country"]}
      />,
    );
    expect(screen.queryByText("Cohort study")).not.toBeNull();
    expect(screen.queryByText("Nigeria")).toBeNull();
  });

  describe("opening the record", () => {
    test("leaves the search to return to in the record's history.state", () => {
      const searchState = { backToVisualise: "/esea/visualise?row=a" };
      history.replaceState(searchState, "", "/esea?q=phonics&page=2");
      render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);

      fireEvent.click(screen.getByRole("link", { name: /on phonics instruction/i }));

      expect(location.pathname).toBe(`/esea/references/${REF_ID}`);
      expect(backToSearchFromState(history.state)).toEqual({
        url: "/esea?q=phonics&page=2",
        state: searchState,
      });
    });

    test.each([
      ["a modified click", { metaKey: true }],
      ["a non-primary button", { button: 1 }],
    ])("leaves %s to the browser", (_label, init) => {
      history.replaceState(null, "", "/esea");
      render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);
      const pushState = vi.spyOn(history, "pushState");

      fireEvent.click(screen.getByRole("link", { name: /on phonics instruction/i }), init);

      expect(pushState).not.toHaveBeenCalled();
      pushState.mockRestore();
    });
  });

  describe("selection", () => {
    test("no checkbox unless selectable", () => {
      render(<ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} />);
      expect(screen.queryByRole("checkbox")).toBeNull();
    });

    test("checkbox toggles selection and does not sit inside the row link", () => {
      const onToggle = vi.fn();
      render(
        <ResultRow
          communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
          reference={makeRef()}
          selectable
          onToggle={onToggle}
        />,
      );
      const box = screen.getByRole("checkbox", { name: /select on phonics/i });
      fireEvent.click(box);
      expect(onToggle).toHaveBeenCalledOnce();
      // The checkbox is a sibling of the row link, not nested in it, so a tick
      // can't also trigger navigation.
      const rowLink = screen.getByRole("link", { name: /on phonics instruction/i });
      expect(rowLink).not.toContainElement(box);
    });

    test("clicking the gutter around the checkbox toggles selection", () => {
      const onToggle = vi.fn();
      render(
        <ResultRow
          communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
          reference={makeRef()}
          selectable
          onToggle={onToggle}
        />,
      );
      const box = screen.getByRole("checkbox", { name: /select on phonics/i });
      fireEvent.click(box.closest("label")!);
      expect(onToggle).toHaveBeenCalledOnce();
    });

    test("reflects selected state on the checkbox and the row", () => {
      const { container } = render(
        <ResultRow communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL} reference={makeRef()} selectable selected />,
      );
      expect(
        screen.getByRole("checkbox", { name: /deselect on phonics/i }),
      ).toBeChecked();
      expect(container.querySelector(".result-row")).toHaveClass("is-selected");
    });
  });

  describe("coder attribution follows the coding lineage", () => {
    // Both patterns, so a wrong answer renders a different institution rather
    // than nothing — the failure this guards against is misattribution.
    const CODING_BOTH = rawSourcePatterns([
      [/(^|[^a-z])eef([^a-z]|$)/, "EEF"],
      [/(^|[^a-z])wwhge([^a-z]|$)/, "WWHGE"],
    ]);
    const DUP_REF = "dup-ref-1";

    test("credits the coder the linked data derives from, not the newest raw", () => {
      const ref = makeRef({
        enhancements: [
          rawEnh(DUP_REF, { id: "raw-eef", source: "eef-eppi-review" }),
          rawEnh(REF_ID, {
            id: "raw-wwhge",
            source: "ad_hoc_ingestors.wwhge_ingestor@1.0",
          }),
          linkedDataEnh(REF_ID, { derivedFrom: ["raw-eef"] }),
        ],
      });
      render(
        <ResultRow
          communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
          reference={ref}
          codingInstitution={CODING_BOTH}
        />,
      );
      expect(screen.getByTestId("coder-text")).toHaveTextContent("EEF");
    });

    test("falls back to the latest raw when there is no linked data", () => {
      const ref = makeRef({
        enhancements: [
          rawEnh(REF_ID, {
            id: "raw-wwhge",
            source: "ad_hoc_ingestors.wwhge_ingestor@1.0",
          }),
        ],
      });
      render(
        <ResultRow
          communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
          reference={ref}
          codingInstitution={CODING_BOTH}
        />,
      );
      expect(screen.getByTestId("coder-text")).toHaveTextContent("WWHGE");
    });

    test("falls back to the latest raw when the lineage cannot be resolved", () => {
      const ref = makeRef({
        enhancements: [
          rawEnh(REF_ID, {
            id: "raw-wwhge",
            source: "ad_hoc_ingestors.wwhge_ingestor@1.0",
          }),
          linkedDataEnh(REF_ID, { derivedFrom: null }),
        ],
      });
      render(
        <ResultRow
          communitySlug="esea" vocabularyIds={VOCABULARY_IDS} vocabularyUrl={VOCABULARY_URL}
          reference={ref}
          codingInstitution={CODING_BOTH}
        />,
      );
      expect(screen.getByTestId("coder-text")).toHaveTextContent("WWHGE");
    });
  });
});
