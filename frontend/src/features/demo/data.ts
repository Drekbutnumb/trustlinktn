/**
 * The demo box's settings, as data (docs/design/signup-desktop.dc.html, bottom-left glass
 * card). Positions and sizes of the corners live in `demo.module.css`.
 */

/**
 * A corner of the viewport: `t` / `b` (top, bottom) + `s` / `e` (inline start, end). Logical,
 * not left / right, so the box follows the page direction: in Arabic the assistant button is
 * bottom-left and "bottom end" still sits above it.
 */
export type DemoCorner = "ts" | "te" | "bs" | "be";

export const DEMO_CORNERS: readonly DemoCorner[] = ["ts", "te", "bs", "be"];

/** The drawing's resting place: bottom-left (bottom start in French / English). */
export const DEFAULT_CORNER: DemoCorner = "bs";

/** The SMS inbox is read every 2 s while the box is open and a full number is typed. */
export const INBOX_POLL_MS = 2000;

/** How many of the newest messages are searched for the number's last SMS. */
export const INBOX_LIMIT = 50;

/**
 * `GET /dev/personas` failing (the backend still starting, ~30 s from cold) is retried; a 404
 * (demo tools off) is an answer and never retried.
 */
export const PROBE_RETRY_MS = 5000;
export const PROBE_RETRIES = 12;

/** Pixels the pointer must travel before a press on the handle becomes a drag. */
export const DRAG_THRESHOLD_PX = 4;

/** Per-viewer convenience (fold state and corner), in `localStorage`. */
export const STORAGE_KEY = "tl-demo-box";

/**
 * API error codes "Se connecter en tant que" can show, message `demo.errors.<code>`; any other
 * code shows `demo.errors.unknown` with the code itself.
 */
export const LOGIN_ERROR_CODES = [
  "persona_not_found",
  "no_account",
  "account_inactive",
  "rate_limited",
  "network_error",
] as const;

export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];
