// SYNCED FROM frontend/src/lib/api/hooks.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

/**
 * React hooks over the typed helpers. Each one fetches once per session and
 * shares the value between every component that reads it.
 *
 * Every React hook of the API layer lives in this file: it is the `"use client"` boundary
 * of `@/lib/api`, so the barrel stays importable from server components (`serverApi`).
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { useAuth, type AuthStore } from "@/lib/auth/store";

import { getMe, type Me } from "./auth";
import type { ApiError } from "./errors";
import { getCounters, type Counters } from "./frame";
import {
  getCommunityReference,
  getReference,
  type CommunityReference,
  type Reference,
} from "./reference";
import { createResource, type Resource, type ResourceState } from "./resource";

export interface UseResourceResult<T> extends ResourceState<T> {
  readonly loading: boolean;
  reload(): Promise<T>;
}

/**
 * Subscribe a component to a resource (`createResource()` in `./resource`), loading it on
 * first use (client side). A failed load is not retried automatically: call `reload()`.
 */
export function useResource<T>(resource: Resource<T>, enabled = true): UseResourceResult<T> {
  const state = useSyncExternalStore(
    resource.subscribe,
    resource.getSnapshot,
    resource.getServerSnapshot,
  );

  useEffect(() => {
    if (!enabled || state.status !== "idle") return;
    resource.ensure().catch(() => {
      // The error is in the snapshot; nothing else to do here.
    });
  }, [enabled, resource, state.status]);

  const reload = useCallback(() => resource.reload(), [resource]);

  return { ...state, loading: state.status === "loading", reload };
}

/** Shared caches (module singletons: one fetch per session, `reload()` to refetch). */
export const referenceResource = createResource<Reference>(() => getReference());
export const communityReferenceResource = createResource<CommunityReference | null>(() =>
  getCommunityReference(),
);

/** `GET /reference` (api map 2.6), fetched once and cached in memory. */
export function useReference(): UseResourceResult<Reference> {
  return useResource(referenceResource);
}

/**
 * Whether a module the backend can switch off is there (api map intro: feature-detect):
 * - `unknown`: its probe has not answered yet: do not offer the module;
 * - `off`: the probe answered 404 (the resource is ready with `null`): hide the module,
 *   no error shown;
 * - `on`: the probe answered, or failed for another reason (backend down or still
 *   starting): a failed probe never hides a module, the module's own calls report it.
 */
export type ModuleState = "unknown" | "on" | "off";

/** The `ModuleState` of a probe kept in a resource whose loader resolves `null` on 404. */
export function moduleState(probe: Pick<ResourceState<unknown>, "status" | "data">): ModuleState {
  if (probe.status === "error") return "on";
  if (probe.status !== "ready") return "unknown";
  return probe.data === null ? "off" : "on";
}

/**
 * `GET /community/reference` (api map 3.7). `data === null` with `status === "ready"`
 * means the communities module is switched off: hide it (links, tabs, assistant actions
 * read `module`).
 */
export function useCommunityReference(): UseResourceResult<CommunityReference | null> & {
  /** true once we know the module answers. */
  readonly available: boolean;
  /** Show the module's links only when `"on"`; see `ModuleState`. */
  readonly module: ModuleState;
} {
  const result = useResource(communityReferenceResource);
  return {
    ...result,
    available: result.status === "ready" && result.data !== null,
    module: moduleState(result),
  };
}

export interface UseMeResult {
  /** The profile, once loaded; `null` while signed out or not loaded yet. */
  readonly me: Me | null;
  readonly isSignedIn: boolean;
  /** Session restore or `/me` still in flight. */
  readonly loading: boolean;
  readonly error: ApiError | null;
  reload(): Promise<Me>;
}

// One `/me` loader per auth store (the app has one; tests inject their own).
const meResources = new WeakMap<AuthStore, Resource<Me>>();

export function meResourceFor(store: AuthStore): Resource<Me> {
  let resource = meResources.get(store);
  if (!resource) {
    resource = createResource<Me>(() => getMe({ store }));
    meResources.set(store, resource);
  }
  return resource;
}

/**
 * The signed-in user from the auth store, loading `GET /me` (api map 2.1) when we
 * hold a token but no profile yet. Menus come from it: `role`, `verified_store`,
 * `represented_carriers`, `status === "suspended"` (limited mode, 2.9).
 */
export function useMe(): UseMeResult {
  const auth = useAuth();
  const resource = meResourceFor(auth.store);
  const isSignedIn = auth.status === "signed_in";
  const needsProfile = isSignedIn && auth.user === null;
  const load = useResource(resource, needsProfile);

  // Signed out: forget the last load so the next sign-in fetches a fresh profile.
  useEffect(() => {
    if (!isSignedIn) resource.reset();
  }, [isSignedIn, resource]);

  return {
    me: auth.user,
    isSignedIn,
    loading: auth.status === "unknown" || (needsProfile && load.status !== "error"),
    error: isSignedIn ? load.error : null,
    reload: load.reload,
  };
}

// One counters loader per auth store, like `/me`.
const counterResources = new WeakMap<AuthStore, Resource<Counters>>();

export function countersResourceFor(store: AuthStore): Resource<Counters> {
  let resource = counterResources.get(store);
  if (!resource) {
    resource = createResource<Counters>(() => getCounters());
    counterResources.set(store, resource);
  }
  return resource;
}

export interface UseCountersResult {
  /** The numbers once loaded; `null` while signed out or not loaded yet. */
  readonly counters: Counters | null;
  /** Fetch again (after an action that changes a number: a reply, "mark all as read"). */
  reload(): Promise<Counters | null>;
}

/**
 * The app frame's numbers (`GET /me/counters`, build map 2.1): loaded once signed in, again when
 * the window gets the focus back (a reply may have arrived meanwhile), forgotten on sign-out.
 */
export function useCounters(): UseCountersResult {
  const auth = useAuth();
  const isSignedIn = auth.status === "signed_in";
  const resource = countersResourceFor(auth.store);
  const state = useResource(resource, isSignedIn);

  useEffect(() => {
    if (!isSignedIn) {
      resource.reset();
      return;
    }
    const onFocus = () => {
      resource.reload().catch(() => {
        // Keeps the last numbers; the error is in the snapshot.
      });
    };
    // The phone: the app back in front (AppState "active") stands for the window's focus.
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") onFocus();
    });
    return () => subscription.remove();
  }, [isSignedIn, resource]);

  const reload = useCallback(
    () => (isSignedIn ? resource.reload() : Promise.resolve(null)),
    [isSignedIn, resource],
  );
  return { counters: isSignedIn ? state.data : null, reload };
}
