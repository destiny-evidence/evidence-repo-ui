import { describe, test, expect, vi } from "vitest";
import { act, render, fireEvent, screen } from "@testing-library/preact";
import { Tooltip } from "@/components/common/Tooltip";

describe("Tooltip", () => {
  test("wraps children in a span with data-tooltip when text is set", () => {
    const { container } = render(
      <Tooltip text="hello">
        <button type="button">click</button>
      </Tooltip>,
    );
    const wrap = container.querySelector(".tooltip");
    expect(wrap).not.toBeNull();
    expect(wrap?.getAttribute("data-tooltip")).toBe("hello");
    expect(wrap?.querySelector("button")?.textContent).toBe("click");
  });

  test("renders children unwrapped when text is undefined", () => {
    const { container } = render(
      <Tooltip text={undefined}>
        <button type="button">click</button>
      </Tooltip>,
    );
    expect(container.querySelector(".tooltip")).toBeNull();
    expect(container.querySelector("button")?.textContent).toBe("click");
  });

  test("renders children unwrapped when text is an empty string", () => {
    const { container } = render(
      <Tooltip text="">
        <span>x</span>
      </Tooltip>,
    );
    expect(container.querySelector(".tooltip")).toBeNull();
  });

  test("shows the bubble on hover and removes it on leave", () => {
    const { container } = render(
      <Tooltip text="bubble text">
        <button type="button">click</button>
      </Tooltip>,
    );
    const wrap = container.querySelector(".tooltip")!;

    fireEvent.mouseEnter(wrap);
    expect(screen.getByText("bubble text")).toBeInTheDocument();

    fireEvent.mouseLeave(wrap);
    expect(screen.queryByText("bubble text")).not.toBeInTheDocument();
  });

  test("shows the bubble when the trigger is focused and hides it on blur", () => {
    render(
      <Tooltip text="focus text">
        <button type="button">click</button>
      </Tooltip>,
    );
    const button = screen.getByRole("button");

    fireEvent.focus(button);
    expect(screen.getByText("focus text")).toBeInTheDocument();

    fireEvent.blur(button);
    expect(screen.queryByText("focus text")).not.toBeInTheDocument();
  });

  test("Escape hides a hovered bubble, and that Escape goes no further", () => {
    const { container } = render(
      <Tooltip text="bubble text">
        <button type="button">click</button>
      </Tooltip>,
    );
    fireEvent.mouseEnter(container.querySelector(".tooltip")!);
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(false);
    expect(screen.queryByText("bubble text")).not.toBeInTheDocument();
  });

  test("Escape hides a bubble opened by focus, leaving focus where it is", () => {
    render(
      <Tooltip text="focus text">
        <button type="button">click</button>
      </Tooltip>,
    );
    const button = screen.getByRole("button");
    act(() => button.focus());
    expect(fireEvent.keyDown(button, { key: "Escape" })).toBe(false);
    expect(screen.queryByText("focus text")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(button);
  });

  test("a hovered bubble stays when the focused control has already handled Escape", () => {
    render(
      <>
        <input aria-label="field" onKeyDown={(e) => e.key === "Escape" && e.preventDefault()} />
        <Tooltip text="bubble text">
          <span>t</span>
        </Tooltip>
      </>,
    );
    fireEvent.mouseEnter(document.querySelector(".tooltip")!);
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "Escape" });
    expect(screen.getByText("bubble text")).toBeInTheDocument();
  });

  test("one Escape closes a bubble that is both held open and hovered", () => {
    const { container } = render(
      <Tooltip text="held" open>
        <button type="button">click</button>
      </Tooltip>,
    );
    fireEvent.mouseEnter(container.querySelector(".tooltip")!);
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(false);
    expect(screen.queryByText("held")).not.toBeInTheDocument();
  });

  test("a dismissed bubble shows again on the next hover", () => {
    const { container } = render(
      <Tooltip text="bubble text">
        <button type="button">click</button>
      </Tooltip>,
    );
    const wrap = container.querySelector(".tooltip")!;
    fireEvent.mouseEnter(wrap);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.mouseLeave(wrap);
    fireEvent.mouseEnter(wrap);
    expect(screen.getByText("bubble text")).toBeInTheDocument();
  });

  test("Escape isn't intercepted while no bubble shows", () => {
    render(
      <Tooltip text="bubble text">
        <button type="button">click</button>
      </Tooltip>,
    );
    expect(fireEvent.keyDown(document, { key: "Escape" })).toBe(true);
  });

  test("clicking the bubble doesn't tick or press the label or button around it", () => {
    const onClick = vi.fn();
    render(
      <>
        <label>
          <input type="checkbox" aria-label="tick" />
          <Tooltip text="in a label" open>
            <span>a</span>
          </Tooltip>
        </label>
        <button type="button" onClick={onClick}>
          <Tooltip text="in a button" open>
            <span>b</span>
          </Tooltip>
        </button>
      </>,
    );
    fireEvent.click(screen.getByText("in a label"));
    fireEvent.click(screen.getByText("in a button"));
    expect(screen.getByLabelText("tick")).not.toBeChecked();
    expect(onClick).not.toHaveBeenCalled();
  });

  test("shows the bubble while open is set, without hover or focus", () => {
    const { rerender } = render(
      <Tooltip text="forced" open>
        <span>x</span>
      </Tooltip>,
    );
    expect(screen.getByText("forced")).toBeInTheDocument();

    rerender(
      <Tooltip text="forced" open={false}>
        <span>x</span>
      </Tooltip>,
    );
    expect(screen.queryByText("forced")).not.toBeInTheDocument();
  });
});
