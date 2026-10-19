import { authStore } from "@/lib/auth/session";

import { getMe, type AuthCallOptions, type SignInResult } from "./auth";
import { api, unwrap, unwrapOptional } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type DevPersona = Schemas["PersonaOut"];
export type DevMessage = Schemas["DevMessageOut"];

export function devPersonas(
  options: Pick<AuthCallOptions, "signal"> = {},
): Promise<DevPersona[] | null> {
  return unwrapOptional(api.GET("/api/v1/dev/personas", { signal: options.signal }));
}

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
  persona?: string;
  limit?: number;
}

export function devInbox(options: DevInboxOptions = {}): Promise<DevMessage[]> {
  return unwrap(
    api.GET("/api/v1/dev/inbox", {
      params: { query: { persona: options.persona, limit: options.limit } },
      signal: options.signal,
    }),
  );
}
