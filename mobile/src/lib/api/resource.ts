// SYNCED FROM frontend/src/lib/api/resource.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * A memoised async value shared by every component that reads it (reference
 * data, community reference): fetched once, cached in memory for the session,
 * reloadable. Components read it with `useResource()` from `./hooks`.
 *
 * Plain module on purpose, no React: the barrel `@/lib/api` re-exports it and server
 * components import that barrel (`serverApi`). Anything that needs a React hook goes in
 * `hooks.ts` (the `"use client"` boundary); `__tests__/server-safe.test.ts` checks it.
 */
import { toApiError, type ApiError } from "./errors";

export type ResourceStatus = "idle" | "loading" | "ready" | "error";

export interface ResourceState<T> {
  readonly status: ResourceStatus;
  readonly data: T | null;
  readonly error: ApiError | null;
}

export interface Resource<T> {
  getSnapshot(): ResourceState<T>;
  getServerSnapshot(): ResourceState<T>;
  subscribe(listener: () => void): () => void;
  /** Load if not loaded yet; concurrent callers share the request. */
  ensure(): Promise<T>;
  /** Fetch again (admins can change reference data any time). */
  reload(): Promise<T>;
  /** Forget everything (tests, sign-out for user-bound resources). */
  reset(): void;
}

export function createResource<T>(load: () => Promise<T>): Resource<T> {
  const IDLE: ResourceState<T> = Object.freeze({ status: "idle", data: null, error: null });
  let state: ResourceState<T> = IDLE;
  let inflight: Promise<T> | null = null;
  const listeners = new Set<() => void>();

  function set(next: ResourceState<T>) {
    state = Object.freeze(next);
    for (const l of listeners) l();
  }

  function run(): Promise<T> {
    if (inflight) return inflight;
    set({ status: "loading", data: state.data, error: null });
    const promise = load()
      .then((data) => {
        set({ status: "ready", data, error: null });
        return data;
      })
      .catch((error: unknown) => {
        const apiError = toApiError(error);
        set({ status: "error", data: state.data, error: apiError });
        throw apiError;
      })
      .finally(() => {
        if (inflight === promise) inflight = null;
      });
    inflight = promise;
    return promise;
  }

  return {
    getSnapshot: () => state,
    getServerSnapshot: () => IDLE,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    ensure() {
      if (state.status === "ready" && state.data !== null) return Promise.resolve(state.data);
      return run();
    },
    reload: run,
    reset() {
      inflight = null;
      set(IDLE);
    },
  };
}
