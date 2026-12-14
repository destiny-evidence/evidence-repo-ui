import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/preact";
import { MapSourceMenu } from "@/components/visualise/MapSourceMenu";
import { ApiError } from "@/api/client";
import { deferred } from "../../fixtures";

beforeEach(cleanup);

function setup({
  query = "phonics",
  matches = 12,
}: { query?: string; matches?: number } = {}) {
  const props = {
    countMatches: vi.fn().mockResolvedValue(matches),
    onApply: vi.fn(),
  };
  render(
    <MapSourceMenu
      query={query}
      placeholder="Search titles and abstracts"
      countNoun="investigations"
      {...props}
    />,
  );
  return props;
}

const trigger = () => screen.getByRole("button", { expanded: false });
const field = () => screen.getByLabelText("Search to map") as HTMLTextAreaElement;

function typeAndEnter(value: string) {
  fireEvent.input(field(), { target: { value } });
  fireEvent.keyDown(field(), { key: "Enter" });
}

describe("MapSourceMenu", () => {
  test("names the search, or None without one", () => {
    setup();
    expect(trigger()).toHaveTextContent("Search“phonics”");
    cleanup();
    setup({ query: "" });
    expect(trigger()).toHaveTextContent("SearchNone");
  });

  test("Enter applies a query that has matches", async () => {
    const { countMatches, onApply } = setup();
    fireEvent.click(trigger());
    typeAndEnter("  reading camps ");
    await waitFor(() => expect(onApply).toHaveBeenCalledWith("reading camps"));
    expect(countMatches).toHaveBeenCalledWith("reading camps");
  });

  test("refuses a query with no matches", async () => {
    const { onApply } = setup({ matches: 0 });
    fireEvent.click(trigger());
    typeAndEnter("nothing matches this");
    expect(await screen.findByRole("alert")).toHaveTextContent(/no investigations match/i);
    expect(onApply).not.toHaveBeenCalled();
    expect(field()).toBeInTheDocument();
  });

  test("explains a query the search rejects, rather than offering a retry", async () => {
    const { countMatches, onApply } = setup();
    countMatches.mockRejectedValue(new ApiError(400, "Bad Query String"));
    fireEvent.click(trigger());
    typeAndEnter("HIV/AIDS");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      'Slashes can’t be searched. Put "HIV/AIDS" in quotes to search it as one phrase.',
    );
    typeAndEnter("NOT NOT phonics");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Part of this query can’t be searched. Check the operators, brackets and quotes.",
      ),
    );
    expect(onApply).not.toHaveBeenCalled();
  });

  test("a check cancelled by Escape doesn't apply", async () => {
    let resolve!: (count: number) => void;
    const { countMatches, onApply } = setup();
    countMatches.mockReturnValue(new Promise<number>((r) => (resolve = r)));
    fireEvent.click(trigger());
    typeAndEnter("reading");
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.keyDown(document, { key: "Escape" });
    resolve(5);
    await new Promise((r) => setTimeout(r));

    expect(countMatches).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  test("a check overtaken by an edit doesn't apply", async () => {
    let resolveFirst!: (count: number) => void;
    const { countMatches, onApply } = setup();
    countMatches.mockReturnValueOnce(new Promise<number>((r) => (resolveFirst = r)));
    fireEvent.click(trigger());
    typeAndEnter("heat");
    typeAndEnter("drought");
    resolveFirst(5);
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith("drought");
  });

  test("a check still in flight on unmount doesn't apply", async () => {
    let resolve!: (count: number) => void;
    const { countMatches, onApply } = setup();
    countMatches.mockReturnValue(new Promise<number>((r) => (resolve = r)));
    fireEvent.click(trigger());
    typeAndEnter("reading");
    cleanup();
    resolve(5);
    await new Promise((r) => setTimeout(r));
    expect(onApply).not.toHaveBeenCalled();
  });

  test("nothing applies after an edit, even one made as the count settles", async () => {
    let edited = false;
    const appliedAfterEdit: boolean[] = [];
    const { countMatches, onApply } = setup();
    onApply.mockImplementation(() => appliedAfterEdit.push(edited));
    const check = deferred<number>();
    countMatches.mockReturnValue(check.promise);
    fireEvent.click(trigger());
    typeAndEnter("reading");
    void check.promise.then(() => {
      const open = screen.queryByLabelText("Search to map");
      if (open) fireEvent.input(open, { target: { value: "readin" } });
      edited = true;
    });
    check.resolve(7);
    await new Promise((settled) => setTimeout(settled));
    expect(appliedAfterEdit).not.toContain(true);
  });

  test("returns focus to the trigger once applied", async () => {
    const { onApply } = setup();
    fireEvent.click(trigger());
    typeAndEnter("reading");
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    expect(trigger()).toHaveFocus();
  });

  test("Escape discards the edit", () => {
    setup();
    fireEvent.click(trigger());
    fireEvent.input(field(), { target: { value: "draft" } });
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(trigger());
    expect(field().value).toBe("phonics");
  });

  test("Clear empties the field without applying", () => {
    const { onApply } = setup();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(field().value).toBe("");
    expect(onApply).not.toHaveBeenCalled();
  });
});
