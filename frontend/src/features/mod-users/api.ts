/**
 * The calls of Moderation › Comptes (docs/design/openapi.json, tags "admin" and
 * "moderation: users"), through the one typed client. Admin-only calls answer `403 forbidden` to a
 * moderator: the page hides them for a moderator and still shows that 403 as one line.
 */
import { api, unwrap } from "@/lib/api";

import type { Account, AuditRow, Role, Sanction, SanctionKind, StaffAppeal } from "./data";

/** The account by its phone number (admin; the number travels in the body, never in a URL). */
export function findAccount(phone: string): Promise<Account> {
  return unwrap(api.POST("/api/v1/admin/users/find", { body: { phone } }));
}

/** The account for staff (masked phone). An admin reads the admin view (same shape). */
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

/** A deleted account's number can sign up again, as a new account (audited with the reason). */
export function freePhone(id: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/moderation/users/{user_id}/free-phone", {
      params: { path: { user_id: id } },
      body: { reason },
    }),
  );
}

/** Admin. Every session of the account is closed by the API at the same time. */
export function setRole(id: string, role: Role): Promise<Account> {
  return unwrap(
    api.POST("/api/v1/admin/users/{user_id}/role", {
      params: { path: { user_id: id } },
      body: { role },
    }),
  );
}

/** Admin. The full number (E.164), written in the audit log by the API. */
export function revealPhone(id: string): Promise<string> {
  return unwrap(
    api.POST("/api/v1/admin/users/{user_id}/reveal-phone", { params: { path: { user_id: id } } }),
  ).then((r) => r.phone);
}

/** Admin. Returns how many sessions were closed. */
export function signOutEverywhere(id: string): Promise<number> {
  return unwrap(
    api.POST("/api/v1/admin/users/{user_id}/sign-out-everywhere", {
      params: { path: { user_id: id } },
    }),
  ).then((r) => r.sessions_revoked);
}

/** The appeals this viewer can decide (the sanction ones lead to accounts). */
export function listAppeals(signal?: AbortSignal): Promise<StaffAppeal[]> {
  return unwrap(api.GET("/api/v1/moderation/appeals", { signal }));
}

/** Admin. What staff did to this account, newest first (`before` = the last row's date). */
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
