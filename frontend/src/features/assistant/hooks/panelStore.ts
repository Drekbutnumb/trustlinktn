"use client";

/**
 * The assistant panel's open state, shared by its two doors: the round button (`md` and
 * up, mounted with the panel in `AssistantBubble`) and the row of the phone menu sheet
 * (`AssistantMenuEntry`, mounted inside the header). They live in different parts of the
 * layout, so the state is a tiny module store read with `useSyncExternalStore` instead of
 * a `useState` in the bubble.
 *
 * `offered` is written by the bubble only (it owns the module probe and the chat): true
 * once the AI module answered and no call said 404 since. The menu row shows nothing until
 * then, exactly like the round button.
 */
import { useSyncExternalStore } from "react";

export interface AssistantPanelState {
  /** The chat panel is on screen. */
  readonly open: boolean;
  /** The assistant may be offered (module probed and on; a mounted bubble will open it). */
  readonly offered: boolean;
}

const CLOSED: AssistantPanelState = Object.freeze({ open: false, offered: false });

let state: AssistantPanelState = CLOSED;
const listeners = new Set<() => void>();

function set(next: AssistantPanelState) {
  if (next.open === state.open && next.offered === state.offered) return;
  state = Object.freeze(next);
  for (const listener of listeners) listener();
}

export const assistantPanel = {
  getSnapshot: (): AssistantPanelState => state,
  getServerSnapshot: (): AssistantPanelState => CLOSED,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  setOpen(open: boolean): void {
    set({ ...state, open });
  },
  setOffered(offered: boolean): void {
    set({ ...state, offered });
  },
  /** Closed and not offered (the bubble unmounted; between tests). */
  reset(): void {
    set(CLOSED);
  },
};

/** Subscribes a component to the panel state (server and first client render: closed). */
export function useAssistantPanel(): AssistantPanelState {
  return useSyncExternalStore(
    assistantPanel.subscribe,
    assistantPanel.getSnapshot,
    assistantPanel.getServerSnapshot,
  );
}
