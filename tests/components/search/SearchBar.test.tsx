import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/preact";

// SEARCH_HELP_URL is read at module load, so the URL has to be in place before
// SearchBar is imported.
vi.mock("@/config", () => ({
  SEARCH_HELP_URL: "https://docs.google.com/document/d/search-help/preview",
}));

import { SearchBar } from "@/components/search/SearchBar";

function renderBar(overrides: Partial<Parameters<typeof SearchBar>[0]> = {}) {
  const props = {
    draftQ: "",
    onDraftQChange: vi.fn(),
    onSubmit: vi.fn(),
    issue: null,
    announceIssue: true,
    onBlur: vi.fn(),
    ...overrides,
  };
  const { rerender } = render(<SearchBar {...props} />);
  return { ...props, rerender };
}

describe("SearchBar", () => {
  test("renders the draft query value from props", () => {
    renderBar({ draftQ: "phonics" });
    expect(screen.getByRole("searchbox")).toHaveValue("phonics");
  });

  test("typing in the query field calls onDraftQChange", () => {
    const props = renderBar();
    fireEvent.input(screen.getByRole("searchbox"), { target: { value: "phonics" } });
    expect(props.onDraftQChange).toHaveBeenCalledWith("phonics");
  });

  test("submit button calls onSubmit", () => {
    const props = renderBar({ draftQ: "phonics" });
    fireEvent.click(screen.getByRole("button", { name: /search/i }));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  test("submitting the form (Enter) calls onSubmit exactly once", () => {
    const onSubmit = vi.fn();
    renderBar({ onSubmit });
    fireEvent.submit(document.querySelector("form")!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test("while disabled the box stays enabled but read-only, and Search is disabled", () => {
    renderBar({ disabled: true });
    const field = screen.getByRole("searchbox");
    expect(field).not.toBeDisabled();
    expect(field).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: /search/i })).toBeDisabled();
  });

  test("shows the boolean-operator hint", () => {
    renderBar();
    expect(screen.getByText(/Boolean operators can be used to search/)).toBeVisible();
  });

  test("the query input is described by the hint", () => {
    renderBar();
    const hintId = screen.getByRole("searchbox").getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    const description = document.getElementById(hintId!);
    expect(description).toHaveTextContent(/Boolean operators can be used to search/);
    // A screen reader shouldn't read out "Learn more" as part of the field's description.
    expect(description).not.toHaveTextContent(/Learn more about search/);
  });

  test("the hint's link is in the tab order after the search button", () => {
    renderBar();
    const focusable = Array.from(
      document.querySelectorAll<HTMLElement>("input, button, a[href]"),
    );
    expect(focusable.map((el) => el.tagName)).toEqual(["INPUT", "BUTTON", "A"]);
  });

  test("the hint links out to the search help doc", () => {
    renderBar();
    const link = screen.getByRole("link", { name: /learn more/i });
    expect(link.getAttribute("href")).toContain("docs.google.com");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  describe("query issue note", () => {
    const issue = { title: "Title text", body: "Body text" };

    test("an issue shows the note and marks the field invalid, described by hint and note", () => {
      renderBar({ issue });
      const field = screen.getByRole("searchbox");
      expect(field).toBeInvalid();
      const [hintId, noteId] = field.getAttribute("aria-describedby")!.split(" ");
      expect(document.getElementById(hintId)).toHaveTextContent(/Boolean operators/);
      const note = document.getElementById(noteId)!;
      expect(note).toHaveTextContent("Title text");
      expect(note).toHaveTextContent("Body text");
      // It changes with each edit, so only the separate status region may announce it.
      expect(note.closest("[aria-live], [role=alert], [role=status]")).toBeNull();
    });

    test("the note is announced once focus leaves the field, never while typing", () => {
      const { rerender, ...props } = renderBar();
      const field = screen.getByRole("searchbox");
      const region = screen.getByRole("status");
      fireEvent.focus(field);
      rerender(<SearchBar {...props} issue={issue} />);
      expect(region).toBeEmptyDOMElement();
      fireEvent.blur(field);
      expect(region).toHaveTextContent("Title text. Body text");
    });

    test("leaving the box with a pointer press reports the blur once the press ends", () => {
      const props = renderBar();
      vi.useFakeTimers();
      // This jsdom has no PointerEvent, and fireEvent.pointerDown dispatches nothing without it.
      fireEvent(document.body, new Event("pointerdown", { bubbles: true }));
      fireEvent.blur(screen.getByRole("searchbox"));
      expect(props.onBlur).not.toHaveBeenCalled();
      fireEvent(document.body, new Event("pointerup", { bubbles: true }));
      vi.runAllTimers();
      expect(props.onBlur).toHaveBeenCalledTimes(1);
      fireEvent.blur(screen.getByRole("searchbox"));
      expect(props.onBlur).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    test("a press the browser cancels, as when a touch turns into a scroll, ends like a release", () => {
      const props = renderBar();
      vi.useFakeTimers();
      fireEvent(document.body, new Event("pointerdown", { bubbles: true }));
      fireEvent.blur(screen.getByRole("searchbox"));
      fireEvent(document.body, new Event("pointercancel", { bubbles: true }));
      vi.runAllTimers();
      expect(props.onBlur).toHaveBeenCalledTimes(1);
      fireEvent.blur(screen.getByRole("searchbox"));
      expect(props.onBlur).toHaveBeenCalledTimes(2);
      fireEvent(document.body, new Event("pointerup", { bubbles: true }));
      vi.runAllTimers();
      expect(props.onBlur).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    test("a note without a body is read as its title alone", () => {
      renderBar({ issue: { title: "Title text" } });
      expect(screen.getByRole("status").textContent).toBe("Title text");
    });

    test("an issue never stops a search", () => {
      const props = renderBar({ issue });
      fireEvent.click(screen.getByRole("button", { name: /search/i }));
      expect(props.onSubmit).toHaveBeenCalledTimes(1);
    });

    test("without an issue the field is valid", () => {
      renderBar();
      expect(screen.getByRole("searchbox")).not.toBeInvalid();
    });
  });
});
