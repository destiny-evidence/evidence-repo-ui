import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/preact";
import { App } from "@/App";
import type { SearchResult } from "@/types/models";
import { makeReference, makeVocabResult } from "../fixtures";

vi.mock("@/services/apiClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/apiClient")>();
  return {
    ...actual,
    searchReferences: vi.fn(),
    requestReferenceExport: vi.fn(),
    getReferenceExport: vi.fn(),
  };
});
vi.mock("@/hooks/useVocabulary", () => ({ useVocabulary: vi.fn() }));
vi.mock("@/services/export/export", () => ({
  exportReferencesToExcel: vi.fn().mockResolvedValue(undefined),
}));
// Force the selection gate on so this test doesn't depend on the community's
// consumer flags.
vi.mock("@/components/search/selectionEnabled", () => ({
  selectionEnabled: () => true,
}));
vi.mock("@/services/export/risExport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/export/risExport")>()),
  downloadReferenceListPdf: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/ai-summary/aiSummariesEnabled", () => ({
  aiSummariesEnabled: () => true,
}));
vi.mock("@/services/summariserClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/summariserClient")>()),
  requestSummary: vi.fn(() => new Promise(() => {})),
}));
// Records what each summary is generated with; the real hook still runs.
const generateInputs = vi.hoisted(() => [] as AiSummaryInput[]);
vi.mock("@/hooks/useAiSummary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useAiSummary")>();
  return {
    ...actual,
    useAiSummary: () => {
      const ai = actual.useAiSummary();
      return {
        ...ai,
        generate: (input: AiSummaryInput) => {
          generateInputs.push(input);
          ai.generate(input);
        },
      };
    },
  };
});

import {
  searchReferences,
  requestReferenceExport,
  getReferenceExport,
} from "@/services/apiClient";
import { useVocabulary } from "@/hooks/useVocabulary";
import { downloadReferenceListPdf } from "@/services/export/risExport";
import type { AiSummaryInput } from "@/hooks/useAiSummary";

const mockSearch = vi.mocked(searchReferences);
const mockRefExport = vi.mocked(requestReferenceExport);
const mockRefGet = vi.mocked(getReferenceExport);
const mockVocab = vi.mocked(useVocabulary);

const PAGE_SIZE = 20;
const TOTAL = 40;

function pageResult(page: number): SearchResult {
  const refs = Array.from({ length: PAGE_SIZE }, (_, i) =>
    makeReference({ id: `p${page}-r${i}`, bibliographic: { title: `p${page}-r${i}` } }),
  );
  return {
    total: { count: TOTAL, is_lower_bound: false },
    page: { count: PAGE_SIZE, number: page },
    references: refs,
  };
}

beforeEach(() => {
  mockVocab.mockReturnValue(makeVocabResult());
  mockSearch.mockImplementation((_q, filters) =>
    Promise.resolve(pageResult(filters?.page ?? 1)),
  );
  history.pushState({}, "", "/hpv?q=hpv");
});

async function gotoPage(n: number) {
  // Pagination renders above and below the table; either navigates.
  fireEvent.click(screen.getAllByRole("button", { name: `Page ${n}` })[0]);
  await waitFor(() =>
    expect(screen.getByRole("checkbox", { name: new RegExp(`p${n}-r0$`) })).toBeInTheDocument(),
  );
}

