import { getGuide, putGuide, type GuideServer } from "./api";
import { INITIAL, transition, type GuideEvent, type GuideState } from "./machine";

export interface GuideStore {
  getSnapshot(): GuideState;
  subscribe(listener: () => void): () => void;
  dispatch(event: GuideEvent): void;
  send(event: GuideEvent): Promise<void>;
  load(): Promise<GuideServer | null>;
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
          () => {},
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

export const guideStore = createGuideStore();
