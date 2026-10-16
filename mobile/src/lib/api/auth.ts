// SYNCED FROM frontend/src/lib/api/auth.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Sign-in by phone + SMS code, session restore, profile (api map 2.1, 4.1).
 *
 * The access token lives in the auth store (memory only); the refresh token is
 * the httpOnly `tl_refresh` cookie the backend sets for `X-Client-Type: web`.
 * Every helper here updates the store, so screens only render `useAuth()`.
 */
import { APP_PLATFORM, getDeviceKey } from "@/lib/auth/device";
import { authStore, type AuthStore, type AuthUser } from "@/lib/auth/session";

import { api, unwrap } from "./client";
import { ApiErrorCode, toApiError } from "./errors";
import { refreshSession, type TokenOut } from "./refresh";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type { TokenOut };
export type Me = AuthUser;
export type MeUpdate = Schemas["MeUpdateIn"];
export type OtpRequestResult = Schemas["OtpRequestOut"];
export type Language = "ar" | "fr" | "en";

export interface AuthCallOptions {
  signal?: AbortSignal;
  /** Tests: a store other than the app-wide one. */
  store?: AuthStore;
}

/**
 * `POST /auth/otp/request {phone}` -> 202 `{expires_in}` (300 s). Same answer whether
 * the number has an account (no enumeration). Any usual writing; Tunisian by default.
 *
 * Errors: `invalid_identifier` 422, `rate_limited` 429 (3 codes / 10 min, 10 / day
 * per number, 20 / hour per IP).
 */
export function requestOtp(
  phone: string,
  options: AuthCallOptions = {},
): Promise<OtpRequestResult> {
  return unwrap(
    api.POST("/api/v1/auth/otp/request", { body: { phone: phone.trim() }, signal: options.signal }),
  );
}

/**
 * `POST /auth/otp/verify {phone, code, device_key, platform: APP_PLATFORM}` + `X-Client-Type:
 * web` -> `{access_token, expires_in, user_id, role, is_new}` + the refresh cookie.
 * Stores the access token. `is_new` = show the name / language step (4.1).
 *
 * Errors: `otp_invalid` 401 (wrong or expired code), `otp_locked` 401 (too many
 * tries: request a new code), `account_inactive` 403, `invalid_identifier` 422.
 */
export async function verifyOtp(
  phone: string,
  code: string,
  options: AuthCallOptions = {},
): Promise<TokenOut> {
  const store = options.store ?? authStore;
  const tokens = await unwrap(
    api.POST("/api/v1/auth/otp/verify", {
      body: {
        phone: phone.trim(),
        code: code.replace(/\s+/g, ""),
        device_key: getDeviceKey(),
        platform: APP_PLATFORM,
      },
      signal: options.signal,
    }),
  );
  store.setToken(tokens.access_token);
  return tokens;
}

/** `GET /me` (2.1): profile with masked phone, role, status, menu flags. Updates the store. */
export async function getMe(options: AuthCallOptions = {}): Promise<Me> {
  const store = options.store ?? authStore;
  const me = await unwrap(api.GET("/api/v1/me", { signal: options.signal }));
  store.setUser(me);
  return me;
}

/**
 * `PATCH /me {display_name?, language?, preferences?}`: send only what changes.
 * Errors: `phone_number_not_allowed` / `accusation_not_allowed` 422 on the display
 * name (with `field` and `spans` in `details`).
 */
export async function updateMe(patch: MeUpdate, options: AuthCallOptions = {}): Promise<Me> {
  const store = options.store ?? authStore;
  const me = await unwrap(api.PATCH("/api/v1/me", { body: patch, signal: options.signal }));
  store.setUser(me);
  return me;
}

export interface SignInResult {
  tokens: TokenOut;
  me: Me;
}

