// SYNCED FROM frontend/src/features/claim/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The claim window's calls (build map 2.5, contract `docs/contracts/section-5-claims.md`): who it is
 * about, the helper, the open-dispute notice, proofs and their masking, the draft (on the account),
 * the daily limit, an order to start from, filing. A number travels only in POST bodies, never in a
 * URL.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type ClaimInBody = Schemas["ClaimIn"];
export type TargetIn = Schemas["TargetIn"];
export type HelperOut = Schemas["AiClaimHelpOut"];
export type Draft = Schemas["MyClaimDraftOut"];
export type OrderDraft = Schemas["ClaimDraftOut"];
export type OpenDispute = Schemas["OpenDisputeOut"];
export type Filed = Schemas["ClaimFiledOut"];
export type ClaimCounts = Schemas["ClaimCountsOut"];
export type SuggestedMask = Schemas["SuggestedMaskOut"];

export function getCarriers(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/lookup/carriers", { signal }));
}

export function getReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference", { signal }));
}

/** "Limite du jour atteinte": today's count and the daily limit. */
export function getCounts(signal?: AbortSignal): Promise<ClaimCounts> {
  return unwrap(api.GET("/api/v1/me/claims/counts", { signal }));
}

/** Is another dispute already open with this target? Said, never blocked (CLM-1). */
export function openCheck(target: TargetIn, incidentDate: string | null, orderId?: string | null) {
  return unwrap(
    api.POST("/api/v1/claims/open-check", {
      body: { target, incident_date: incidentDate || null, order_id: orderId ?? null },
    }),
  );
}

export function helper(body: Schemas["ClaimHelperIn"]): Promise<HelperOut> {
  return unwrap(api.POST("/api/v1/ai/claim-helper", { body }));
}

export function getDraft(id: string, signal?: AbortSignal): Promise<Draft | null> {
  return unwrap(api.GET("/api/v1/me/claim-drafts", { signal })).then(
    (list) => list.find((d) => d.id === id) ?? null,
  );
}

export function saveDraft(id: string, data: Record<string, unknown>, evidenceIds: string[]) {
  return unwrap(
    api.PUT("/api/v1/me/claim-drafts/{draft_id}", {
      params: { path: { draft_id: id } },
      body: { data, evidence_ids: evidenceIds },
    }),
  );
}

/** "Supprimer" when closing: the draft goes (twice is fine). */
export function deleteDraft(id: string) {
  return api.DELETE("/api/v1/me/claim-drafts/{draft_id}", {
    params: { path: { draft_id: id } },
  });
}

/** The buyer's order (`?order=` with a store as the target): the store, the total, the days. */
export function getMyOrder(orderId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/me/orders/{order_id}", {
      params: { path: { order_id: orderId } },
      signal,
    }),
  );
}

/** The store's order, refused or returned: a pre-filled claim about the buyer. */
export function getOrderClaimDraft(orderId: string, signal?: AbortSignal): Promise<OrderDraft> {
  return unwrap(
    api.GET("/api/v1/orders/{order_id}/claim-draft", {
      params: { path: { order_id: orderId } },
      signal,
    }),
  );
}

/** The store's order: a pre-filled report about its delivery company. */
export function getDeliveryReportDraft(orderId: string, signal?: AbortSignal): Promise<OrderDraft> {
  return unwrap(
    api.GET("/api/v1/orders/{order_id}/delivery-report-draft", {
      params: { path: { order_id: orderId } },
      signal,
    }),
  );
}

export function maskSuggestions(evidenceId: string) {
  return unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/mask-suggestions", {
      params: { path: { evidence_id: evidenceId } },
    }),
  );
}

export function setMasks(
  evidenceId: string,
  boxes: { x: number; y: number; w: number; h: number }[],
) {
  return unwrap(
    api.POST("/api/v1/evidence/{evidence_id}/reporter-masks", {
      params: { path: { evidence_id: evidenceId } },
      body: { boxes },
    }),
  );
}

/** A short-lived link to the reporter's own original (the masking view shows it). */
export function viewEvidence(evidenceId: string) {
  return unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/view", {
      params: { path: { evidence_id: evidenceId } },
    }),
  );
}

export function fileClaim(body: ClaimInBody & { draft_id?: string | null }) {
  return unwrap(api.POST("/api/v1/claims", { body }));
}
