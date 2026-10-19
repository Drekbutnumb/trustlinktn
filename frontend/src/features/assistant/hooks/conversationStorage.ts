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
  } catch {}
}
