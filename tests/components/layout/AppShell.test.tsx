import { describe, test, expect, beforeEach, vi } from "vitest";
import { act, render, screen } from "@testing-library/preact";
import { AppShell } from "@/components/layout/AppShell";
import { AuthProvider } from "@/auth/AuthContext";
import { CommunityProvider } from "@/community/CommunityContext";
import { keycloak } from "@/auth/keycloak";
import { MAINTENANCE_EVENT } from "@/api/client";

function renderShell() {
  return render(
    <AuthProvider>
      <CommunityProvider>
        <AppShell>
          <div>child</div>
        </AppShell>
      </CommunityProvider>
    </AuthProvider>,
  );
}

describe("AppShell header", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/");
  });

  test("renders the username and Sign out button when authenticated", () => {
    renderShell();
    expect(screen.getByText("Test User")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  test("renders the site footer", () => {
    renderShell();
    expect(
      screen.getByRole("link", { name: "Privacy policy" }),
    ).toHaveAttribute("href", "/privacy");
  });

  test("Sign out button calls keycloak.logout", () => {
    renderShell();
    screen.getByRole("button", { name: "Sign out" }).click();
    expect(keycloak.logout).toHaveBeenCalled();
  });

  test("renders the E mark and community name in the brand when on a community route", () => {
    history.replaceState(null, "", "/esea");
    renderShell();
    expect(screen.getByText("E")).toBeInTheDocument();
    expect(screen.getByText("Education")).toBeInTheDocument();
  });

  test("shows a community's logo in place of the E mark, with its name after it for high contrast", () => {
    history.replaceState(null, "", "/destiny");
    renderShell();
    const logo = screen.getByRole("img", { name: "DESTINY" });
    expect(logo.nextElementSibling).toHaveTextContent("DESTINY");
    expect(screen.queryByText("E")).not.toBeInTheDocument();
  });

  test("shows the DESTINY version label under the logo", () => {
    history.replaceState(null, "", "/destiny");
    renderShell();
    expect(screen.getByText("V0.2 (beta)")).toBeInTheDocument();
  });

  test("shows no version label for a community without one", () => {
    history.replaceState(null, "", "/esea");
    renderShell();
    expect(
      screen.getByText("Evidence Repository").parentElement,
    ).toHaveTextContent(/^Evidence Repository\s*Education$/);
  });

  test("omits the community name when not on a community route", () => {
    history.replaceState(null, "", "/");
    renderShell();
    expect(screen.queryByText("Education")).not.toBeInTheDocument();
  });

  test("marks the Visualise tab active on the visualise route", () => {
    history.replaceState(null, "", "/hpv/visualise");
    renderShell();
    expect(
      screen.getByRole("button", { name: "Visualise" }).classList.contains("active"),
    ).toBe(true);
    expect(
      screen.getByRole("link", { name: "Search" }).classList.contains("active"),
    ).toBe(false);
  });
});

describe("AppShell maintenance", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/esea");
  });

  test("replaces the page with a maintenance notice once maintenance is signalled", () => {
    renderShell();
    expect(screen.getByText("child")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /scheduled maintenance/ }),
    ).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event(MAINTENANCE_EVENT));
    });

    expect(
      screen.getByRole("heading", { name: /scheduled maintenance/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("child")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  test("the notice's Try again button reloads the page", () => {
    const original = window.location;
    const reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, reload },
    });
    try {
      renderShell();
      act(() => {
        window.dispatchEvent(new Event(MAINTENANCE_EVENT));
      });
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
