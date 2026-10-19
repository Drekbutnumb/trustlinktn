export const RECORDER_CODECS: Readonly<Record<string, readonly string[]>> = {
  "video/mp4": ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4"],
  "video/webm": ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"],
};

export const RECORDER_WARN_SECONDS = 10;

export const KEEP_TIPS = ["confirmation", "payment", "link", "unboxing"] as const;
export type KeepTip = (typeof KEEP_TIPS)[number];

export const FIRST_KINDS = ["chat_screenshot", "payment_receipt", "listing_screenshot"] as const;

export const PURCHASES_PAGE = 20;

export const PICK_MAX = 10;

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
