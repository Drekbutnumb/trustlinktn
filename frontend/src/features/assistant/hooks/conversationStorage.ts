/**
 * The conversation id is kept per tab (sessionStorage) so a reload continues the
 * same thread on the backend (api map 11.1: "keep conversation_id for the tab").
 * It is a convenience only: storage may be blocked (private mode), and the app
 * behaves the same without it. It never holds messages, numbers or links.
 */
export const CONVERSATION_STORAGE_KEY = "tl-assistant-conversation";

export function readStoredConversationId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeConversationId(id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) window.sessionStorage.setItem(CONVERSATION_STORAGE_KEY, id);
    else window.sessionStorage.removeItem(CONVERSATION_STORAGE_KEY);
  } catch {
    // Storage blocked: the thread simply is not remembered across reloads.
  }
}
