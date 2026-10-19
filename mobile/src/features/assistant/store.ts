import { getItem, removeItem, setItem } from "@/lib/storage";

import { chatReducer, initialChatState, type ChatAction, type ChatState } from "./chat";

export const CONVERSATION_KEY = "tl_assistant_conversation";

export function readStoredConversationId(): string | null {
  return getItem(CONVERSATION_KEY);
}

export function storeConversationId(id: string | null): void {
  if (id) setItem(CONVERSATION_KEY, id);
  else removeItem(CONVERSATION_KEY);
}

export type ChatOwner = string | null | undefined;

let state: ChatState | null = null;
let owner: ChatOwner = undefined;
let generation = 0;
const listeners = new Set<() => void>();

function current(): ChatState {
  if (!state) state = { ...initialChatState, conversationId: readStoredConversationId() };
  return state;
}

function emit() {
  for (const listener of listeners) listener();
}

export const chatStore = {
  getSnapshot: (): ChatState => current(),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  dispatch(action: ChatAction): void {
    const next = chatReducer(current(), action);
    if (next === state) return;
    state = next;
    emit();
  },
  generation: (): number => generation,
  claim(next: ChatOwner): void {
    if (next === undefined || next === owner) return;
    const first = owner === undefined;
    owner = next;
    if (first) return;
    storeConversationId(null);
    generation += 1;
    state = chatReducer(current(), { type: "reset", conversationId: null });
    emit();
  },
  reset(): void {
    state = null;
    owner = undefined;
    generation += 1;
    emit();
  },
};
