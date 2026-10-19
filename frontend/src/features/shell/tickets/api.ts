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

export function uploadProof(file: File, kind: string) {
  return uploadEvidence(file, { kind });
}

export function checkTicketText(text: string, signal?: AbortSignal) {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}
