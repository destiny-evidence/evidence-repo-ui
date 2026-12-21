import { API_BASE } from "@/config";
import { keycloak } from "@/auth/keycloak";

export const MAINTENANCE_EVENT = "repositorymaintenance";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  endpoint: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const { method = "GET", body, signal } = options;

  try {
    await keycloak.updateToken(30);
  } catch {
    await keycloak.login();
    throw new Error("Session expired; redirecting to sign in.");
  }

  const headers: Record<string, string> = {};
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  if (keycloak.token) {
    headers["Authorization"] = `Bearer ${keycloak.token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    // The API's own 503s are retryable errors; only the maintenance page marks its responses.
    if (response.status === 503 && error.maintenance === true) {
      window.dispatchEvent(new Event(MAINTENANCE_EVENT));
    }
    throw new ApiError(
      response.status,
      error.detail || `Request failed: ${response.status}`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

export const api = {
  get: <T>(endpoint: string, signal?: AbortSignal) =>
    request<T>(endpoint, { signal }),
  post: <T>(endpoint: string, body: unknown) =>
    request<T>(endpoint, { method: "POST", body }),
  put: <T>(endpoint: string, body: unknown) =>
    request<T>(endpoint, { method: "PUT", body }),
  delete: (endpoint: string) => request<void>(endpoint, { method: "DELETE" }),
};
