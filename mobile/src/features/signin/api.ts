/**
 * The calls of the sign-in screen: the website's own (frontend/src/lib/api/auth.ts and dev.ts,
 * synced into `@/lib/api`), so the phone signs in exactly like the website. The phone client
 * keeps the refresh token the answers carry (src/lib/api/client.ts).
 */
export {
  devInbox,
  devLoginAs,
  devPersonas,
  getMe,
  loginWithPassword,
  passwordReset,
  passwordResetStart,
  passwordResetVerify,
  requestOtp,
  toApiError,
  verifyOtp,
  type DevMessage,
  type DevPersona,
} from "@/lib/api";
