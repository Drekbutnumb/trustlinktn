import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";
import { uploadEvidence } from "@/lib/api/uploads";

type Schemas = components["schemas"];

export type ClaimDetail = Schemas["ClaimDetailOut"];
export type ClaimEntry = Schemas["EntryOut"];
export type PublicThread = Schemas["DisputeThreadOut"];
export type PublicCard = Schemas["DisputeCardOut"];
export type PublicText = Schemas["PublicTextOut"];
export type EntryType = Schemas["EntryIn"]["entry_type"];

export function getClaim(id: string, signal?: AbortSignal): Promise<ClaimDetail> {
  return unwrap(
    api.GET("/api/v1/claims/{claim_id}", { params: { path: { claim_id: id } }, signal }),
  );
}

export function getPublicDispute(caseNumber: string, signal?: AbortSignal): Promise<PublicThread> {
  return unwrap(
    api.GET("/api/v1/public/disputes/{case_number}", {
      params: { path: { case_number: caseNumber } },
      signal,
    }),
  );
}

export async function getOtherDisputes(
  respondent: PublicThread["respondent"],
  signal?: AbortSignal,
): Promise<PublicCard[]> {
  if (respondent.profile_id) {
    const page = await unwrap(
      api.GET("/api/v1/public/stores/{profile_id}/disputes", {
        params: { path: { profile_id: respondent.profile_id }, query: { limit: 6 } },
        signal,
      }),
    );
    return page.items;
  }
  if (respondent.carrier_code) {
    const page = await unwrap(
      api.GET("/api/v1/public/companies/{code}/disputes", {
        params: { path: { code: respondent.carrier_code }, query: { limit: 6 } },
        signal,
      }),
    );
    return page.items;
  }
  return [];
}

export async function getProofUrl(
  evidenceId: string,
  signal?: AbortSignal,
  variant?: "redacted" | "page",
  page?: number,
): Promise<string> {
  const query = variant === "page" ? { variant, page: page ?? 0 } : variant ? { variant } : {};
  const out = await unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/view", {
      params: { path: { evidence_id: evidenceId }, query },
      signal,
    }),
  );
  return out.url;
}

export function publicProofUrl(caseNumber: string, number: number): string {
  return `/api/v1/public/disputes/${encodeURIComponent(caseNumber)}/evidence/${number}`;
}

export function previewPublicText(text: string, claimId: string | null) {
  return unwrap(
    api.POST("/api/v1/claims/public-preview", {
      body: { text, timeline: [], claim_id: claimId },
    }),
  );
}

export type PublicPreviewOut = Awaited<ReturnType<typeof previewPublicText>>;

export async function postEntry(
  claimId: string,
  entryType: EntryType,
  text: string,
  files: File[],
  kept: readonly string[] = [],
): Promise<void> {
  const evidence = [];
  for (const file of files) {
    evidence.push(await uploadEvidence(file, { kind: "other" }));
  }
  await unwrap(
    api.POST("/api/v1/claims/{claim_id}/entries", {
      params: { path: { claim_id: claimId } },
      body: { entry_type: entryType, text, evidence_ids: [...evidence.map((e) => e.id), ...kept] },
    }),
  );
}

export async function proposeSettlement(claimId: string, outcome: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/claims/{claim_id}/resolutions", {
      params: { path: { claim_id: claimId } },
      body: { outcome },
    }),
  );
}

export async function answerSettlement(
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

export async function appealOutcome(claimId: string, text: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/appeals", {
      body: { target_type: "claim_outcome", target_id: claimId, text },
    }),
  );
}

export async function translateText(
  text: string,
  target: string,
): Promise<{ text: string | null; simple: boolean }> {
  const out = await unwrap(
    api.POST("/api/v1/ai/translate", { body: { text, target: target as "fr" | "ar" | "en" } }),
  );
  return { text: out.translated, simple: out.engine === "internal" };
}

export async function getStoreLevel(slug: string, signal?: AbortSignal): Promise<string | null> {
  const page = await unwrap(
    api.GET("/api/v1/public/stores/{slug}", { params: { path: { slug } }, signal }),
  );
  return page.facts.evidence_state || null;
}

export async function draftReply(claimId: string): Promise<string> {
  const out = await unwrap(api.POST("/api/v1/ai/draft-reply", { body: { claim_id: claimId } }));
  return out.draft;
}

export async function isFollowing(caseNumber: string, signal?: AbortSignal): Promise<boolean> {
  const page = await unwrap(
    api.GET("/api/v1/me/saved/items", {
      params: { query: { kind: "dispute", q: caseNumber } as never },
      signal,
    }),
  );
  return page.items.some((i) => i.key === `dispute:${caseNumber}`);
}

export async function setFollowing(caseNumber: string, on: boolean): Promise<void> {
  const params = { path: { case_number: caseNumber } };
  await unwrap(
    on
      ? api.PUT("/api/v1/public/disputes/{case_number}/follow", { params })
      : api.DELETE("/api/v1/public/disputes/{case_number}/follow", { params }),
  );
}
