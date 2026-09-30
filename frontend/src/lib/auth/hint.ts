/**
 * "This browser holds a session" marker: one localStorage flag, written when the session
 * store becomes `signed_in` and removed when it becomes `signed_out` (`AuthProvider` mirrors
 * the store into it).
 *
 * Why: the only proof of a session is the httpOnly `tl_refresh` cookie, which scripts cannot
 * see. Without the marker the app start has to ask `POST /auth/refresh` for every visitor, and
 * for an anonymous one the backend answers `401 missing refresh token`, which the browser
 * prints as a red console error on every page load.
 *
 * It is not a secret and not a credential (like the device key in device.ts): it holds no
 * token, no phone number, nothing about the account. A forged or stale marker only costs one
 * refresh call that answers 401; a missing one (storage cleared while the cookie lives) only
 * means signing in again. The cookie stays the single source of truth for the session itself.
 */
export const SESSION_HINT_KEY = "tl_session_hint";
const PRESENT = "1";

/**
 * - `present`: a session was opened in this browser and not closed: try the refresh cookie.
 * - `absent`: never signed in here, or signed out: there is nothing to restore.
 * - `unavailable`: storage cannot be read (server, blocked storage): only the cookie can tell.
 */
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
  } catch {
    // Blocked storage: `readSessionHint()` answers "unavailable" and the cookie is asked.
  }
}