/** Verify the code, then load the profile: the whole sign-in step in one call. */
export async function signInWithOtp(
  phone: string,
  code: string,
  options: AuthCallOptions = {},
): Promise<SignInResult> {
  const tokens = await verifyOtp(phone, code, options);
  const me = await getMe(options);
  return { tokens, me };
}

/**
 * `POST /auth/refresh` (no body, cookie) -> new access token + rotated cookie.
 * Single-flight, `refresh_superseded` retried once. `null` = no session.
 */
export function refresh(options: AuthCallOptions = {}): Promise<TokenOut | null> {
  return refreshSession({ store: options.store });
}

/**
 * App start (api map section 0 "App start"): turn the refresh cookie back into a
 * session and load `/me`. Resolves `null` when there is no session (the store is
 * then `signed_out`). Throws only when the backend is unreachable.
 */
export async function restoreSession(options: AuthCallOptions = {}): Promise<Me | null> {
  const store = options.store ?? authStore;
  const tokens = await refreshSession({ store });
  if (!tokens) return null;
  try {
    return await getMe(options);
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.status === 401 || apiError.status === 403) {
      // A token that cannot read /me is no session (e.g. account_inactive on refresh).
      if (apiError.code !== ApiErrorCode.accountInactive) store.markSignedOut();
      return null;
    }
    throw apiError;
  }
}

/**
 * `POST /auth/logout` (Bearer) -> 204, cookie cleared. The local session is dropped
 * even when the call fails (the server session may already be gone).
 */
export async function logout(options: AuthCallOptions = {}): Promise<void> {
  const store = options.store ?? authStore;
  try {
    await unwrap(api.POST("/api/v1/auth/logout", { signal: options.signal }));
  } catch (error) {
    const apiError = toApiError(error);
    // Already signed out, or the API is unreachable (a proxy 5xx, not only status 0).
    if (apiError.status !== 401 && !apiError.isNetworkError) throw apiError;
  } finally {
    store.markSignedOut();
  }
}

// ---------- sign-up (api map 4.0) ----------

export type SignupForm = Omit<Schemas["SignupIn"], "signup_token" | "device_key" | "platform">;
export type SignupResult = Schemas["SignupOut"];
export type SignupChallenge = Schemas["SignupChallengeOut"];
export type NicknameAvailability = Schemas["NicknameAvailableOut"];

/**
 * `POST /auth/signup/start {phone}` -> 202 `{expires_in}`. Tunisian numbers only. Same answer
 * whether the number has an account (no enumeration before the code is proven).
 *
 * Errors: `phone_not_tunisian` / `invalid_identifier` 422, `rate_limited` 429.
 */
export function signupStart(
  phone: string,
  options: AuthCallOptions = {},
): Promise<OtpRequestResult> {
  return unwrap(
    api.POST("/api/v1/auth/signup/start", {
      body: { phone: phone.trim() },
      signal: options.signal,
    }),
  );
}

/**
 * `POST /auth/signup/verify-phone {phone, code}` -> `{signup_token, expires_in}` (single use).
 *
 * Errors: `otp_invalid` 401 (`details.attempts_left`), `otp_locked` 401, `account_exists` 409
 * (only after the code is proven: offer sign-in).
 */
export function signupVerifyPhone(
  phone: string,
  code: string,
  options: AuthCallOptions = {},
): Promise<Schemas["SignupTokenOut"]> {
  return unwrap(
    api.POST("/api/v1/auth/signup/verify-phone", {
      body: { phone: phone.trim(), code: code.replace(/\s+/g, "") },
      signal: options.signal,
    }),
  );
}

/**
 * `POST /auth/signup` -> 201 signed in (refresh cookie for web) + `email_verification_sent`,
 * `store_challenge` (store accounts). Stores the access token; `getMe()` fills the user.
 * A refused form can be fixed and resent with the same token.
 *
 * Errors: `signup_token_invalid` 401; 409 `account_exists` / `nickname_taken` / `email_taken` /
 * `store_already_verified`; 422 `full_name_invalid`, `nickname_invalid` / `nickname_reserved` /
 * `nickname_not_allowed`, `email_invalid`, `password_too_short` / `password_too_long` /
 * `password_too_common` / `password_contains_personal`, `store_url_required`, `not_a_store`,
 * `profile_link_needed`, `invalid_identifier`.
 */
