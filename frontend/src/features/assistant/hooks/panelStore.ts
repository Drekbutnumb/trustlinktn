"use client";

import { useSyncExternalStore } from "react";

export interface AssistantPanelState {
  readonly open: boolean;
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
  reset(): void {
    set(CLOSED);
  },
};

export function useAssistantPanel(): AssistantPanelState {
  return useSyncExternalStore(
    assistantPanel.subscribe,
    assistantPanel.getSnapshot,
    assistantPanel.getServerSnapshot,
  );
}
