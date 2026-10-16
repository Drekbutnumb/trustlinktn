// SYNCED FROM frontend/src/features/settings/../shell/tickets/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The ticket window's calls (build map TKT-1; contract `docs/contracts/section-7b-messages-tickets.md`):
 * subjects and reasons (lookups), the things met recently for "Lequel, exactement ?", private proofs
 * (evidence rows), sending.
 */
import { api, unwrap } from "@/lib/api";
import { uploadEvidence } from "@/lib/api/uploads";

export function ticketReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/tickets", { signal }));
}
export type TicketReference = Awaited<ReturnType<typeof ticketReference>>;
export type TicketSubject = TicketReference["subjects"][number];

export function ticketTargets(subject: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/tickets/targets", { params: { query: { subject } }, signal }));
}
export type TicketTarget = Awaited<ReturnType<typeof ticketTargets>>["items"][number];

export function sendTicket(body: {
  subject: string;
  reason: string;
  target_type?: string | null;
  target_id?: string | null;
  target_url?: string | null;
  body: string;
  evidence_ids?: string[];
}) {
  return unwrap(api.POST("/api/v1/me/tickets", { body }));
}

/** A proof file: a private evidence row (never public, never shown to the reported side). */
export function uploadProof(file: File, kind: string) {
  return uploadEvidence(file, { kind });
}

/** Label words in the text (the community's check: a hint, the server decides). */
export function checkTicketText(text: string, signal?: AbortSignal) {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}
