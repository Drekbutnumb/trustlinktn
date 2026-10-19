export const SIGNIN_ERROR_CODES = [
  "otp_invalid",
  "otp_locked",
  "no_account",
  "phone_not_tunisian",
  "invalid_identifier",
  "rate_limited",
  "account_inactive",
  "reset_token_invalid",
  "password_too_short",
  "password_too_long",
  "password_too_common",
  "password_contains_personal",
  "network_error",
  "service_unavailable",
  "internal_error",
  "invalid_input",
  "staff_password_required",
  "staff_reset_blocked",
  "staff_token_invalid",
] as const;

export type SigninErrorKey = (typeof SIGNIN_ERROR_CODES)[number] | "unknown";

export function signinErrorKey(code: string): SigninErrorKey {
  return (SIGNIN_ERROR_CODES as readonly string[]).includes(code)
    ? (code as SigninErrorKey)
    : "unknown";
}

export const PASSWORD_ERROR_CODES: ReadonlySet<string> = new Set([
  "password_too_short",
  "password_too_long",
  "password_too_common",
  "password_contains_personal",
]);
