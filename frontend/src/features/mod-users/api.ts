import { api, unwrap } from "@/lib/api";

import type { Account, AuditRow, Role, Sanction, SanctionKind, StaffAppeal } from "./data";

export function findAccount(phone: string): Promise<Account> {
  return unwrap(api.POST("/api/v1/admin/users/find", { body: { phone } }));
}

export function getAccount(id: string, asAdmin: boolean, signal?: AbortSignal): Promise<Account> {
  const params = { path: { user_id: id } };
  return asAdmin
    ? unwrap(api.GET("/api/v1/admin/users/{user_id}", { params, signal }))
    : unwrap(api.GET("/api/v1/moderation/users/{user_id}", { params, signal }));
}

export function imposeSanction(
  id: string,
  body: { kind: SanctionKind; reason: string; days: number | null },
): Promise<Sanction> {
  return unwrap(
    api.POST("/api/v1/moderation/users/{user_id}/sanctions", {
      params: { path: { user_id: id } },
      body,
    }),
  );
}

export function liftSanction(sanctionId: string, reason: string): Promise<Sanction> {
  return unwrap(
    api.POST("/api/v1/moderation/sanctions/{sanction_id}/lift", {
      params: { path: { sanction_id: sanctionId } },
      body: { reason },
    }),
  );
}

export function freePhone(id: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/moderation/users/{user_id}/free-phone", {
      params: { path: { user_id: id } },
      body: { reason },
    }),
  );
}

export function setRole(id: string, role: Role): Promise<Account> {
  return unwrap(
    api.POST("/api/v1/admin/users/{user_id}/role", {
      params: { path: { user_id: id } },
      body: { role },
    }),
  );
}

export function revealPhone(id: string): Promise<string> {
  return unwrap(
    api.POST("/api/v1/admin/users/{user_id}/reveal-phone", { params: { path: { user_id: id } } }),
  ).then((r) => r.phone);
}

export function signOutEverywhere(id: string): Promise<number> {
  return unwrap(
    api.POST("/api/v1/admin/users/{user_id}/sign-out-everywhere", {
      params: { path: { user_id: id } },
    }),
  ).then((r) => r.sessions_revoked);
}

export function listAppeals(signal?: AbortSignal): Promise<StaffAppeal[]> {
  return unwrap(api.GET("/api/v1/moderation/appeals", { signal }));
}

export function listAudit(
  targetId: string,
  before: string | null,
  limit: number,
  signal?: AbortSignal,
): Promise<AuditRow[]> {
  return unwrap(
    api.GET("/api/v1/admin/audit", {
      params: { query: { target_id: targetId, before: before ?? undefined, limit } },
      signal,
    }),
  );
}
