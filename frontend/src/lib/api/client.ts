import createClient, { type Client, type Middleware } from "openapi-fetch";

import { readSessionHint } from "@/lib/auth/hint";
import { authStore, type AuthStore } from "@/lib/auth/session";

import { errorFromResponse, parseErrorEnvelope, REFRESHABLE_401_CODES, toApiError } from "./errors";
import { withOutageTracking } from "./outage";
import { CLIENT_TYPE_HEADER, CLIENT_TYPE_WEB, REFRESH_PATH, refreshSession } from "./refresh";
import type { paths } from "./schema";

export type ApiClient = Client<paths>;
export type FetchLike = (input: Request) => Promise<Response>;

export const DEFAULT_API_ORIGIN = "http://127.0.0.1:8000";

export function serverApiOrigin(): string {
  const origin = process.env.API_ORIGIN ?? process.env.NEXT_PUBLIC_API_ORIGIN ?? DEFAULT_API_ORIGIN;
  return origin.replace(/\/+$/, "");
}

export function defaultBaseUrl(): string {
  return typeof window === "undefined" ? serverApiOrigin() : "";
}

export interface ApiClientOptions {
  baseUrl?: string;
  token?: string | null | (() => string | null | undefined);
  cookie?: string | null;
  refresh?: boolean;
  store?: AuthStore | null;
  fetch?: FetchLike;
}

interface MiddlewareDeps {
  baseUrl: string;
  fetch: FetchLike;
  store: AuthStore | null;
  refresh: boolean;
  cookie: string | null;
  getToken: () => string | null;
  waitForSession: () => boolean;
}

function isRefreshRoute(url: string): boolean {
  return url.includes(REFRESH_PATH);
}

function isAuthRoute(url: string): boolean {
  return url.includes("/api/v1/auth/");
}

export const SESSION_WAIT_MS = 5000;

function sessionKnown(store: AuthStore, ms: number): Promise<void> {
  if (store.getSnapshot().status !== "unknown") return Promise.resolve();
  return new Promise((resolve) => {
    let unsubscribe = () => {};
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(done, ms);
    unsubscribe = store.subscribe(() => {
      if (store.getSnapshot().status !== "unknown") done();
    });
  });
}

function sessionMiddleware(deps: MiddlewareDeps): Middleware {
  const retryable = new Map<string, Request>();

  return {
    async onRequest({ request, id }) {
      request.headers.set(CLIENT_TYPE_HEADER, CLIENT_TYPE_WEB);
      if (
        deps.store !== null &&
        !request.headers.has("authorization") &&
        !isAuthRoute(request.url) &&
        deps.waitForSession()
      ) {
        await sessionKnown(deps.store, SESSION_WAIT_MS);
      }
      const token = deps.getToken();
      if (token && !request.headers.has("authorization")) {
        request.headers.set("Authorization", `Bearer ${token}`);
      }
      if (deps.cookie && !request.headers.has("cookie")) {
        try {
          request.headers.set("Cookie", deps.cookie);
        } catch {}
      }
      const canRetry =
        deps.refresh &&
        deps.store !== null &&
        deps.store.getSnapshot().status !== "signed_out" &&
        !isRefreshRoute(request.url);
      if (canRetry) retryable.set(id, request.clone());
      return request;
    },

    async onResponse({ response, id }) {
      const retry = retryable.get(id);
      retryable.delete(id);
      if (!retry || response.status !== 401 || deps.store === null) return undefined;

      const error = await errorFromResponse(response);
      if (!REFRESHABLE_401_CODES.has(error.code)) return undefined;

      let token: string | null = null;
      try {
        const refreshed = await refreshSession({
          baseUrl: deps.baseUrl,
          fetch: deps.fetch,
          store: deps.store,
        });
        token = refreshed?.access_token ?? null;
      } catch {
        return undefined;
      }
      if (!token) return undefined;

      retry.headers.set("Authorization", `Bearer ${token}`);
      return deps.fetch(retry);
    },

    onError({ id }) {
      retryable.delete(id);
    },
  };
}

const PROXY_FAILURE = new Set([500, 502, 503, 504]);

export function withProxyRetry(fetchImpl: FetchLike, delayMs = 150): FetchLike {
  return async (input) => {
    const method = input.method.toUpperCase();
    if (method !== "GET" && method !== "HEAD") return fetchImpl(input);
    const again = input.clone();
    const first = await fetchImpl(input);
    if (!PROXY_FAILURE.has(first.status)) return first;
    if ((first.headers.get("content-type") ?? "").includes("application/json")) return first;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return fetchImpl(again);
  };
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const store = options.store === undefined ? authStore : options.store;
  const baseUrl = (options.baseUrl ?? defaultBaseUrl()).replace(/\/+$/, "");
  const fetchImpl: FetchLike = withProxyRetry(
    options.fetch ?? withOutageTracking((input) => globalThis.fetch(input)),
  );
  const explicitToken = options.token;
  const getToken = (): string | null => {
    const own = typeof explicitToken === "function" ? explicitToken() : explicitToken;
    if (own) return own;
    return store?.getAccessToken() ?? null;
  };

  const client = createClient<paths>({
    baseUrl,
    credentials: "include",
    fetch: fetchImpl,
  });
  client.use(
    sessionMiddleware({
      baseUrl,
      fetch: fetchImpl,
      store,
      refresh: options.refresh ?? store !== null,
      cookie: options.cookie ?? null,
      getToken,
      waitForSession: () =>
        explicitToken === undefined &&
        typeof window !== "undefined" &&
        readSessionHint() === "present",
    }),
  );
  return client;
}

export const api: ApiClient = createApiClient();

export function serverApi(init: { cookie?: string | null; token?: string | null } = {}): ApiClient {
  return createApiClient({
    baseUrl: serverApiOrigin(),
    cookie: init.cookie ?? null,
    token: init.token ?? null,
    store: null,
    refresh: false,
  });
}

export interface RawResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

export async function unwrap<T>(call: Promise<RawResult<T>>): Promise<T> {
  let result: RawResult<T>;
  try {
    result = await call;
  } catch (error) {
    throw toApiError(error);
  }
  if (!result.response.ok) {
    throw parseErrorEnvelope(result.response.status, result.error, result.response.headers);
  }
  return result.data as T;
}

export async function unwrapOptional<T>(call: Promise<RawResult<T>>): Promise<T | null> {
  try {
    return await unwrap(call);
  } catch (error) {
    if (toApiError(error).status === 404) return null;
    throw error;
  }
}
