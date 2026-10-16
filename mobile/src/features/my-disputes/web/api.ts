// SYNCED FROM frontend/src/features/my-disputes/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Mes litiges" calls (build map 2.6, contract `docs/contracts/section-5-claims.md`): my claims (filed by
 * me, about me), the four numbers and "moved since your last visit", drafts, followed public disputes.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type MyClaim = Schemas["MyClaimOut"];
export type ClaimCounts = Schemas["ClaimCountsOut"];
export type ClaimDraft = Schemas["MyClaimDraftOut"];
export type ClaimDetail = Schemas["ClaimDetailOut"];

export function getFiled(signal?: AbortSignal): Promise<MyClaim[]> {
  return unwrap(api.GET("/api/v1/me/claims", { signal })).then(itemsOf);
}

export function getAbout(signal?: AbortSignal): Promise<MyClaim[]> {
  return unwrap(api.GET("/api/v1/me/claims-against", { signal })).then(itemsOf);
}

export function getCounts(signal?: AbortSignal): Promise<ClaimCounts> {
  return unwrap(api.GET("/api/v1/me/claims/counts", { signal }));
}

export function getDrafts(signal?: AbortSignal): Promise<ClaimDraft[]> {
  return unwrap(api.GET("/api/v1/me/claim-drafts", { signal }));
}

export async function deleteDraft(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/me/claim-drafts/{draft_id}", { params: { path: { draft_id: id } } }),
  );
}

export async function markAllSeen(): Promise<void> {
  await unwrap(api.POST("/api/v1/me/claims/seen"));
}

export async function markSeen(claimId: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/claims/{claim_id}/seen", { params: { path: { claim_id: claimId } } }),
  );
}

export function getClaim(id: string, signal?: AbortSignal): Promise<ClaimDetail> {
  return unwrap(
    api.GET("/api/v1/claims/{claim_id}", { params: { path: { claim_id: id } }, signal }),
  );
}

/** A list endpoint answers a page (`{items}`) or a plain list: read both. */
function itemsOf(out: unknown): MyClaim[] {
  if (Array.isArray(out)) return out as MyClaim[];
  return ((out as { items?: MyClaim[] }).items ?? []) as MyClaim[];
}

export type FollowedDispute = components["schemas"]["FollowedDisputeOut"];

/** "Suivis": the public disputes I follow without being a party (newest activity first). */
export async function getFollowed(signal?: AbortSignal): Promise<FollowedDispute[]> {
  return (await unwrap(api.GET("/api/v1/me/followed-disputes", { signal }))).items;
}
