/**
 * "Modération › Boutiques": store ownership proofs to decide, top tiers to confirm, store pages
 * opened now by the automation (snapshots), and the score of a claim's target (staff only: the
 * number never leaves staff pages).
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type OwnershipItem = components["schemas"]["ReviewItemOut"];
export type Challenge = components["schemas"]["ChallengeOut"];
export type Score = components["schemas"]["ScoreOut"];
export type Snapshot = components["schemas"]["SnapshotOut"];
export type ScoreSide = "seller" | "buyer" | "delivery";
export type StaffCase = components["schemas"]["CaseOut"];

/** Screenshot verifications waiting for a moderator, oldest first. */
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

/** Targets that reached the top tier and wait for a moderator, highest score first. */
export const listPendingTiers = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/moderation/scores/pending", { signal }));

export const confirmTier = (clusterId: string, side: ScoreSide) =>
  unwrap(
    api.POST("/api/v1/moderation/scores/{cluster_id}/{side}/confirm", {
      params: { path: { cluster_id: clusterId, side } },
    }),
  );

/** Recomputes and returns the score of a claim's target (staff only). */
export const claimScore = (claimId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}/score", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );

/** One claim as staff see it (here: to name the target of a score). */
export const staffCase = (claimId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );

/** Opens a store page now (10 to 30 s) and keeps a snapshot (HTML + screenshot). */
export const takeSnapshot = (url: string) =>
  unwrap(api.POST("/api/v1/moderation/profiles/snapshot", { body: { url } }));

export const getSnapshot = (snapshotId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/snapshots/{snapshot_id}", {
      params: { path: { snapshot_id: snapshotId } },
      signal,
    }),
  );
