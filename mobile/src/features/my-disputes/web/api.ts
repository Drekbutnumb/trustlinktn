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

function itemsOf(out: unknown): MyClaim[] {
  if (Array.isArray(out)) return out as MyClaim[];
  return ((out as { items?: MyClaim[] }).items ?? []) as MyClaim[];
}

export type FollowedDispute = components["schemas"]["FollowedDisputeOut"];

export async function getFollowed(signal?: AbortSignal): Promise<FollowedDispute[]> {
  return (await getFollowedPage(null, signal)).items;
}

export function getFollowedPage(
  cursor: string | null,
  signal?: AbortSignal,
): Promise<{ items: FollowedDispute[]; next_cursor: string | null }> {
  return unwrap(
    api.GET("/api/v1/me/followed-disputes", {
      params: { query: cursor ? { cursor } : {} },
      signal,
    }),
  );
}

export async function markFollowedSeen(caseNumber: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/me/followed-disputes/{case_number}/seen", {
      params: { path: { case_number: caseNumber } },
    }),
  );
}

export async function unfollow(caseNumber: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/public/disputes/{case_number}/follow", {
      params: { path: { case_number: caseNumber } },
    }),
  );
}

export async function answerProposal(
  claimId: string,
  resolutionId: string,
  accept: boolean,
): Promise<void> {
  const params = { path: { claim_id: claimId, resolution_id: resolutionId } };
  await unwrap(
    accept
      ? api.POST("/api/v1/claims/{claim_id}/resolutions/{resolution_id}/accept", { params })
      : api.POST("/api/v1/claims/{claim_id}/resolutions/{resolution_id}/decline", { params }),
  );
}
