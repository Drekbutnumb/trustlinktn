"use client";

/**
 * The `signup.errors.<code>` texts the profile form and the ending card can show (api map 4.0:
 * the sign-up form's field errors, the e-mail resend, the store check, the screenshot import).
 * Any other code falls back to `unknown`, so a new backend code never prints a raw key.
 */
import { useTranslations } from "next-intl";

export const PROFILE_ERROR_CODES = [
  "full_name_invalid",
  "nickname_invalid",
  "nickname_reserved",
  "nickname_not_allowed",
  "nickname_taken",
  "email_invalid",
  "email_taken",
  "password_too_short",
  "password_too_long",
  "password_too_common",
  "password_contains_personal",
  "store_url_required",
  "not_a_store",
  "profile_link_needed",
  "store_already_verified",
  "invalid_identifier",
  "store_name_required",
  "store_name_taken",
  "store_name_invalid",
  "phone_number_not_allowed",
  "accusation_not_allowed",
  "email_unavailable",
  "email_already_verified",
  "no_email",
  // The screenshot import and its hand-over to the moderators (uploads, api map 2.4 and 6.1).
  "invalid_file_type",
  "file_too_large",
  "upload_missing",
  "upload_mismatch",
  "evidence_rejected",
  "evidence_invalid",
  "challenge_closed",
  "challenge_expired",
  "not_found",
  "network_error",
  "rate_limited",
  "internal_error",
  "invalid_input",
] as const;

export type ProfileErrorKey = (typeof PROFILE_ERROR_CODES)[number] | "unknown";

export function isProfileErrorCode(code: string): code is (typeof PROFILE_ERROR_CODES)[number] {
  return (PROFILE_ERROR_CODES as readonly string[]).includes(code);
}

export function profileErrorKey(code: string): ProfileErrorKey {
  return isProfileErrorCode(code) ? code : "unknown";
}

/** `code -> text`, in the page's language. */
export function useErrorText(): (code: string) => string {
  const t = useTranslations("signup.errors");
  return (code) => t(profileErrorKey(code));
}
