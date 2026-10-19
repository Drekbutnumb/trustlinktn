export type DemoCorner = "ts" | "te" | "bs" | "be";

export const DEMO_CORNERS: readonly DemoCorner[] = ["ts", "te", "bs", "be"];

export const DEFAULT_CORNER: DemoCorner = "bs";

export const INBOX_POLL_MS = 2000;

export const INBOX_LIMIT = 50;

export const PROBE_RETRY_MS = 5000;
export const PROBE_RETRIES = 12;

export const DRAG_THRESHOLD_PX = 4;

export const STORAGE_KEY = "tl-demo-box";

export const LOGIN_ERROR_CODES = [
  "persona_not_found",
  "no_account",
  "account_inactive",
  "rate_limited",
  "network_error",
] as const;

export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];
