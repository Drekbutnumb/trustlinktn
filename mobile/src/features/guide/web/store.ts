// SYNCED FROM frontend/src/features/guide/store.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * One guide for the whole app: the state of `machine.ts` in a small external store, so the host,
 * the account menu, Paramètres › Aide and "Ma boutique" see the same thing. The calls go out in
 * order (one queue): "Recommencer" then its first step can never arrive the wrong way round.
 * Step moves are fire and forget; an answer brings the server's state back in.
 *
 * Plain module (no React): `hooks.ts` reads it with `useSyncExternalStore`.
 */
import { getGuide, putGuide, type GuideServer } from "./api";
import { INITIAL, transition, type GuideEvent, type GuideState } from "./machine";

export interface GuideStore {
  getSnapshot(): GuideState;
  subscribe(listener: () => void): () => void;
  /** Apply an event now (the server is told in the background). */
  dispatch(event: GuideEvent): void;
  /** Like `dispatch`, once the guide's state is known (loads it first when needed). */
  send(event: GuideEvent): Promise<void>;
  /** `GET /me/guide` (shared while in flight). */
  load(): Promise<GuideServer | null>;
  /** Forget everything (signed out, another account). */
  reset(): void;
}

export interface GuideApi {
  get: typeof getGuide;
  put: typeof putGuide;
}

export function createGuideStore(io: GuideApi = { get: getGuide, put: putGuide }): GuideStore {
  let state: GuideState = INITIAL;
  let generation = 0;
  let loading: Promise<GuideServer | null> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  const set = (next: GuideState) => {
    if (next === state) return;
    state = next;
    for (const l of listeners) l();
  };

  const dispatch = (event: GuideEvent) => {
    const [next, effects] = transition(state, event);
    set(next);
    if (event.type === "reset") return;
    const gen = generation;
    for (const effect of effects) {
      queue = queue
        .then(() => io.put(effect.action, effect.chapter, effect.step))
        .then(
          (server) => {
            if (gen === generation) set(transition(state, { type: "loaded", server })[0]);
          },
          () => {
            // The step on screen stays; the next move (or the next sign-in) tells the server.
          },
        );
    }
  };

  const load = () => {
    if (loading) return loading;
    const gen = generation;
    loading = io.get().then(
      (server) => {
        if (gen === generation) set(transition(state, { type: "loaded", server })[0]);
        return server;
      },
      () => null,
    );
    void loading.finally(() => {
      loading = null;
    });
    return loading;
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch,
    async send(event) {
      // a reset while loading (another account) drops that answer: ask again, once
      for (let i = 0; i < 2 && !state.server; i++) await load();
      dispatch(event);
    },
    load,
    reset() {
      generation += 1;
      loading = null;
      dispatch({ type: "reset" });
    },
  };
}

/** The app's guide. */
export const guideStore = createGuideStore();
