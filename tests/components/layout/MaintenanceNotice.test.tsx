import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/preact";
import { MaintenanceNotice } from "@/components/layout/MaintenanceNotice";

describe("MaintenanceNotice", () => {
  test("moves focus to its heading so the change is announced", () => {
    render(<MaintenanceNotice />);
    expect(
      screen.getByRole("heading", { name: /scheduled maintenance/ }),
    ).toHaveFocus();
  });

  test("the Try again button reloads the page", () => {
    const original = window.location;
    const reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, reload },
    });
    try {
      render(<MaintenanceNotice />);
      screen.getByRole("button", { name: "Try again" }).click();
      expect(reload).toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: original,
      });
    }
  });
});
