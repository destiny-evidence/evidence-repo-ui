import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/preact";
import { RefineButton } from "@/components/search/RefineButton";

describe("RefineButton", () => {
  test("renders the Refine label", () => {
    render(<RefineButton count={0} onClick={() => {}} />);
    expect(screen.getByRole("button", { name: /Refine/ })).toBeDefined();
  });

  test("no badge node when count is zero", () => {
    const { container } = render(<RefineButton count={0} onClick={() => {}} />);
    expect(container.querySelector(".refine-btn__count")).toBeNull();
  });

  test("renders a badge with the count when greater than zero", () => {
    const { container } = render(<RefineButton count={3} onClick={() => {}} />);
    const badge = container.querySelector(".refine-btn__count");
    expect(badge?.textContent).toBe("3");
  });

  test("clicking fires onClick when enabled", () => {
    const onClick = vi.fn();
    render(<RefineButton count={0} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: /Refine/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test("a disabled button stays focusable, marked aria-disabled, and ignores clicks", () => {
    const onClick = vi.fn();
    render(<RefineButton count={0} disabled onClick={onClick} />);
    const btn = screen.getByRole("button", { name: /Refine/ });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  test("keyboard focus shows the reason, which stays while the pointer comes and goes", () => {
    const { container } = render(
      <RefineButton
        count={0}
        disabled
        disabledReason="Loading filters…"
        onClick={() => {}}
      />,
    );
    const btn = screen.getByRole("button", { name: "Refine" });
    vi.spyOn(btn, "matches").mockReturnValue(true);
    fireEvent.focus(btn);
    const bubble = () => document.querySelector(".tooltip__bubble");
    expect(bubble()).toHaveTextContent("Loading filters…");

    const trigger = container.querySelector(".tooltip")!;
    fireEvent.mouseEnter(trigger);
    fireEvent.mouseLeave(trigger);
    expect(bubble()).toHaveTextContent("Loading filters…");
  });

  test("a disabled button's reason is its accessible description", () => {
    render(
      <RefineButton
        count={0}
        disabled
        disabledReason="Loading filters…"
        onClick={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Refine" }),
    ).toHaveAccessibleDescription("Loading filters…");
  });

  test("no Tooltip wrapper or description when enabled, even if reason is provided", () => {
    const { container } = render(
      <RefineButton
        count={0}
        disabledReason="should be ignored"
        onClick={() => {}}
      />,
    );
    expect(container.querySelector(".tooltip")).toBeNull();
    expect(screen.getByRole("button", { name: "Refine" })).not.toHaveAttribute("aria-describedby");
  });

  test("no Tooltip wrapper when disabled without a reason", () => {
    const { container } = render(
      <RefineButton count={0} disabled onClick={() => {}} />,
    );
    expect(container.querySelector(".tooltip")).toBeNull();
  });
});
