import type { IconName } from "@/components/ui";

export const PLACES = ["bio", "post", "description"] as const;
export type PlaceId = (typeof PLACES)[number];

export const READS = [
  { id: "open", delay: "0.1s" },
  { id: "read", delay: "0.8s" },
  { id: "search", delay: "1.5s" },
] as const;

export const ALREADY_VERIFIED = ["phone", "name"] as const;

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

export const CODE_LENGTH = 6;

export const CODE_VALID_HOURS = 48;

export const CHECK_POLL_MS = 3000;

export const FLASH_MS = 1800;

export const SHOT_ACCEPT = "image/png,image/jpeg,image/webp";
export const SHOT_MIMES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
export const SHOT_DEFAULT_MAX_MB = 10;
export const SHOT_KIND = "profile_screenshot";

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
