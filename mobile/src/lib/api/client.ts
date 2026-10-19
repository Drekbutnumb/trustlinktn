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

async function keepRefreshToken(response: Response): Promise<void> {
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return;
  try {
    const body = (await response.clone().json()) as { refresh_token?: unknown } | null;
    if (body && typeof body.refresh_token === "string" && body.refresh_token) {
      saveRefreshToken(body.refresh_token);
    }
  } catch {}
}

export const LOGOUT_PATH = "/api/v1/auth/logout";
export const SIGN_OUT_WAIT_MS = 3000;

export function pathOfUrl(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "").split(/[?#]/)[0] || "/";
}

type SignOutHook = () => unknown;
const signOutHooks = new Set<SignOutHook>();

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

export interface CallDone {
  readonly method: string;
  readonly path: string;
  readonly status: number;
}
const callListeners = new Set<(call: CallDone) => void>();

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
    } catch {}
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
        return undefined;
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

export const api: ApiClient = createApiClient();

authStore.subscribe(() => {
  if (authStore.getSnapshot().status === "signed_out") forgetRefreshToken();
});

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
