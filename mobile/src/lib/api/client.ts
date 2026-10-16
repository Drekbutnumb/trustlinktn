/**
 * The phone's API client: the website's contract (frontend/src/lib/api/client.ts) with tokens
 * instead of cookies.
 *
 * - `X-Client-Type: app` and `Authorization: Bearer <token>` when we hold one;
 * - every answer that carries a `refresh_token` (sign-in, sign-up, dev login, refresh) has it
 *   kept in the phone's encrypted store, so the shared sign-in calls work unchanged;
 * - on `401 unauthorized | token_expired | auth_required`: one single-flight refresh, then the
 *   request is retried once with the new token; a failed refresh signs out;
 * - the phone's own reactions: `beforeSignOut` (work done with the session just before a sign-out
 *   leaves) and `onCallDone` (the status of every answer), used by the push registration.
 */
import createClient, { type Client, type Middleware } from "openapi-fetch";

import { authStore, type AuthStore } from "@/lib/auth/session";
import { apiOrigin } from "@/lib/config";

import { errorFromResponse, parseErrorEnvelope, REFRESHABLE_401_CODES, toApiError } from "./errors";
import {
  CLIENT_TYPE_APP,
  CLIENT_TYPE_HEADER,
  forgetRefreshToken,
  REFRESH_PATH,
  refreshSession,
  saveRefreshToken,
} from "./refresh";
import type { paths } from "./schema";

export type ApiClient = Client<paths>;
export type FetchLike = (input: Request) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl?: string;
  token?: string | null | (() => string | null | undefined);
  refresh?: boolean;
  store?: AuthStore | null;
  fetch?: FetchLike;
}

interface MiddlewareDeps {
  baseUrl: string;
  fetch: FetchLike;
  store: AuthStore | null;
  refresh: boolean;
  getToken: () => string | null;
}

/** Keep a refresh token the API sent back (any JSON answer with `refresh_token`). */
async function keepRefreshToken(response: Response): Promise<void> {
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return;
  try {
    const body = (await response.clone().json()) as { refresh_token?: unknown } | null;
    if (body && typeof body.refresh_token === "string" && body.refresh_token) {
      saveRefreshToken(body.refresh_token);
    }
  } catch {
    // not JSON after all
  }
}

/* ---------------------------------------------------------------- the phone's own reactions */

/** The sign-out call (`logout()` of the shared auth.ts). */
export const LOGOUT_PATH = "/api/v1/auth/logout";
/** How long a sign-out waits for the work before it (`beforeSignOut`) at most. */
export const SIGN_OUT_WAIT_MS = 3000;

/** The path of a request's URL, without its origin and query: "/api/v1/auth/logout". */
export function pathOfUrl(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "").split(/[?#]/)[0] || "/";
}

type SignOutHook = () => unknown;
const signOutHooks = new Set<SignOutHook>();

/**
 * Work to do while the session still works, just before each sign-out leaves (`POST
 * /auth/logout`): the phone stops its push notifications this way (src/lib/push). The sign-out
 * waits for it `SIGN_OUT_WAIT_MS` at most, and a hook that fails never stops it. Returns the
 * function that removes the hook.
 */
export function beforeSignOut(hook: SignOutHook): () => void {
  signOutHooks.add(hook);
  return () => {
    signOutHooks.delete(hook);
  };
}

async function runSignOutHooks(): Promise<void> {
  if (signOutHooks.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SIGN_OUT_WAIT_MS);
  });
  const all = Promise.allSettled([...signOutHooks].map(async (hook) => hook()));
  await Promise.race([all, late]);
  clearTimeout(timer);
}

/** One answer of the API (never its body). */
export interface CallDone {
  readonly method: string;
  /** Without the origin and the query: "/api/v1/me/notification-settings". */
  readonly path: string;
  readonly status: number;
}
const callListeners = new Set<(call: CallDone) => void>();

/**
 * Hears every answer of the app's API clients (the method, the path, the status): the push
 * registration follows a change of the notification settings this way. Returns the function
 * that stops listening.
 */
export function onCallDone(listener: (call: CallDone) => void): () => void {
  callListeners.add(listener);
  return () => {
    callListeners.delete(listener);
  };
}

function tellCallDone(request: Request, status: number): void {
  if (callListeners.size === 0) return;
  const call: CallDone = { method: request.method, path: pathOfUrl(request.url), status };
  for (const listener of [...callListeners]) {
    try {
      listener(call);
    } catch {
      // a listener's mistake never breaks the call
    }
  }
}

function sessionMiddleware(deps: MiddlewareDeps): Middleware {
  const retryable = new Map<string, Request>();

  const prepare = (request: Request, id: string): Request => {
    request.headers.set(CLIENT_TYPE_HEADER, CLIENT_TYPE_APP);
    const token = deps.getToken();
    if (token && !request.headers.has("authorization")) {
      request.headers.set("Authorization", `Bearer ${token}`);
    }
    const canRetry =
      deps.refresh &&
      deps.store !== null &&
      deps.store.getSnapshot().status !== "signed_out" &&
      !request.url.includes(REFRESH_PATH);
    if (canRetry) retryable.set(id, request.clone());
    return request;
  };

  return {
    onRequest({ request, id }) {
      // a sign-out: what must be done with the session first (the push registration), then it goes
      if (request.method === "POST" && pathOfUrl(request.url) === LOGOUT_PATH) {
        return runSignOutHooks().then(() => prepare(request, id));
      }
      return prepare(request, id);
    },

    async onResponse({ request, response, id }) {
      await keepRefreshToken(response);
      const retry = retryable.get(id);
      retryable.delete(id);
      if (!retry || response.status !== 401 || deps.store === null) {
        tellCallDone(request, response.status);
        return undefined;
      }

      const error = await errorFromResponse(response.clone());
      if (!REFRESHABLE_401_CODES.has(error.code)) {
        tellCallDone(request, response.status);
        return undefined;
      }

      let token: string | null = null;
      try {
        const refreshed = await refreshSession({
          baseUrl: deps.baseUrl,
          fetch: deps.fetch,
          store: deps.store,
        });
        token = refreshed?.access_token ?? null;
      } catch {
        tellCallDone(request, response.status);
        return undefined; // API unreachable during the refresh: the caller sees the 401
      }
      if (!token) {
        tellCallDone(request, response.status);
        return undefined;
      }

      retry.headers.set("Authorization", `Bearer ${token}`);
      const again = await deps.fetch(retry);
      tellCallDone(request, again.status);
      return again;
    },

    onError({ id }) {
      retryable.delete(id);
    },
  };
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const store = options.store === undefined ? authStore : options.store;
  const baseUrl = (options.baseUrl ?? apiOrigin()).replace(/\/+$/, "");
  const fetchImpl: FetchLike = options.fetch ?? ((input) => globalThis.fetch(input));
  const explicitToken = options.token;
  const getToken = (): string | null => {
    const own = typeof explicitToken === "function" ? explicitToken() : explicitToken;
    if (own) return own;
    return store?.getAccessToken() ?? null;
  };
  const client = createClient<paths>({ baseUrl, fetch: fetchImpl });
  client.use(
    sessionMiddleware({
      baseUrl,
      fetch: fetchImpl,
      store,
      refresh: options.refresh ?? store !== null,
      getToken,
    }),
  );
  return client;
}

/** The app client: reads the session store, refreshes on 401. */
export const api: ApiClient = createApiClient();

// Signed out (sign-out, a refresh refused, an account closed): the stored refresh token goes too.
authStore.subscribe(() => {
  if (authStore.getSnapshot().status === "signed_out") forgetRefreshToken();
});

export interface RawResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** Data on 2xx, an `ApiError` from the envelope otherwise (fetch failures wrapped). */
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

/** Same as `unwrap`, but a 404 resolves with `null` (feature-detected modules). */
export async function unwrapOptional<T>(call: Promise<RawResult<T>>): Promise<T | null> {
  try {
    return await unwrap(call);
  } catch (error) {
    if (toApiError(error).status === 404) return null;
    throw error;
  }
}
