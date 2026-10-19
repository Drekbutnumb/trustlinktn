// SYNCED FROM frontend/src/features/dispute/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The dispute page's calls (build map section 2, contract docs/contracts/section-2-public-disputes.md).
 * Every call goes through the typed client; errors are the shared `ApiError` (field, code).
 *
 * - the parties' thread `GET /claims/{id}` (originals, turns, what the reader may write);
 * - the public thread `GET /public/disputes/{case}` (masked; a party gets `claim_id`);
 * - a store's or a company's other public disputes;
 * - a proof's short-lived link (`GET /evidence/{id}/view`), a masked public proof's URL;
 * - writing: entries with proofs, the public preview, a settlement, the appeal, the AI draft.
 */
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

/** The other public disputes of the same store (by profile) or company (by code). */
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

/** A short-lived link to a proof the reader may open (the original for a party). */
export async function getProofUrl(
  evidenceId: string,
  signal?: AbortSignal,
  variant?: "redacted",
): Promise<string> {
  const out = await unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/view", {
      params: { path: { evidence_id: evidenceId }, query: variant ? { variant } : {} },
      signal,
    }),
  );
  return out.url;
}

/** The masked public copy of proof P{n} (served only once a moderator confirmed it). */
export function publicProofUrl(caseNumber: string, number: number): string {
  return `/api/v1/public/disputes/${encodeURIComponent(caseNumber)}/evidence/${number}`;
}

/** What the public would see of a text before it is published (masks, label words). */
export function previewPublicText(text: string, claimId: string | null) {
  return unwrap(
    api.POST("/api/v1/claims/public-preview", {
      body: { text, timeline: [], claim_id: claimId },
    }),
  );
}

export type PublicPreviewOut = Awaited<ReturnType<typeof previewPublicText>>;

/**
 * Upload the files, then post the entry with them (an entry always carries a proof). `kept`: the
 * evidence ids of files kept in "Mes preuves" (the same files, no re-upload).
 */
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

/**
 * "Traduire": an entry in the reader's language. Without an AI key a Derja / Arabizi text gets the
 * word list's plain reading (`engine: internal`); nothing readable gives a null text. The AI
 * module may be off: a 404 `ApiError` (the page then stops offering it).
 */
export async function translateText(
  text: string,
  target: string,
): Promise<{ text: string | null; simple: boolean }> {
  const out = await unwrap(
    api.POST("/api/v1/ai/translate", { body: { text, target: target as "fr" | "ar" | "en" } }),
  );
  return { text: out.translated, simple: out.engine === "internal" };
}

/**
 * The store's public level for the outside reader's card: the evidence state of its facts record
 * (a tier code, never the trust score), or null (no page here, not verified, not open).
 */
export async function getStoreLevel(slug: string, signal?: AbortSignal): Promise<string | null> {
  const page = await unwrap(
    api.GET("/api/v1/public/stores/{slug}", { params: { path: { slug } }, signal }),
  );
  return page.facts.evidence_state || null;
}

/** "Aidez-moi à rédiger": a draft from the thread (the AI module may be off: 404). */
export async function draftReply(claimId: string): Promise<string> {
  const out = await unwrap(api.POST("/api/v1/ai/draft-reply", { body: { claim_id: claimId } }));
  return out.draft;
}

/**
 * Following a public dispute (THR-5) is also what keeps it in "Enregistrés" (SAV-1: a saved dispute
 * is its follow row), so the band's "Suivre" and its bookmark are one state.
 */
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
