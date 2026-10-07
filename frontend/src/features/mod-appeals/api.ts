/**
 * "Modération › Recours": the open appeals this moderator may decide (never their own decisions),
 * with what was decided and whether that decision still stands; the decision with its reason; the
 * appealed claim's case as staff see it (its entries and files).
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type Appeal = components["schemas"]["StaffAppealOut"];
export type DecidedAppeal = components["schemas"]["AppealOut"];
export type StaffCase = components["schemas"]["CaseOut"];

/** Open appeals to decide, oldest first. */
export const listAppeals = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/moderation/appeals", { signal }));

/** Keep the decision (uphold) or change it (overturn: claim reopened, store verified, sanction lifted). */
export const decideAppeal = (appealId: string, decision: "uphold" | "overturn", reason: string) =>
  unwrap(
    api.POST("/api/v1/moderation/appeals/{appeal_id}/decision", {
      params: { path: { appeal_id: appealId } },
      body: { decision, reason },
    }),
  );

/** The appealed claim as staff see it: every entry with its files, the target, linked claims. */
export const getClaimCase = (claimId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );
