/**
 * Which account the open tab screens were drawn for.
 *
 * On the website a sign-in as someone else (the demo box's `loginAs`, then `router.push`) loads a
 * new page, so nothing of the previous account stays on screen. The phone's tabs stay mounted and
 * keep their data in their own state: when another account takes over (a demo persona, a sign-out
 * then a sign-in as someone else, a guest who signs in, a sign-out) the tab screens are drawn
 * again from scratch. `generation` is that key: it changes only when the account changes.
 */
import { useSyncExternalStore } from "react";

import { useAuthStore, type AuthSnapshot, type AuthStore } from "@/lib/auth";

/** An account id, `null` for a guest, `undefined` while not known yet (restoring, profile loading). */
export type Identity = string | null | undefined;

export interface AccountKeyState {
  /** The account the screens were drawn for (`undefined` until the first known one). */
  readonly owner: Identity;
  readonly generation: number;
}

export const ACCOUNT_KEY_START: AccountKeyState = Object.freeze({
  owner: undefined,
  generation: 0,
});

/** Who the session is: a guest, an account, or not known yet. */
export function identityOf(snapshot: Pick<AuthSnapshot, "status" | "user">): Identity {
  if (snapshot.status === "signed_out") return null;
  // signed in: the account once its profile is there (a new token keeps the previous profile
  // until `GET /me` answers, so the switch happens on the new profile)
  if (snapshot.status === "signed_in") return snapshot.user?.id ?? undefined;
  return undefined;
}

/**
 * The next state for the session's identity: the same state while nothing is known or nothing
 * changed; the first known identity is adopted as it is (the screens were waiting for it); any
 * other change of account is a new generation.
 */
export function nextAccountKey(state: AccountKeyState, current: Identity): AccountKeyState {
  if (current === undefined || current === state.owner) return state;
  if (state.owner === undefined) return { owner: current, generation: state.generation };
  return { owner: current, generation: state.generation + 1 };
}

interface AccountTracker {
  subscribe(listener: () => void): () => void;
  getSnapshot(): number;
}

// One tracker per auth store (the app has one; tests inject their own), like `meResourceFor`.
const trackers = new WeakMap<AuthStore, AccountTracker>();

/** Follows the auth store's identity and keeps the generation (no React). */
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

/** The key of the signed-in account's screens: a new number when another account takes over. */
export function useAccountKey(): number {
  const tracker = accountTrackerFor(useAuthStore());
  return useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot);
}
