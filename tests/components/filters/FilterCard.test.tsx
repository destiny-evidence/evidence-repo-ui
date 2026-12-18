import { describe, test, expect, vi } from "vitest";
import type { ComponentProps } from "preact";
import { useState } from "preact/hooks";
import { render, screen, fireEvent, within } from "@testing-library/preact";
import { FilterCard } from "@/components/filters/FilterCard";

// Stands in for FilterCardList, which owns each card's open state in the app.
function Card(
  props: Omit<ComponentProps<typeof FilterCard>, "expanded" | "onToggle">,
) {
  const [expanded, setExpanded] = useState(false);
  return (
    <FilterCard
      {...props}
      expanded={expanded}
      onToggle={() => setExpanded((open) => !open)}
    />
  );
}

describe("FilterCard", () => {
  test("renders the title", () => {
    render(
      <Card title="Document type">
        <div>child</div>
      </Card>,
    );
    expect(screen.getByText("Document type")).toBeDefined();
  });

  test("starts collapsed with the panel hidden", () => {
    const { container } = render(
      <Card title="Document type">
        <div>child</div>
      </Card>,
    );
    const button = screen.getByRole("button", { name: /Document type/ });
    const panel = container.querySelector<HTMLElement>(".filter-card__panel");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.hidden).toBe(true);
  });

  test("expands on click and reveals children", () => {
    const { container } = render(
      <Card title="Document type">
        <div data-testid="child">child content</div>
      </Card>,
    );
    const button = screen.getByRole("button", { name: /Document type/ });
    fireEvent.click(button);
    const panel = container.querySelector<HTMLElement>(".filter-card__panel");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(panel?.hidden).toBe(false);
    expect(screen.getByTestId("child").textContent).toBe("child content");
  });

  test("collapses again on a second click", () => {
    const { container } = render(
      <Card title="Document type">
        <div>child</div>
      </Card>,
    );
    const button = screen.getByRole("button", { name: /Document type/ });
    fireEvent.click(button);
    fireEvent.click(button);
    const panel = container.querySelector<HTMLElement>(".filter-card__panel");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.hidden).toBe(true);
  });

  test("aria-controls points at a panel that exists in the DOM when collapsed", () => {
    render(
      <Card title="Document type">
        <div>child</div>
      </Card>,
    );
    const button = screen.getByRole("button", { name: /Document type/ });
    const controlsId = button.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)).not.toBeNull();
  });

  test("shows a non-empty summary in the header while collapsed", () => {
    render(
      <Card title="Document type" summary="3 selected">
        <div>child</div>
      </Card>,
    );
    expect(screen.getByText("3 selected")).toBeDefined();
  });

  test("keeps the summary visible when expanded", () => {
    render(
      <Card title="Document type" summary="3 selected">
        <div>child</div>
      </Card>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Document type/ }));
    expect(screen.queryByText("3 selected")).not.toBeNull();
  });

  test("renders no summary node when prop is omitted", () => {
    const { container } = render(
      <Card title="Document type">
        <div>child</div>
      </Card>,
    );
    expect(container.querySelector(".filter-card__summary")).toBeNull();
  });

  test("renders no summary node when prop is an empty string", () => {
    const { container } = render(
      <Card title="Document type" summary="">
        <div>child</div>
      </Card>,
    );
    expect(container.querySelector(".filter-card__summary")).toBeNull();
  });

  test("wraps the title in a tooltip when titleTooltip is given", () => {
    render(
      <Card title="Document type" titleTooltip="Types of publications.">
        <div>child</div>
      </Card>,
    );
    const tooltip = screen.getByText("Document type").closest("[data-tooltip]");
    expect(tooltip?.getAttribute("data-tooltip")).toBe("Types of publications.");
  });

  test("shows the title tooltip when the header gets keyboard focus", () => {
    render(
      <Card title="Document type" titleTooltip="Types of publications.">
        <div>child</div>
      </Card>,
    );
    const header = screen.getByRole("button", { name: /Document type/ });
    vi.spyOn(header, "matches").mockReturnValue(true);
    fireEvent.focus(header);
    expect(document.querySelector(".tooltip__bubble")).toHaveTextContent("Types of publications.");
  });

  test("its options form a group named after the card's title", () => {
    render(
      <Card title="Document type" summary="2 selected">
        <input type="checkbox" aria-label="Journal Article" />
      </Card>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Document type/ }));
    expect(
      within(screen.getByRole("group", { name: "Document type" })).getByRole("checkbox", {
        name: "Journal Article",
      }),
    ).toBeInTheDocument();
  });

  test("the title tooltip is the header's accessible description", () => {
    render(
      <Card title="Document type" titleTooltip="Types of publications.">
        <div>child</div>
      </Card>,
    );
    expect(
      screen.getByRole("button", { name: /^Document type/ }),
    ).toHaveAccessibleDescription("Types of publications.");
  });

  test("the first Escape hides a keyboard-opened title tooltip, the second is left for the drawer", () => {
    render(
      <Card title="Document type" titleTooltip="Types of publications.">
        <div>child</div>
      </Card>,
    );
    const header = screen.getByRole("button", { name: /Document type/ });
    vi.spyOn(header, "matches").mockReturnValue(true);
    fireEvent.focus(header);
    expect(fireEvent.keyDown(header, { key: "Escape" })).toBe(false);
    expect(document.querySelector(".tooltip__bubble")).toBeNull();
    expect(fireEvent.keyDown(header, { key: "Escape" })).toBe(true);
  });

  test("keeps the title tooltip closed when the header is focused by a click", () => {
    render(
      <Card title="Document type" titleTooltip="Types of publications.">
        <div>child</div>
      </Card>,
    );
    const header = screen.getByRole("button", { name: /Document type/ });
    vi.spyOn(header, "matches").mockReturnValue(false);
    fireEvent.focus(header);
    expect(document.querySelector(".tooltip__bubble")).toBeNull();
  });

  test("renders no tooltip when titleTooltip is omitted", () => {
    const { container } = render(
      <Card title="Document type">
        <div>child</div>
      </Card>,
    );
    expect(container.querySelector(".tooltip")).toBeNull();
  });
});
