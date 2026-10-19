// SYNCED FROM frontend/src/features/setup/components/window/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The verification window's lists (drawing start-desktop, `w.*`): adding a place, a line of the
 * scanner's reading or an error line is adding one item here and its words in
 * `messages/setup-window.json` under the same key (`setup.window.<list>.<id>`).
 */
import type { IconName } from "@/components/ui";

/** "OÙ LE METTRE": where the code can go on the page (drawing `PLACES`). Words: `places.<id>`. */
export const PLACES = ["bio", "post", "description"] as const;
export type PlaceId = (typeof PLACES)[number];

/** The scanner's reading, line by line, with the drawing's entrance delays (`w.reads`). */
export const READS = [
  { id: "open", delay: "0.1s" },
  { id: "read", delay: "0.8s" },
  { id: "search", delay: "1.5s" },
] as const;

/** "CE QUI A DÉJÀ ÉTÉ VÉRIFIÉ" for a store born here (drawing `w.pre`). */
export const ALREADY_VERIFIED = ["phone", "name"] as const;

/** The three small steps of a status the window shows (drawing `tape.how`), "✓" = already done. */
export const STATUS_STEPS = {
  review: [
    { id: "imported", mark: "✓" },
    { id: "looks", mark: "2" },
    { id: "answer", mark: "3" },
  ],
  reviewPage: [
    { id: "found", mark: "✓" },
    { id: "looks", mark: "2" },
    { id: "answer", mark: "3" },
  ],
  taken: [
    { id: "other", mark: "1" },
    { id: "yours", mark: "2" },
    { id: "together", mark: "3" },
  ],
} as const;

/** The six code boxes of the e-mail (drawing `w.boxes`). */
export const CODE_LENGTH = 6;

/** A code on a page is valid this long (drawing: "valable 48 h"): the full turn of the ring. */
export const CODE_VALID_HOURS = 48;

/** While the page is being read, `GET /me/store` is asked again this often (api map 6.1: ~3 s). */
export const CHECK_POLL_MS = 3000;

/** "Copié ✓" / "renvoyé ✓" stay this long (drawing: 1.8 s). */
export const FLASH_MS = 1800;

/** The screenshot: what the picker offers and the drawing's size line ("PNG ou JPG · 10 Mo"). */
export const SHOT_ACCEPT = "image/png,image/jpeg,image/webp";
export const SHOT_MIMES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
export const SHOT_DEFAULT_MAX_MB = 10;
/** The evidence kind of the store page's screenshot (`reference.evidence_kinds`). */
export const SHOT_KIND = "profile_screenshot";

/**
 * The error lines the window words itself (`errors.<line>`), by backend code. Any other code says
 * `errors.generic`; `rate_limited` counts down (`errors.rate_limited`); `store_already_verified`
 * is not a line: the window shows "Cette page est déjà vérifiée par quelqu'un d'autre".
 */
export const ERROR_LINES = {
  email_code_invalid: "email_code_invalid",
  too_many_checks: "too_many_checks",
  challenge_expired: "challenge_expired",
  challenge_closed: "challenge_closed",
  evidence_invalid: "evidence_invalid",
  invalid_file_type: "invalid_file_type",
  invalid_kind: "invalid_file_type",
  file_too_large: "file_too_large",
  upload_missing: "upload_failed",
  upload_mismatch: "upload_failed",
  evidence_rejected: "upload_failed",
  email_unavailable: "email_unavailable",
  no_email: "no_email",
  not_a_store: "not_a_store",
  profile_link_needed: "profile_link_needed",
  network_error: "network_error",
} as const satisfies Record<string, string>;

export type ErrorLine = (typeof ERROR_LINES)[keyof typeof ERROR_LINES] | "generic";

/** Icons of the window (the shared table, `@/components/ui/icons`). */
export const WINDOW_ICONS = {
  notFound: "search",
  shot: "picture",
  note: "hour",
  limits: "shieldPlain",
  tick: "check",
  close: "close",
  tagPage: "verify",
  tagHere: "rings",
  review: "hour",
  taken: "padlock",
} as const satisfies Record<string, IconName>;