describe("cross-page selection persistence", () => {
  test("a row deselected after 'select all' stays deselected on return", async () => {
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: /p1-r0$/ })).toBeInTheDocument(),
    );

    // Select every match via the top-left checkbox.
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all references" }));
    expect(screen.getByText("All 40 selected")).toBeInTheDocument();

    // On page 2, deselect a single row.
    await gotoPage(2);
    expect(screen.getByRole("checkbox", { name: "Deselect p2-r0" })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Deselect p2-r0" }));
    expect(screen.getByRole("checkbox", { name: "Select p2-r0" })).not.toBeChecked();

    // Away to page 1 and back to page 2 — the deselection must survive.
    await gotoPage(1);
    await gotoPage(2);
    expect(screen.getByRole("checkbox", { name: "Select p2-r0" })).not.toBeChecked();
  });

  test("re-sorting keeps the selection", async () => {
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: /p1-r0$/ })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all references" }));
    expect(screen.getByText("All 40 selected")).toBeInTheDocument();

    // Changing sort re-navigates but keeps the same result set — selection stays.
    fireEvent.change(screen.getByRole("combobox", { name: "Sort results" }), {
      target: { value: "newest" },
    });
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: /p1-r0$/ })).toBeInTheDocument(),
    );
    expect(screen.getByText("All 40 selected")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Deselect p1-r0" })).toBeChecked();
  });

  test("master checkbox reads checked once every row is ticked individually", async () => {
    // A single page holding the whole result set.
    const refs = ["a", "b", "c"].map((id) =>
      makeReference({ id, bibliographic: { title: id } }),
    );
    mockSearch.mockResolvedValue({
      total: { count: 3, is_lower_bound: false },
      page: { count: 3, number: 1 },
      references: refs,
    });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    const master = () => screen.getByRole("checkbox", { name: /(Select|Deselect) all references/ }) as HTMLInputElement;
    expect(master().indeterminate).toBe(false);
    expect(master()).not.toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select a" }));
    expect(master().indeterminate).toBe(true); // partial

    fireEvent.click(screen.getByRole("checkbox", { name: "Select b" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select c" }));

    // Every row selected individually — master is checked, not indeterminate.
    expect(master()).toBeChecked();
    expect(master().indeterminate).toBe(false);
    expect(screen.getByText("All 3 selected")).toBeInTheDocument();
  });
});

describe("exporting the selection", () => {
  beforeEach(() => {
    mockSearch.mockResolvedValue({
      total: { count: 3, is_lower_bound: false },
      page: { count: 3, number: 1 },
      references: ["a", "b", "c"].map((id) =>
        makeReference({ id, bibliographic: { title: id } }),
      ),
    });
    mockRefExport.mockResolvedValue({ id: "job", status: "pending" });
    mockRefGet.mockResolvedValue({
      id: "job",
      status: "completed",
      result_url: "https://blob/result.jsonl",
    });
  });

  test("'Selected' export POSTs exactly the ticked ids to the reference export", async () => {
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select a" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select b" }));

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));
    const panel = screen.getByRole("group", { name: /export options/i });
    // Defaults to "Selected" since a selection exists.
    expect(within(panel).getByRole("radio", { name: /selected \(2\)/i })).toBeChecked();
    fireEvent.click(within(panel).getByRole("button", { name: /^export$/i }));

    await waitFor(() =>
      expect(mockRefExport).toHaveBeenCalledWith(["a", "b"], "jsonl"),
    );
  });

  test("'Selected' is disabled with nothing ticked; export falls back to all results", async () => {
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));
    const panel = screen.getByRole("group", { name: /export options/i });
    expect(within(panel).getByRole("radio", { name: /selected \(0\)/i })).toBeDisabled();
    expect(within(panel).getByRole("radio", { name: /all results/i })).toBeChecked();
  });

  test("select-all over an exact total past the cap leaves export disabled", async () => {
    // An exact count over the cap: neither "all results" nor the selection
    // fits the export limit, so the trigger stays disabled.
    mockSearch.mockResolvedValue({
      total: { count: 25000, is_lower_bound: false },
      page: { count: 3, number: 1 },
      references: ["a", "b", "c"].map((id) =>
        makeReference({ id, bibliographic: { title: id } }),
      ),
    });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all references" }));

    const trigger = screen.getByRole("button", { name: /^export$/i });
    expect(trigger).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(trigger);
    expect(screen.queryByRole("group", { name: /export options/i })).toBeNull();
  });

  test("select-all minus a few leaves export disabled when the total is past the window", async () => {
    // Exclusions come off the total, so a set one past the window yields a
    // count that fits the export limit but cannot be enumerated to export.
    mockSearch.mockResolvedValue({
      total: { count: 10001, is_lower_bound: false },
      page: { count: 3, number: 1, max_result_window: 10000 },
      references: ["a", "b", "c"].map((id) =>
        makeReference({ id, bibliographic: { title: id } }),
      ),
    });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all references" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Deselect a" }));

    expect(screen.getByText("10,000 selected")).toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: /^export$/i });
    expect(trigger).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(trigger);
    expect(screen.queryByRole("group", { name: /export options/i })).toBeNull();
  });

  test("the blocked selection scope cites reach, not the export limit", async () => {
    // Reachable only where the window is tighter than the export limit, which
    // is why the two rules stay separate.
    mockSearch.mockResolvedValue({
      total: { count: 5000, is_lower_bound: false },
      page: { count: 3, number: 1, max_result_window: 2000 },
      references: ["a", "b", "c"].map((id) =>
        makeReference({ id, bibliographic: { title: id } }),
      ),
    });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all references" }));
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));

    const panel = screen.getByRole("group", { name: /export options/i });
    expect(within(panel).getByText(/2,000 or fewer matches/i)).toBeInTheDocument();
    expect(within(panel).queryByText(/export limit/i)).toBeNull();
  });

  test("select-all over a lower-bound total leaves export disabled (neither scope is enumerable)", async () => {
    // A lower-bound total (a search timeout): the full set isn't enumerable,
    // so the trigger stays disabled rather than exporting a truncated set.
    mockSearch.mockResolvedValue({
      total: { count: 10000, is_lower_bound: true },
      page: { count: 3, number: 1 },
      references: ["a", "b", "c"].map((id) =>
        makeReference({ id, bibliographic: { title: id } }),
      ),
    });
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Select a" })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all references" }));

    const trigger = screen.getByRole("button", { name: /^export$/i });
    expect(trigger).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(trigger);
    expect(screen.queryByRole("group", { name: /export options/i })).toBeNull();
  });
});

