// SYNCED FROM frontend/src/features/proofs/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The locker's data arrays (adding one = adding an item; no DOM or React here: the phone app
 * syncs this file). The kinds, limits and recording kinds themselves come from
 * `GET /proofs/reference` (settings rows), never from here.
 */

/** The container variants the recorder tries for each type the server takes, best first. */
export const RECORDER_CODECS: Readonly<Record<string, readonly string[]>> = {
  "video/mp4": ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4"],
  "video/webm": ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"],
};

/** Seconds left at which the countdown turns red. */
export const RECORDER_WARN_SECONDS = 10;

/** What to keep before any problem: the empty locker's list (words in `proofs.empty.items`). */
export const KEEP_TIPS = ["confirmation", "payment", "link", "unboxing"] as const;
export type KeepTip = (typeof KEEP_TIPS)[number];

/** The kinds offered first when a file is added (the others follow, in the reference's order). */
export const FIRST_KINDS = ["chat_screenshot", "payment_receipt", "listing_screenshot"] as const;

/** Purchases asked per page. */
export const PURCHASES_PAGE = 20;

/** The files the "Depuis mes preuves" picker may send at once (a claim entry takes ten). */
export const PICK_MAX = 10;

/** The codes the keep window words itself (`proofs.keep.errors.*`); others use `errors.codes`. */
export const KEEP_ERRORS = [
  "not_a_store",
  "store_or_label_required",
  "invalid_date",
  "proof_files_full",
  "kind_not_kept",
  "evidence_invalid",
  "file_too_large",
  "invalid_file_type",
] as const;
export type KeepError = (typeof KEEP_ERRORS)[number];

/** The codes the recorder words itself (`proofs.recorder.errors.*`); any other is "generic". */
export const RECORDER_ERRORS = [
  "camera_denied",
  "no_recorder",
  "empty_recording",
  "recording_too_late",
  "recording_expired",
  "order_state_invalid",
  "proof_files_full",
  "rate_limited",
] as const;
export type RecorderError = (typeof RECORDER_ERRORS)[number];
