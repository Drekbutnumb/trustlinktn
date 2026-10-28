import { getDeviceKey } from "@/lib/auth/device";
import { authStore } from "@/lib/auth/session";

import { api, unwrap } from "./client";
import type { TokenOut } from "./refresh";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type StaffAccessInfo = Schemas["AccessOut"];
export type StaffAccountInfo = Schemas["StaffAccountOut"];
export type StaffAccountInput = Schemas["StaffAccountIn"];
export type StaffAccountPatch = Schemas["StaffAccountPatchIn"];
export type CodeStarted = Schemas["CodeStartOut"];

export interface StaffCallOptions {
  signal?: AbortSignal;
}

export async function staffSignIn(email: string, password: string): Promise<TokenOut> {
  const tokens = await unwrap(
    api.POST("/api/v1/auth/staff/sign-in", {
      body: { email: email.trim(), password, device_key: getDeviceKey(), platform: "web" },
    }),
  );
  authStore.setToken(tokens.access_token);
  return tokens;
}

export async function staffVerify(staffToken: string, code: string): Promise<TokenOut> {
  const tokens = await unwrap(
    api.POST("/api/v1/auth/staff/verify", {
      body: {
        staff_token: staffToken,
        code: code.replace(/\s+/g, ""),
        device_key: getDeviceKey(),
        platform: "web",
      },
    }),
  );
  authStore.setToken(tokens.access_token);
  return tokens;
}

export function getStaffAccess(options: StaffCallOptions = {}): Promise<StaffAccessInfo> {
  return unwrap(api.GET("/api/v1/staff/me/access", { signal: options.signal }));
}

export function startEmailCode(): Promise<CodeStarted> {
  return unwrap(api.POST("/api/v1/staff/me/email-code/start"));
}

export function confirmEmailCode(code: string): Promise<StaffAccessInfo> {
  return unwrap(api.POST("/api/v1/staff/me/email-code/confirm", { body: { code } }));
}

export function turnOffEmailCode(password: string): Promise<StaffAccessInfo> {
  return unwrap(api.POST("/api/v1/staff/me/email-code/off", { body: { password } }));
}

export function changeStaffPassword(current: string, next: string) {
  return unwrap(
    api.POST("/api/v1/staff/me/password", {
      body: { current_password: current, new_password: next },
    }),
  );
}

export function listStaffAccounts(options: StaffCallOptions = {}): Promise<StaffAccountInfo[]> {
  return unwrap(api.GET("/api/v1/admin/staff-accounts", { signal: options.signal }));
}

export function createStaffAccount(body: StaffAccountInput): Promise<StaffAccountInfo> {
  return unwrap(api.POST("/api/v1/admin/staff-accounts", { body }));
}

export function patchStaffAccount(id: string, body: StaffAccountPatch): Promise<StaffAccountInfo> {
  return unwrap(
    api.PATCH("/api/v1/admin/staff-accounts/{user_id}", { params: { path: { user_id: id } }, body }),
  );
}

export function setStaffAccountPassword(id: string, password: string) {
  return unwrap(
    api.POST("/api/v1/admin/staff-accounts/{user_id}/password", {
      params: { path: { user_id: id } },
      body: { password },
    }),
  );
}
