/**
 * The one typed API client (openapi-fetch over `schema.d.ts`, generated from
 * docs/design/openapi.json with `pnpm gen:api`).
 *
 * Paths in the schema already carry the `/api/v1` prefix (`/api/v1/lookup/store`,
 * and `/health` without it), so the base URL is the API *origin*:
 * - browser: "" (same origin; next.config.ts rewrites `/api/v1/*` and `/health*`
 *   to the backend, so the refresh cookie and rate limits work without CORS),
 * - server (RSC, route handlers): `API_ORIGIN` (default http://127.0.0.1:8000).
 *
 * What the middleware does on every call (api map 2.1 / 2.2):
 * - `X-Client-Type: web` and, when we hold one, `Authorization: Bearer <token>`;
 * - `credentials: "include"` so `/auth/*` gets the `tl_refresh` cookie;
 * - on `401 unauthorized | token_expired | auth_required`: one single-flight refresh,
 *   then the request is retried once with the new token; if the refresh fails the
 *   store is marked signed out and the original 401 is returned to the caller.
 *
 * Callers use the helpers (lookup.ts, auth.ts, ...) which `unwrap()` the result:
 * success data, or a thrown `ApiError` built from the envelope.
 */
import createClient, { type Client, type Middleware } from "openapi-fetch";

import { authStore, type AuthStore } from "@/lib/auth/session";

import { errorFromResponse, parseErrorEnvelope, REFRESHABLE_401_CODES, toApiError } from "./errors";
import { CLIENT_TYPE_HEADER, CLIENT_TYPE_WEB, REFRESH_PATH, refreshSession } from "./refresh";
import type { paths } from "./schema";

export type ApiClient = Client<paths>;
export type FetchLike = (input: Request) => Promise<Response>;

/** Backend origin used outside the browser (server components, tests, scripts). */
export const DEFAULT_API_ORIGIN = "http://127.0.0.1:8000";

export function serverApiOrigin(): string {
  const origin = process.env.API_ORIGIN ?? process.env.NEXT_PUBLIC_API_ORIGIN ?? DEFAULT_API_ORIGIN;
  return origin.replace(/\/+$/, "");
}

/** "" in the browser (same origin through the rewrites), the API origin elsewhere. */
export function defaultBaseUrl(): string {
  return typeof window === "undefined" ? serverApiOrigin() : "";
}

export interface ApiClientOptions {
  /** API origin; default: `defaultBaseUrl()`. */
  baseUrl?: string;
  /**
   * Access token source. A string, a getter, or nothing: then the token comes from
   * the auth store. Explicit tokens win over the store.
   */
  token?: string | null | (() => string | null | undefined);
  /**
   * Server side only: the `Cookie` header of the incoming request, forwarded so the
   * backend sees the caller's cookies (browsers set their own and ignore this).
   */
  cookie?: string | null;
  /**
   * Refresh + retry once on 401 (default: true when a store is attached). The
   * server client turns it off: it has no cookie jar to rotate.
   */
  refresh?: boolean;
  /** Auth store to read the token from and update on refresh; `null` = none. */
  store?: AuthStore | null;
  /** Custom fetch (tests, server). Default: `globalThis.fetch` resolved at call time. */
  fetch?: FetchLike;
}

interface MiddlewareDeps {
  baseUrl: string;
  fetch: FetchLike;
  store: AuthStore | null;
  refresh: boolean;
  cookie: string | null;
  getToken: () => string | null;
}

function isRefreshRoute(url: string): boolean {
  return url.includes(REFRESH_PATH);
}

/** Headers, cookie forwarding and the 401 -> refresh -> retry-once flow. */
function sessionMiddleware(deps: MiddlewareDeps): Middleware {
  // A clone of each request that may be retried, keyed by openapi-fetch's request id.
  const retryable = new Map<string, Request>();

  return {
    onRequest({ request, id }) {
      request.headers.set(CLIENT_TYPE_HEADER, CLIENT_TYPE_WEB);
      const token = deps.getToken();
      if (token && !request.headers.has("authorization")) {
        request.headers.set("Authorization", `Bearer ${token}`);
      }
      if (deps.cookie && !request.headers.has("cookie")) {
        try {
          request.headers.set("Cookie", deps.cookie);
        } catch {
          // Browsers forbid setting Cookie by hand; they send their own.
        }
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
        // Backend unreachable during the refresh: keep the original 401 for the caller.
        return undefined;
      }
      if (!token) return undefined; // the store is now signed_out; the caller sees the 401

      retry.headers.set("Authorization", `Bearer ${token}`);
      return deps.fetch(retry);
    },

    onError({ id }) {
      retryable.delete(id);
    },
  };
}

/**
 * Build a client. Most code never calls this: use `api` (browser / universal) or
 * `serverApi()` (server components with the caller's cookies).
 */
export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const store = options.store === undefined ? authStore : options.store;
  const baseUrl = (options.baseUrl ?? defaultBaseUrl()).replace(/\/+$/, "");
  const fetchImpl: FetchLike = options.fetch ?? ((input) => globalThis.fetch(input));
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
    }),
  );
  return client;
}

/**
 * The app client. In the browser it reads the auth store and refreshes on 401; on
 * the server (no cookies, no store) it only serves public routes.
 */
export const api: ApiClient = createApiClient();

/**
 * A client for server components / route handlers acting as the visitor: forward
 * the incoming `Cookie` header and/or a token. Never refreshes (no cookie jar).
 *
 *   const me = await unwrap(serverApi({ cookie: headers().get("cookie") }).GET("/api/v1/me"));
 */
export function serverApi(init: { cookie?: string | null; token?: string | null } = {}): ApiClient {
  return createApiClient({
    baseUrl: serverApiOrigin(),
    cookie: init.cookie ?? null,
    token: init.token ?? null,
    store: null,
    refresh: false,
  });
}

/** What openapi-fetch resolves with (success or error, never a throw for HTTP errors). */
export interface RawResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * Turn an openapi-fetch result into data-or-throw: returns `data` on 2xx, throws
 * an `ApiError` parsed from the envelope otherwise (and wraps fetch failures).
 *
 *   const facts = await unwrap(api.POST("/api/v1/lookup/store", { body: { url } }));
 */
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

/**
 * Same as `unwrap`, but a 404 resolves with `null`: for feature-detected modules
 * (`GET /community/reference`, `POST /ai/assistant`: 404 = module switched off).
 */
export async function unwrapOptional<T>(call: Promise<RawResult<T>>): Promise<T | null> {
  try {
    return await unwrap(call);
  } catch (error) {
    if (toApiError(error).status === 404) return null;
    throw error;
  }
}
