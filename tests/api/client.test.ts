import { describe, test, expect, vi, beforeEach, afterAll } from "vitest";
import { api, MAINTENANCE_EVENT } from "@/api/client";
import { keycloak } from "@/auth/keycloak";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("api client", () => {
  test("refreshes the token before each request", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    await api.get("/v1/ping");
    expect(keycloak.updateToken).toHaveBeenCalledWith(30);
  });

  test("attaches Authorization: Bearer header when token is present", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    await api.get("/v1/ping");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer test-token",
    );
  });

  test("sets Content-Type on requests with a body", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    await api.post("/v1/thing", { hello: "world" });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Authorization"]).toBe("Bearer test-token");
  });

  test("propagates non-OK responses as ApiError", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: "nope" }, 403));
    await expect(api.get("/v1/restricted")).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
    });
  });

  test("signals maintenance when the maintenance page answers", async () => {
    const onMaintenance = vi.fn();
    window.addEventListener(MAINTENANCE_EVENT, onMaintenance);
    fetchMock.mockResolvedValue(
      jsonResponse({ detail: "Down for maintenance.", maintenance: true }, 503),
    );
    await expect(api.get("/v1/references/")).rejects.toMatchObject({
      name: "ApiError",
      status: 503,
    });
    window.removeEventListener(MAINTENANCE_EVENT, onMaintenance);
    expect(onMaintenance).toHaveBeenCalledTimes(1);
  });

  test("doesn't signal maintenance for the API's own 503s", async () => {
    const onMaintenance = vi.fn();
    window.addEventListener(MAINTENANCE_EVENT, onMaintenance);
    fetchMock.mockResolvedValue(
      jsonResponse({ detail: "Could not enqueue export job; please retry." }, 503),
    );
    await expect(api.get("/v1/references/")).rejects.toMatchObject({
      status: 503,
    });
    window.removeEventListener(MAINTENANCE_EVENT, onMaintenance);
    expect(onMaintenance).not.toHaveBeenCalled();
  });

  test("redirects to login when token refresh fails", async () => {
    vi.mocked(keycloak.updateToken).mockRejectedValueOnce(
      new Error("refresh failed"),
    );
    await expect(api.get("/v1/ping")).rejects.toThrow(/Session expired/);
    expect(keycloak.login).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
