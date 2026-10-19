import { api, unwrap, type components } from "@/lib/api";

import type { WordListId } from "./lists-data";

type S = components["schemas"];
export type Setting = S["SettingOut"];
export type ClaimType = S["ClaimTypeOut"];
export type ClaimTypeIn = S["ClaimTypeIn"];
export type Outcome = S["AdminClaimOutcomeOut"];
export type OutcomeIn = S["OutcomeIn"];
export type EvidenceKind = S["EvidenceKindOut"];
export type EvidenceKindIn = S["EvidenceKindIn"];
export type WordList = S["AdminLookupListOut"];
export type WordRow = S["AdminLookupRowOut"];
export type WordRowIn = S["AdminLookupIn"];
export type Carrier = S["AdminCarrierOut"];
export type CarrierIn = S["CarrierIn"];
export type PublicCarrier = S["CarrierOut"];
export type Job = S["JobOut"];
export type AuditRow = S["AuditOut"];
export type Stats = S["StatsOut"];
export type AdminUser = S["UserOut"];
export type Reference = S["ReferenceOut"];
export type HealthPanel = S["HealthPanelOut"];
export type JobStateParam = "all" | "waiting" | "parked" | "failing";

export const listSettings = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/settings", { signal }));

export const setSetting = (key: string, value: Setting["value"]) =>
  unwrap(api.PUT("/api/v1/admin/settings/{key}", { params: { path: { key } }, body: { value } }));

export const resetSetting = (key: string) =>
  unwrap(api.DELETE("/api/v1/admin/settings/{key}", { params: { path: { key } } }));

export const listClaimTypes = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/claim-types", { signal }));

export const saveClaimType = (code: string, body: ClaimTypeIn) =>
  unwrap(api.PUT("/api/v1/admin/claim-types/{code}", { params: { path: { code } }, body }));

export const listOutcomes = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/claim-outcomes", { signal }));

export const saveOutcome = (code: string, body: OutcomeIn) =>
  unwrap(api.PATCH("/api/v1/admin/claim-outcomes/{code}", { params: { path: { code } }, body }));

export const listEvidenceKinds = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/evidence-kinds", { signal }));

export const saveEvidenceKind = (code: string, body: EvidenceKindIn) =>
  unwrap(api.PUT("/api/v1/admin/evidence-kinds/{code}", { params: { path: { code } }, body }));

export const listWordList = (list: WordListId, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/admin/lists/{list_key}", { params: { path: { list_key: list } }, signal }),
  );

export const saveWordRow = (list: WordListId, code: string, body: WordRowIn) =>
  unwrap(
    api.PATCH("/api/v1/admin/lists/{list_key}/{code}", {
      params: { path: { list_key: list, code } },
      body,
    }),
  );

export const listCarriers = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/carriers", { signal }));

export const saveCarrier = (code: string, body: CarrierIn) =>
  unwrap(api.PUT("/api/v1/admin/carriers/{code}", { params: { path: { code } }, body }));

export const addRepresentative = (code: string, phone: string) =>
  unwrap(
    api.POST("/api/v1/admin/carriers/{code}/representatives", {
      params: { path: { code } },
      body: { phone },
    }),
  );

export const removeRepresentative = (code: string, userId: string) =>
  unwrap(
    api.DELETE("/api/v1/admin/carriers/{code}/representatives/{user_id}", {
      params: { path: { code, user_id: userId } },
    }),
  );

export const publicCarriers = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/lookup/carriers", { signal }));

export const listJobs = (state: JobStateParam, limit: number, signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/jobs", { params: { query: { state, limit } }, signal }));

export const retryJob = (id: string) =>
  unwrap(api.POST("/api/v1/admin/jobs/{job_id}/retry", { params: { path: { job_id: id } } }));

export const getStats = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/stats", { signal }));

export const getHealthMetrics = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/health/metrics", { signal }));

export interface AuditQuery {
  actor_id?: string | null;
  action?: string | null;
  target_id?: string | null;
  before?: string | null;
  limit?: number;
}

export const readAudit = (q: AuditQuery, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/admin/audit", {
      params: {
        query: {
          actor_id: q.actor_id || undefined,
          action: q.action || undefined,
          target_id: q.target_id || undefined,
          before: q.before || undefined,
          limit: q.limit,
        },
      },
      signal,
    }),
  );

export const getAdminUser = (id: string, signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/users/{user_id}", { params: { path: { user_id: id } }, signal }));

export const sendWhatsAppTest = (body: { phone: string; template: string; lang: string }) =>
  unwrap(api.POST("/api/v1/admin/whatsapp/test", { body }));

export const recomputeAllScores = () => unwrap(api.POST("/api/v1/admin/scores/recompute-all", {}));
