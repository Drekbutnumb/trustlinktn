import { authStore, type AuthStore } from "@/lib/auth/session";
import { apiOrigin } from "@/lib/config";
import { getItem, KEYS, removeItem, setItem } from "@/lib/storage";

import { ApiErrorCode, errorFromResponse, toApiError } from "./errors";
import type { components } from "./schema";

export type TokenOut = components["schemas"]["TokenOut"];

export const REFRESH_PATH = "/api/v1/auth/refresh";
export const CLIENT_TYPE_HEADER = "X-Client-Type";
export const CLIENT_TYPE_APP = "app";

export function storedRefreshToken(): string | null {
  return getItem(KEYS.refreshToken);
}

export function saveRefreshToken(token: string): void {
  setItem(KEYS.refreshToken, token);
}

export function forgetRefreshToken(): void {
  removeItem(KEYS.refreshToken);
}

export interface RefreshOptions {
  baseUrl?: string;
  fetch?: (input: Request) => Promise<Response>;
  store?: AuthStore;
}

const inflight = new WeakMap<AuthStore, Promise<TokenOut | null>>();

async function refreshOnce(opts: Required<RefreshOptions>): Promise<TokenOut | null> {
  let attempt = 0;
  while (attempt < 2) {
    attempt += 1;
    const refreshToken = storedRefreshToken();
    if (!refreshToken) {
      opts.store.markSignedOut({ broadcast: false });
      return null;
    }
    const request = new Request(`${opts.baseUrl}${REFRESH_PATH}`, {
      method: "POST",
      headers: { [CLIENT_TYPE_HEADER]: CLIENT_TYPE_APP, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    let response: Response;
    try {
      response = await opts.fetch(request);
    } catch (error) {
      throw toApiError(error);
    }
    if (response.ok) {
      const token = (await response.json()) as TokenOut;
      if (token.refresh_token) saveRefreshToken(token.refresh_token);
      opts.store.setToken(token.access_token);
      return token;
    }
    const error = await errorFromResponse(response);
    if (error.status === 401 && error.code === ApiErrorCode.refreshSuperseded && attempt < 2) {
      continue;
    }
    if (error.status === 401 || error.status === 403) {
      forgetRefreshToken();
      opts.store.markSignedOut();
      return null;
    }
    throw error;
  }
  return null;
}

export function refreshSession(options: RefreshOptions = {}): Promise<TokenOut | null> {
  const store = options.store ?? authStore;
  const existing = inflight.get(store);
  if (existing) return existing;
  const opts: Required<RefreshOptions> = {
    baseUrl: options.baseUrl ?? apiOrigin(),
    fetch: options.fetch ?? ((input) => globalThis.fetch(input)),
    store,
  };
  const promise = refreshOnce(opts).finally(() => {
    if (inflight.get(store) === promise) inflight.delete(store);
  });
  inflight.set(store, promise);
  return promise;
}
