/**
 * Moderation › Réclamations: every call of the claim review queue and of one claim case, through
 * the typed client only (docs/design/openapi.json, tag moderation). Staff only: the API answers
 * `403 forbidden` to anyone else and `403 conflict_of_interest` on a claim the moderator is party to.
 */
import { api, unwrap, type components } from "@/lib/api";

type Schemas = components["schemas"];

export type QueueItem = Schemas["QueueItemOut"];
export type ClaimCase = Schemas["CaseOut"];
export type ClaimSummary = Schemas["ClaimSummaryOut"];
export type CaseEntry = Schemas["EntryOut"];
export type CaseEvidence = Schemas["EvidenceOut"];
export type AiChecks = Schemas["AiChecksOut"];
export type AiCheck = Schemas["AiCheckOut"];
export type TargetScore = Schemas["ScoreOut"];
export type PublishResult = Schemas["ClaimPublishOut"];
export type PublicRespondent = Schemas["DisputeThreadOut"]["respondent"];

/** The four queues of `GET /moderation/claims` (adding one = one entry in data.ts `STAGES`). */
export type QueueStage = "submitted" | "evidence_requested" | "disputed" | "final_review";

/** One queue, oldest first; never the claims the moderator is party to. */
export function listQueue(
  q: { stage: QueueStage; mine: boolean; limit: number },
  signal?: AbortSignal,
): Promise<QueueItem[]> {
  return unwrap(
    api.GET("/api/v1/moderation/claims", {
      params: { query: { stage: q.stage, mine: q.mine, limit: q.limit } },
      signal,
    }),
  );
}

/** The full case (opening a claim waiting for review assigns it to the moderator for a while). */
export function getCase(id: string, signal?: AbortSignal): Promise<ClaimCase> {
  return unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}", {
      params: { path: { claim_id: id } },
      signal,
    }),
  );
}

/** Approve: public facts, the response window starts. `target_confirmed` is required by the API. */
export function approveClaim(
  id: string,
  body: { target_confirmed: boolean; type?: string | null; note?: string | null },
): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/approve", {
      params: { path: { claim_id: id } },
      body,
    }),
  );
}

/** Ask the claimant for more evidence (the note is shown to them). */
export function requestEvidence(id: string, note: string): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/request-evidence", {
      params: { path: { claim_id: id } },
      body: { note },
    }),
  );
}

/** Set the claim type (`classified_by` becomes moderator). */
export function classifyClaim(id: string, type: string): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/classify", {
      params: { path: { claim_id: id } },
      body: { type },
    }),
  );
}

/** A private staff note (never shown to the parties). */
export function addNote(id: string, text: string): Promise<{ id: string }> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/notes", {
      params: { path: { claim_id: id } },
      body: { text },
    }),
  );
}

/** Final review of a fast-tracked claim: confirm, or pull back with a reason shown to both sides. */
export function finalReview(
  id: string,
  decision: "confirm" | "pull_back",
  reason: string | null,
): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/final-review", {
      params: { path: { claim_id: id } },
      body: { decision, reason },
    }),
  );
}

/** Run the automatic evidence checks again (facts, never a verdict; audited). */
export function rerunAiChecks(id: string): Promise<AiChecks> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/ai-checks", {
      params: { path: { claim_id: id } },
    }),
  );
}

/** A moderator outcome (contested / dismissed) with its written reason. */
export function recordOutcome(id: string, outcome: string, reason: string): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/outcome", {
      params: { path: { claim_id: id } },
      body: { outcome, reason },
    }),
  );
}

/** The target's internal score, recomputed (staff only: no public route returns the number). */
export function getScore(id: string, signal?: AbortSignal): Promise<TargetScore> {
  return unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}/score", {
      params: { path: { claim_id: id } },
      signal,
    }),
  );
}

/** Confirm a top tier proposed for the target (moderator not involved in its claims). */
export function confirmTopTier(
  clusterId: string,
  side: "seller" | "buyer" | "delivery",
): Promise<TargetScore> {
  return unwrap(
    api.POST("/api/v1/moderation/scores/{cluster_id}/{side}/confirm", {
      params: { path: { cluster_id: clusterId, side } },
    }),
  );
}

/** Publish every reviewed (masked) file of the claim at once. */
export function publishClaimEvidence(id: string): Promise<PublishResult> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/evidence/publish", {
      params: { path: { claim_id: id } },
    }),
  );
}

/** Hide an abusive entry with a reason (it stays stored and visible to staff). */
export async function hideEntry(entryId: string, reason: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/moderation/entries/{entry_id}/hide", {
      params: { path: { entry_id: entryId } },
      body: { reason },
    }),
  );
}

/** A short-lived link to an evidence file (staff view, audited by the API). */
export async function getEvidenceUrl(
  evidenceId: string,
  variant: "original" | "redacted",
  signal?: AbortSignal,
): Promise<string> {
  const out = await unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/view", {
      params: { path: { evidence_id: evidenceId }, query: { variant } },
      signal,
    }),
  );
  return out.url;
}

/** The public side of a published dispute: who it is about (store page slug, link, verification). */
export async function getPublicRespondent(
  caseNumber: string,
  signal?: AbortSignal,
): Promise<PublicRespondent> {
  const out = await unwrap(
    api.GET("/api/v1/public/disputes/{case_number}", {
      params: { path: { case_number: caseNumber } },
      signal,
    }),
  );
  return out.respondent;
}
