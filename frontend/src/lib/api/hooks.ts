"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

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

export function useResource<T>(resource: Resource<T>, enabled = true): UseResourceResult<T> {
  const state = useSyncExternalStore(
    resource.subscribe,
    resource.getSnapshot,
    resource.getServerSnapshot,
  );

  useEffect(() => {
    if (!enabled || state.status !== "idle") return;
    resource.ensure().catch(() => {});
  }, [enabled, resource, state.status]);

  const reload = useCallback(() => resource.reload(), [resource]);

  return { ...state, loading: state.status === "loading", reload };
}

export const referenceResource = createResource<Reference>(() => getReference());
export const communityReferenceResource = createResource<CommunityReference | null>(() =>
  getCommunityReference(),
);

export function useReference(): UseResourceResult<Reference> {
  return useResource(referenceResource);
}

export type ModuleState = "unknown" | "on" | "off";

export function moduleState(probe: Pick<ResourceState<unknown>, "status" | "data">): ModuleState {
  if (probe.status === "error") return "on";
  if (probe.status !== "ready") return "unknown";
  return probe.data === null ? "off" : "on";
}

export function useCommunityReference(): UseResourceResult<CommunityReference | null> & {
  readonly available: boolean;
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
  readonly me: Me | null;
  readonly isSignedIn: boolean;
  readonly loading: boolean;
  readonly error: ApiError | null;
  reload(): Promise<Me>;
}

const meResources = new WeakMap<AuthStore, Resource<Me>>();

export function meResourceFor(store: AuthStore): Resource<Me> {
  let resource = meResources.get(store);
  if (!resource) {
    resource = createResource<Me>(() => getMe({ store }));
    meResources.set(store, resource);
  }
  return resource;
}

export function useMe(): UseMeResult {
  const auth = useAuth();
  const resource = meResourceFor(auth.store);
  const isSignedIn = auth.status === "signed_in";
  const needsProfile = isSignedIn && auth.user === null;
  const load = useResource(resource, needsProfile);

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
  readonly counters: Counters | null;
  reload(): Promise<Counters | null>;
}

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
      resource.reload().catch(() => {});
    };
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isSignedIn, resource]);

  const reload = useCallback(
    () => (isSignedIn ? resource.reload() : Promise.resolve(null)),
    [isSignedIn, resource],
  );
  return { counters: isSignedIn ? state.data : null, reload };
}