describe("the PDF header's link back to the search, for a selection", () => {
  beforeEach(() => {
    mockSearch.mockResolvedValue({
      total: { count: 3, is_lower_bound: false },
      page: { count: 3, number: 1 },
      references: ["a", "b", "c"].map((id) =>
        makeReference({ id, bibliographic: { title: id } }),
      ),
    });
    const done = { id: "job", status: "completed" as const, result_url: "https://blob/result.ris" };
    mockRefExport.mockResolvedValue(done);
    mockRefGet.mockResolvedValue(done);
    vi.mocked(downloadReferenceListPdf).mockClear();
    generateInputs.length = 0;
  });

  async function tickA() {
    render(<App />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select a" }));
  }

  async function exportReferenceList() {
    fireEvent.click(screen.getByRole("button", { name: /^export$/i }));
    const panel = screen.getByRole("group", { name: /export options/i });
    fireEvent.click(within(panel).getByRole("radio", { name: /reference list/i }));
    fireEvent.click(within(panel).getByRole("button", { name: /^export$/i }));
    await waitFor(() => expect(downloadReferenceListPdf).toHaveBeenCalledTimes(1));
    return vi.mocked(downloadReferenceListPdf).mock.calls[0][2];
  }

  test("reference list from a selection within a search", async () => {
    await tickA();
    const meta = await exportReferenceList();
    expect(meta.selection).toBe(true);
    expect(meta.originUrl).toContain("q=hpv");
  });

  test("reference list from a selection while browsing has no link", async () => {
    history.pushState({}, "", "/hpv");
    await tickA();
    const meta = await exportReferenceList();
    expect(meta.originUrl).toBeNull();
  });

  test("summary of a selection within a search", async () => {
    await tickA();
    fireEvent.click(screen.getByRole("button", { name: /generate ai summary/i }));
    expect(generateInputs).toHaveLength(1);
    expect(generateInputs[0].context.selection).toBe(true);
    expect(generateInputs[0].originUrl).toContain("q=hpv");
  });
});
