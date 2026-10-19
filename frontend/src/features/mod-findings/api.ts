import { api, unwrap, type components } from "@/lib/api";

type S = components["schemas"];

export type FindingRef = S["FindingRefIn"];
export type FindingVerdictRow = S["FindingVerdictOut"];
export type FindingPrecision = S["FindingPrecisionOut"];
export type FindingKind = S["FindingKindPrecisionOut"];
export type Verdict = S["FindingVerdictIn"]["verdict"];

export function listVerdicts(claimId: string, signal?: AbortSignal): Promise<FindingVerdictRow[]> {
  return unwrap(
    api.GET("/api/v1/ai/findings/{claim_id}", {
      params: { path: { claim_id: claimId } },
      signal,
    }),
  );
}

export function putVerdict(
  claimId: string,
  finding: FindingRef,
  verdict: Verdict,
): Promise<FindingVerdictRow> {
  return unwrap(
    api.PUT("/api/v1/ai/findings/{claim_id}", {
      params: { path: { claim_id: claimId } },
      body: { finding, verdict },
    }),
  );
}

export function getPrecision(days: number, signal?: AbortSignal): Promise<FindingPrecision> {
  return unwrap(api.GET("/api/v1/ai/admin/findings", { params: { query: { days } }, signal }));
}