export async function signup(
  signupToken: string,
  form: SignupForm,
  options: AuthCallOptions = {},
): Promise<SignupResult> {
  const store = options.store ?? authStore;
  const result = await unwrap(
    api.POST("/api/v1/auth/signup", {
      body: { ...form, signup_token: signupToken, device_key: getDeviceKey(), platform: APP_PLATFORM },
      signal: options.signal,
    }),
  );
  store.setToken(result.access_token);
  return result;
}

/** `GET /auth/nickname-available?nickname=` -> `{available, reason}` (30 / min per IP). */
export function nicknameAvailable(
  nickname: string,
  options: AuthCallOptions = {},
): Promise<NicknameAvailability> {
  return unwrap(
    api.GET("/api/v1/auth/nickname-available", {
      params: { query: { nickname } },
      signal: options.signal,
    }),
  );
}

// ---------- password sign-in + reset (sign-in page) ----------

export type ResetToken = Schemas["ResetTokenOut"];

/**
 * `POST /auth/login {identifier, password}` (phone or e-mail) -> tokens + the refresh cookie
 * (web). Stores the access token; call `getMe()` after.
 *
 * Errors: `invalid_credentials` 401 (same for an unknown account and a wrong password),
 * `rate_limited` 429 (`retryAfterSeconds`: too many failures for this identifier),
 * `account_inactive` 403, `invalid_identifier` 422.
 */
export async function loginWithPassword(
  identifier: string,
  password: string,
  options: AuthCallOptions = {},
): Promise<TokenOut> {
  const store = options.store ?? authStore;
  const tokens = await unwrap(
    api.POST("/api/v1/auth/login", {
      body: {
        identifier: identifier.trim(),
        password,
        device_key: getDeviceKey(),
        platform: APP_PLATFORM,
      },
      signal: options.signal,
    }),
  );
  store.setToken(tokens.access_token);
  return tokens;
}

/** `POST /auth/password/reset/start {phone}` -> 202 `{expires_in}` (same answer for any number). */
export function passwordResetStart(
  phone: string,
  options: AuthCallOptions = {},
): Promise<OtpRequestResult> {
  return unwrap(
    api.POST("/api/v1/auth/password/reset/start", {
      body: { phone: phone.trim() },
      signal: options.signal,
    }),
  );
}

/**
 * `POST /auth/password/reset/verify {phone, code}` -> `{reset_token, expires_in}`.
 * Errors: `otp_invalid` (`details.attempts_left`), `otp_locked`, `no_account` 404.
 */
export function passwordResetVerify(
  phone: string,
  code: string,
  options: AuthCallOptions = {},
): Promise<ResetToken> {
  return unwrap(
    api.POST("/api/v1/auth/password/reset/verify", {
      body: { phone: phone.trim(), code: code.replace(/\s+/g, "") },
      signal: options.signal,
    }),
  );
}

/**
 * `POST /auth/password/reset {reset_token, password}` -> signed in (other sessions signed out).
 * Errors: `reset_token_invalid` 401, `password_too_short` / `password_too_long` /
 * `password_too_common` / `password_contains_personal` 422.
 */
export async function passwordReset(
  resetToken: string,
  password: string,
  options: AuthCallOptions = {},
): Promise<TokenOut> {
  const store = options.store ?? authStore;
  const tokens = await unwrap(
    api.POST("/api/v1/auth/password/reset", {
      body: { reset_token: resetToken, password, device_key: getDeviceKey(), platform: APP_PLATFORM },
      signal: options.signal,
    }),
  );
  store.setToken(tokens.access_token);
  return tokens;
}
