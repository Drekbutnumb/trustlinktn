// SYNCED FROM frontend/src/lib/api/dev.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Demo tools (backend `app/api/v1/dev.py`): dev only. The backend answers these routes only
 * with `APP_ENV=dev` and `DEMO_TOOLS` on; everywhere else each one is a `404`, so a screen
 * that probes `GET /dev/personas` and gets `null` shows no demo tool at all.
 *
 * - `devPersonas()`: the demo accounts of `app/demo/personas.py`, in that order;
 * - `devLoginAs(key)`: sign in as one without an SMS code (same answer as `/auth/otp/verify`:
 *   access token in the auth store, refresh cookie for `X-Client-Type: web`), then `GET /me`;
 * - `devInbox()`: the last SMS / WhatsApp / e-mail messages the app sent, newest first.
 */
import { authStore } from "@/lib/auth/session";

import { getMe, type AuthCallOptions, type SignInResult } from "./auth";
import { api, unwrap, unwrapOptional } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type DevPersona = Schemas["PersonaOut"];
export type DevMessage = Schemas["DevMessageOut"];

/**
 * `GET /dev/personas` -> the demo accounts, or `null` when the demo tools are off (404).
 * `can_sign_in` is false for a number without an account (a delivery agent, a chat number).
 */
export function devPersonas(
  options: Pick<AuthCallOptions, "signal"> = {},
): Promise<DevPersona[] | null> {
  return unwrapOptional(api.GET("/api/v1/dev/personas", { signal: options.signal }));
}

/**
 * `POST /dev/login-as {key}` -> tokens (stored like `verifyOtp`), then `GET /me`.
 *
 * Errors: `persona_not_found` 404, `no_account` 422 (a number without an account),
 * `account_inactive` 403, and `not_found` 404 when the demo tools are off.
 */
export async function devLoginAs(
  key: string,
  options: AuthCallOptions = {},
): Promise<SignInResult> {
  const store = options.store ?? authStore;
  const tokens = await unwrap(
    api.POST("/api/v1/dev/login-as", { body: { key }, signal: options.signal }),
  );
  store.setToken(tokens.access_token);
  const me = await getMe(options);
  return { tokens, me };
}

export interface DevInboxOptions extends Pick<AuthCallOptions, "signal"> {
  /** Only the messages sent to this persona's number (a persona key, not a number). */
  persona?: string;
  /** 1 to 100 (backend default 100). */
  limit?: number;
}

/**
 * `GET /dev/inbox?persona=&limit=` -> the messages the app sent, newest first: `{at, channel
 * (sms | whatsapp | email), to (E.164 or the address), persona (key or null), text}`.
 *
 * Errors: `persona_not_found` 404.
 */
export function devInbox(options: DevInboxOptions = {}): Promise<DevMessage[]> {
  return unwrap(
    api.GET("/api/v1/dev/inbox", {
      params: { query: { persona: options.persona, limit: options.limit } },
      signal: options.signal,
    }),
  );
}
