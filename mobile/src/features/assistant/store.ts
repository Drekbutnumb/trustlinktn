/**
 * The conversation lives for the app's run, outside the screen: leaving the assistant and coming
 * back finds the same thread (the website's panel keeps it while one browses its pages). The
 * conversation id is also kept on the phone, so after the app restarts a signed-in owner gets
 * the thread back (`GET /ai/assistant/conversations/{id}`), like the website's per-tab id.
 * It never holds messages, numbers or links. When the person using the app changes (sign-out,
 * another demo persona), the thread is dropped.
 */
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

/** Who the thread belongs to: a user id, `null` for a visitor, `undefined` before anyone is known. */
export type ChatOwner = string | null | undefined;

let state: ChatState | null = null;
let owner: ChatOwner = undefined;
/** Bumped on every reset: an answer that lands after it belongs to the old thread and is dropped. */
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
  /**
   * The person now using the app. The first one known keeps the thread (it was theirs, or a
   * visitor's); a different one starts from nothing and the kept id is forgotten.
   */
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
  /** Forget everything (tests). */
  reset(): void {
    state = null;
    owner = undefined;
    generation += 1;
    emit();
  },
};
