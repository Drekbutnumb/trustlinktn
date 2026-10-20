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

export type QueueStage = "submitted" | "evidence_requested" | "disputed" | "final_review";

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

export function getCase(id: string, signal?: AbortSignal): Promise<ClaimCase> {
  return unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}", {
      params: { path: { claim_id: id } },
      signal,
    }),
  );
}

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

export function requestEvidence(id: string, note: string): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/request-evidence", {
      params: { path: { claim_id: id } },
      body: { note },
    }),
  );
}

export function classifyClaim(id: string, type: string): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/classify", {
      params: { path: { claim_id: id } },
      body: { type },
    }),
  );
}

export function addNote(id: string, text: string): Promise<{ id: string }> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/notes", {
      params: { path: { claim_id: id } },
      body: { text },
    }),
  );
}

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

export function rerunAiChecks(id: string): Promise<AiChecks> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/ai-checks", {
      params: { path: { claim_id: id } },
    }),
  );
}

export function recordOutcome(id: string, outcome: string, reason: string): Promise<ClaimSummary> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/outcome", {
      params: { path: { claim_id: id } },
      body: { outcome, reason },
    }),
  );
}

export function getScore(id: string, signal?: AbortSignal): Promise<TargetScore> {
  return unwrap(
    api.GET("/api/v1/moderation/claims/{claim_id}/score", {
      params: { path: { claim_id: id } },
      signal,
    }),
  );
}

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

export function publishClaimEvidence(id: string): Promise<PublishResult> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/evidence/publish", {
      params: { path: { claim_id: id } },
    }),
  );
}

export async function hideEntry(entryId: string, reason: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/moderation/entries/{entry_id}/hide", {
      params: { path: { entry_id: entryId } },
      body: { reason },
    }),
  );
}

export type OriginalAccess = components["schemas"]["OriginalAccessOut"];

export function giveOriginalReason(
  id: string,
  reason: string,
  note: string | null,
): Promise<OriginalAccess> {
  return unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/original-access", {
      params: { path: { claim_id: id } },
      body: { reason, note },
    }),
  );
}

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
