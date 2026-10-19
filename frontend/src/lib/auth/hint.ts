export const SESSION_HINT_KEY = "tl_session_hint";
const PRESENT = "1";

export type SessionHint = "present" | "absent" | "unavailable";

export function readSessionHint(): SessionHint {
  if (typeof window === "undefined") return "unavailable";
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === PRESENT ? "present" : "absent";
  } catch {
    return "unavailable";
  }
}

export function writeSessionHint(present: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (present) window.localStorage.setItem(SESSION_HINT_KEY, PRESENT);
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {}
}
