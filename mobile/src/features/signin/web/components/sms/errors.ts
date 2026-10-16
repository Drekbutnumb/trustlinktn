// SYNCED FROM frontend/src/features/signin/components/sms/errors.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Which `signin.errors.<code>` text an error line of the "Code SMS" tab or of "Mot de passe
 * oublié" shows. The API answers with codes (api map 2.1, 2.2); any other code falls back to
 * `unknown`, so a new backend code never prints a raw key. `otp_invalid` / `otp_locked` /
 * `no_account` have their own states (red boxes, resend, the sign-up notice) and only fall
 * here when they come without them.
 */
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
] as const;

export type SigninErrorKey = (typeof SIGNIN_ERROR_CODES)[number] | "unknown";

export function signinErrorKey(code: string): SigninErrorKey {
  return (SIGNIN_ERROR_CODES as readonly string[]).includes(code)
    ? (code as SigninErrorKey)
    : "unknown";
}

/** Password refusals of `POST /auth/password/reset`: shown under the new password field. */
export const PASSWORD_ERROR_CODES: ReadonlySet<string> = new Set([
  "password_too_short",
  "password_too_long",
  "password_too_common",
  "password_contains_personal",
]);
