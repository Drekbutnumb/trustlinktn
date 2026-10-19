import { useSyncExternalStore } from "react";

import { useAuthStore, type AuthSnapshot, type AuthStore } from "@/lib/auth";

export type Identity = string | null | undefined;

export interface AccountKeyState {
  readonly owner: Identity;
  readonly generation: number;
}

export const ACCOUNT_KEY_START: AccountKeyState = Object.freeze({
  owner: undefined,
  generation: 0,
});

export function identityOf(snapshot: Pick<AuthSnapshot, "status" | "user">): Identity {
  if (snapshot.status === "signed_out") return null;
  if (snapshot.status === "signed_in") return snapshot.user?.id ?? undefined;
  return undefined;
}

export function nextAccountKey(state: AccountKeyState, current: Identity): AccountKeyState {
  if (current === undefined || current === state.owner) return state;
  if (state.owner === undefined) return { owner: current, generation: state.generation };
  return { owner: current, generation: state.generation + 1 };
}

interface AccountTracker {
  subscribe(listener: () => void): () => void;
  getSnapshot(): number;
}

const trackers = new WeakMap<AuthStore, AccountTracker>();

export function accountTrackerFor(store: AuthStore): AccountTracker {
  const known = trackers.get(store);
  if (known) return known;
  let state = nextAccountKey(ACCOUNT_KEY_START, identityOf(store.getSnapshot()));
  const listeners = new Set<() => void>();
  let stop: (() => void) | null = null;
  const update = () => {
    const next = nextAccountKey(state, identityOf(store.getSnapshot()));
    if (next === state) return;
    const changed = next.generation !== state.generation;
    state = next;
    if (changed) for (const listener of [...listeners]) listener();
  };
  const tracker: AccountTracker = {
    subscribe(listener) {
      listeners.add(listener);
      if (!stop) stop = store.subscribe(update);
      update();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && stop) {
          stop();
          stop = null;
        }
      };
    },
    getSnapshot: () => state.generation,
  };
  trackers.set(store, tracker);
  return tracker;
}

export function useAccountKey(): number {
  const tracker = accountTrackerFor(useAuthStore());
  return useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot);
}
