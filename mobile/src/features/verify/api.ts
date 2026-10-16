/**
 * The calls of "Vérifier" beyond the two lookups (`lookupStore` / `lookupPhone` of `@/lib/api`):
 * share code, follow, my checks, the shared report behind a code, and the ticket of
 * "Signaler une erreur dans ce rapport" (the website's shell/tickets/api.ts calls).
 */
import { api, unwrap, uploadEvidence, type components, type UploadSource } from "@/lib/api";

type Schemas = components["schemas"];
export type MyChecks = Schemas["MyChecksOut"];
export type MyCheck = MyChecks["followed"][number];
export type TicketSubject = Schemas["TicketSubjectRef"];

/** The short code and web address of a store's shareable report (a number can never be shared). */
export function shareStore(q: string) {
  return unwrap(api.POST("/api/v1/lookup/store/share", { body: { q } }));
}

/** The preview behind a share link (`/check/s/<code>`): the store and its tier, never evidence. */
export function sharedReport(code: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/checks/{code}", { params: { path: { code } }, signal }));
}

export function followStore(profileId: string, on: boolean) {
  const params = { path: { profile_id: profileId } };
  return unwrap(
    on
      ? api.PUT("/api/v1/stores/{profile_id}/follow", { params })
      : api.DELETE("/api/v1/stores/{profile_id}/follow", { params }),
  );
}

/** "Vos vérifications récentes": private to the reader, stores only, never a number. */
export function myChecks(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/checks", { signal }));
}

export function forgetCheck(id: string) {
  return unwrap(api.DELETE("/api/v1/me/checks/{check_id}", { params: { path: { check_id: id } } }));
}

/* ---------------------------------------------------------------- the ticket */

export function ticketReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/tickets", { signal }));
}

/** Label words in the text (the community's check: a hint, the server decides). */
export function checkTicketText(text: string, signal?: AbortSignal) {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

export function sendTicket(body: Schemas["TicketIn"]) {
  return unwrap(api.POST("/api/v1/me/tickets", { body }));
}

/** A proof file: a private evidence row (never public, never shown to the reported side). */
export function uploadProof(file: UploadSource, kind: string) {
  return uploadEvidence(file, { kind });
}
