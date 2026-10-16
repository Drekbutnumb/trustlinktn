/**
 * "Modération › Identités": the identity graph for staff (`/api/v1/moderation/identity/*`). Values
 * (a phone number, a store link) travel in POST bodies, never in the address.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type Member = components["schemas"]["IdentityMemberOut"];
export type Edge = components["schemas"]["IdentityEdgeOut"];
export type Cluster = components["schemas"]["IdentityClusterOut"];
export type HistoryRow = components["schemas"]["IdentityActionOut"];
export type ClaimLine = components["schemas"]["IdentityClaimOut"];
export type Suggestion = components["schemas"]["IdentitySuggestionOut"];
export type Suggestions = components["schemas"]["IdentitySuggestionsOut"];
export type SearchMatch = components["schemas"]["IdentitySearchMatchOut"];
export type Decision = components["schemas"]["IdentityDecisionOut"];
export type LinkRef = components["schemas"]["IdentityRefIn"];

/** The suggested links, newest first, with both ends (masked) and how many wait. */
export const listSuggestions = (
  query: { reason?: string | null; before?: string | null; limit?: number },
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/moderation/identity/suggestions", {
      params: {
        query: {
          reason: query.reason ?? undefined,
          before: query.before ?? undefined,
          limit: query.limit ?? 100,
        },
      },
      signal,
    }),
  );

/** A group by an id, a full number, a store link or @handle, a store name, a nickname. */
export const searchIdentity = (query: string) =>
  unwrap(api.POST("/api/v1/moderation/identity/search", { body: { query } }));

/** A group with its numbers in full (staff only; the view is logged). */
export const getCluster = (clusterId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/identity/clusters/{cluster_id}", {
      params: { path: { cluster_id: clusterId } },
      signal,
    }),
  );

export type EdgeDecision = "confirm" | "reject" | "remove";

/** Confirm or refuse a suggestion, or remove a live link: each with a written reason. */
export const decideEdge = (edgeId: string, decision: EdgeDecision, reason: string) => {
  const params = { path: { edge_id: edgeId } };
  const body = { reason };
  if (decision === "confirm")
    return unwrap(
      api.POST("/api/v1/moderation/identity/edges/{edge_id}/confirm", { params, body }),
    );
  if (decision === "reject")
    return unwrap(api.POST("/api/v1/moderation/identity/edges/{edge_id}/reject", { params, body }));
  return unwrap(api.POST("/api/v1/moderation/identity/edges/{edge_id}/remove", { params, body }));
};

/** Link two identifiers (an id, or a typed number / store link) with a written reason. */
export const linkIdentifiers = (a: LinkRef, b: LinkRef, reason: string) =>
  unwrap(api.POST("/api/v1/moderation/identity/links", { body: { a, b, reason } }));
