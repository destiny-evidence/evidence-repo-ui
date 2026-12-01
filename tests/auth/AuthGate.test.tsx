import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/preact";
import { AuthError, Landing, Loading } from "@/auth/AuthGate";
import { login, register } from "@/auth/keycloak";
import { CommunityProvider } from "@/community/CommunityContext";

function renderLanding(path: string) {
  history.replaceState(null, "", path);
  render(
    <CommunityProvider>
      <Landing />
    </CommunityProvider>,
  );
}

describe("AuthGate", () => {
  test("Loading shows an animated spinner", () => {
    const { container } = render(<Loading />);
    expect(container.querySelector(".spinner")).toBeInTheDocument();
  });

  describe("Landing", () => {
    beforeEach(() => {
      vi.mocked(login).mockClear();
      vi.mocked(register).mockClear();
    });

    test("Sign in triggers keycloak login", () => {
      renderLanding("/hpv");
      screen.getByRole("button", { name: "Sign in" }).click();
      expect(login).toHaveBeenCalledOnce();
      expect(register).not.toHaveBeenCalled();
    });

    test("Create account triggers keycloak registration", () => {
      renderLanding("/hpv");
      screen.getByRole("button", { name: "Create account" }).click();
      expect(register).toHaveBeenCalledOnce();
      expect(login).not.toHaveBeenCalled();
    });

    test("shows the community's logo where it has one", () => {
      renderLanding("/destiny");
      expect(screen.getByRole("img", { name: "DESTINY" })).toBeInTheDocument();
    });

    test("shows no logo or name for a community without a logo", () => {
      renderLanding("/hpv");
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(screen.queryByText("HPV Vaccine Delivery")).not.toBeInTheDocument();
    });
  });

  test("AuthError shows the failure message and a retry button", () => {
    render(<AuthError />);
    expect(screen.getByText("Unable to sign in.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  test("AuthError retry button reloads the page", () => {
    const reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload },
    });
    render(<AuthError />);
    screen.getByRole("button", { name: "Try again" }).click();
    expect(reload).toHaveBeenCalled();
  });
});
