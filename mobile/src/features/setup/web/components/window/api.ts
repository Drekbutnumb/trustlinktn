// SYNCED FROM frontend/src/features/setup/components/window/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The verification window's own call: the 6-digit code of the e-mail of a store born here.
 *
 * `POST /api/v1/auth/email/verify-code {code}` → `{verified, native_store_verified}` (the same
 * answer as the link, `EmailVerifyOut`). Errors: `400 email_code_invalid`, `429 rate_limited`
 * (with the retry delay), `409 email_already_verified`, `400 no_email`.
 */
import { api, unwrap, type components } from "@/lib/api";

export type EmailCodeResult = components["schemas"]["EmailVerifyOut"];

/** "Confirmer" (or the sixth digit): the code of the message. Throws an `ApiError`. */
export function verifyEmailCode(code: string): Promise<EmailCodeResult> {
  return unwrap(api.POST("/api/v1/auth/email/verify-code", { body: { code } }));
}
