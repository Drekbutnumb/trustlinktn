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
  store?: AuthStore;
}

export function requestOtp(
  phone: string,
  options: AuthCallOptions = {},
): Promise<OtpRequestResult> {
  return unwrap(
    api.POST("/api/v1/auth/otp/request", { body: { phone: phone.trim() }, signal: options.signal }),
  );
}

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

export async function getMe(options: AuthCallOptions = {}): Promise<Me> {
  const store = options.store ?? authStore;
  const me = await unwrap(api.GET("/api/v1/me", { signal: options.signal }));
  store.setUser(me);
  return me;
}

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

export async function signInWithOtp(
  phone: string,
  code: string,
  options: AuthCallOptions = {},
): Promise<SignInResult> {
  const tokens = await verifyOtp(phone, code, options);
  const me = await getMe(options);
  return { tokens, me };
}

export function refresh(options: AuthCallOptions = {}): Promise<TokenOut | null> {
  return refreshSession({ store: options.store });
}

export async function restoreSession(options: AuthCallOptions = {}): Promise<Me | null> {
  const store = options.store ?? authStore;
  const tokens = await refreshSession({ store });
  if (!tokens) return null;
  try {
    return await getMe(options);
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.status === 401 || apiError.status === 403) {
      if (apiError.code !== ApiErrorCode.accountInactive) store.markSignedOut();
      return null;
    }
    throw apiError;
  }
}

export async function logout(options: AuthCallOptions = {}): Promise<void> {
  const store = options.store ?? authStore;
  try {
    await unwrap(api.POST("/api/v1/auth/logout", { signal: options.signal }));
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.status !== 401 && !apiError.isNetworkError) throw apiError;
  } finally {
    store.markSignedOut();
  }
}

export type SignupForm = Omit<Schemas["SignupIn"], "signup_token" | "device_key" | "platform">;
export type SignupResult = Schemas["SignupOut"];
export type SignupChallenge = Schemas["SignupChallengeOut"];
export type NicknameAvailability = Schemas["NicknameAvailableOut"];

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

export type ResetToken = Schemas["ResetTokenOut"];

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

export async function verifyStaffCode(
  staffToken: string,
  code: string,
  options: AuthCallOptions = {},
): Promise<TokenOut> {
  const store = options.store ?? authStore;
  const tokens = await unwrap(
    api.POST("/api/v1/auth/staff/verify", {
      body: {
        staff_token: staffToken,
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
