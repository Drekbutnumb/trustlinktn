import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type Appeal = components["schemas"]["StaffAppealOut"];
export type DecidedAppeal = components["schemas"]["AppealOut"];
export type StaffCase = components["schemas"]["CaseOut"];

export const listAppeals = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/moderation/appeals", { signal }));

export const decideAppeal = (appealId: string, decision: "uphold" | "overturn", reason: string) =>
  unwrap(
    api.POST("/api/v1/moderation/appeals/{appeal_id}/decision", {
      params: { path: { appeal_id: appealId } },
      body: { decision, reason },
    }),
  );

export const getClaimCase = (claimId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );
