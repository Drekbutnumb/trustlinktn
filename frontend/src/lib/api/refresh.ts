/**
 * `POST /auth/refresh` (api map 2.1): the refresh cookie -> a new access token.
 *
 * Kept apart from the typed client on purpose: the client's 401 middleware calls
 * this, so it must not go through that middleware itself. Plain `fetch`, no body,
 * `X-Client-Type: web`, cookie sent by the browser (`credentials: "include"`).
 *
 * - Single-flight: one refresh at a time per tab; concurrent callers share it.
 * - `401 refresh_superseded` (another tab rotated the cookie first): retried once.
 * - Any other 401/403: the session is gone -> the store is marked signed out.
 * - Network failure: throws an ApiError `network_error` (the session is unknown,
 *   not gone: a "services starting" banner, not a sign-in redirect).
 */
import { authStore, type AuthStore } from "@/lib/auth/session";

import { ApiErrorCode, errorFromResponse, toApiError } from "./errors";
import type { components } from "./schema";

export type TokenOut = components["schemas"]["TokenOut"];

export const REFRESH_PATH = "/api/v1/auth/refresh";
export const CLIENT_TYPE_HEADER = "X-Client-Type";
export const CLIENT_TYPE_WEB = "web";

export interface RefreshOptions {
  /** Origin of the API ("" in the browser: same origin through the Next rewrites). */
  baseUrl?: string;
  fetch?: (input: Request) => Promise<Response>;
  store?: AuthStore;
}

const inflight = new WeakMap<AuthStore, Promise<TokenOut | null>>();

async function refreshOnce(opts: Required<RefreshOptions>): Promise<TokenOut | null> {
  let attempt = 0;
  while (attempt < 2) {
    attempt += 1;
    const request = new Request(`${opts.baseUrl}${REFRESH_PATH}`, {
      method: "POST",
      credentials: "include",
      headers: { [CLIENT_TYPE_HEADER]: CLIENT_TYPE_WEB },
    });
    let response: Response;
    try {
      response = await opts.fetch(request);
    } catch (error) {
      throw toApiError(error);
    }
    if (response.ok) {
      const token = (await response.json()) as TokenOut;
      opts.store.setToken(token.access_token);
      return token;
    }
    const error = await errorFromResponse(response);
    if (error.status === 401 && error.code === ApiErrorCode.refreshSuperseded && attempt < 2) {
      continue;
    }
    if (error.status === 401 || error.status === 403) {
      opts.store.markSignedOut();
      return null;
    }
    // 5xx / 429 / anything else: the session is not known to be gone.
    throw error;
  }
  return null;
}

/**
 * Refresh the session; resolves with the new tokens, or `null` when there is no
 * session to refresh (the store is then `signed_out`). Concurrent calls share one
 * request.
 */
export function refreshSession(options: RefreshOptions = {}): Promise<TokenOut | null> {
  const store = options.store ?? authStore;
  const existing = inflight.get(store);
  if (existing) return existing;
  const opts: Required<RefreshOptions> = {
    baseUrl: options.baseUrl ?? "",
    fetch: options.fetch ?? ((input) => globalThis.fetch(input)),
    store,
  };
  const promise = refreshOnce(opts).finally(() => {
    if (inflight.get(store) === promise) inflight.delete(store);
  });
  inflight.set(store, promise);
  return promise;
}
