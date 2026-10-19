import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type OwnershipItem = components["schemas"]["ReviewItemOut"];
export type Challenge = components["schemas"]["ChallengeOut"];
export type Score = components["schemas"]["ScoreOut"];
export type Snapshot = components["schemas"]["SnapshotOut"];
export type ScoreSide = "seller" | "buyer" | "delivery";
export type StaffCase = components["schemas"]["CaseOut"];

export const listOwnership = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/moderation/ownership", { signal }));

export const decideOwnership = (
  challengeId: string,
  decision: "approve" | "reject",
  reason: string,
) =>
  unwrap(
    api.POST("/api/v1/moderation/ownership/{challenge_id}/decision", {
      params: { path: { challenge_id: challengeId } },
      body: { decision, reason },
    }),
  );

export const listPendingTiers = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/moderation/scores/pending", { signal }));

export const confirmTier = (clusterId: string, side: ScoreSide) =>
  unwrap(
    api.POST("/api/v1/moderation/scores/{cluster_id}/{side}/confirm", {
      params: { path: { cluster_id: clusterId, side } },
    }),
  );

export const claimScore = (claimId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}/score", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );

export const staffCase = (claimId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );

export const takeSnapshot = (url: string) =>
  unwrap(api.POST("/api/v1/moderation/profiles/snapshot", { body: { url } }));

export const getSnapshot = (snapshotId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/snapshots/{snapshot_id}", {
      params: { path: { snapshot_id: snapshotId } },
      signal,
    }),
  );
