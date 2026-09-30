/**
 * Sign-in by phone + SMS code, session restore, profile (api map 2.1, 4.1).
 *
 * The access token lives in the auth store (memory only); the refresh token is
 * the httpOnly `tl_refresh` cookie the backend sets for `X-Client-Type: web`.
 * Every helper here updates the store, so screens only render `useAuth()`.
 */
import { getDeviceKey } from "@/lib/auth/device";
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
export function requestOtp(phone: string, options: AuthCallOptions = {}): Promise<OtpRequestResult> {
  return unwrap(
    api.POST("/api/v1/auth/otp/request", { body: { phone: phone.trim() }, signal: options.signal }),
  );
}

/**
 * `POST /auth/otp/verify {phone, code, device_key, platform: "web"}` + `X-Client-Type:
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
        platform: "web",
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
