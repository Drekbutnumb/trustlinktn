/**
 * The calls of "Vérifier" beyond the two lookups (`lookupStore` / `lookupPhone` of `@/lib/api`):
 * share code, follow, my checks, the store page of a report,
 * the proof of purchase (`POST /ratings`) and the ticket of "Signaler une erreur dans ce rapport"
 * (the website's StoreReport / ReceiptWindow / ShareCard calls and shell/tickets/api.ts).
 */
import {
  api,
  unwrap,
  uploadEvidence,
  type components,
  type UploadProgress,
  type UploadSource,
} from "@/lib/api";

type Schemas = components["schemas"];
export type MyChecks = Schemas["MyChecksOut"];
export type MyCheck = MyChecks["followed"][number];
export type TicketSubject = Schemas["TicketSubjectRef"];
export type Rating = Schemas["RatingOut"];
export type RatingIn = Schemas["RatingIn"];

/** The short code and web address of a store's shareable report (a number can never be shared). */
export function shareStore(q: string) {
  return unwrap(api.POST("/api/v1/lookup/store/share", { body: { q } }));
}

export function followStore(profileId: string, on: boolean) {
  const params = { path: { profile_id: profileId } };
  return unwrap(
    on
      ? api.PUT("/api/v1/stores/{profile_id}/follow", { params })
      : api.DELETE("/api/v1/stores/{profile_id}/follow", { params }),
  );
}

/** The store page of a store on record (its `slug`): only a verified, open store has one (404 otherwise). */
export function storeByProfile(profileId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
      params: { path: { profile_id: profileId } },
      signal,
    }),
  );
}

/** "Vos vérifications récentes": private to the reader, stores only, never a number. */
export function myChecks(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/checks", { signal }));
}

export function forgetCheck(id: string) {
  return unwrap(api.DELETE("/api/v1/me/checks/{check_id}", { params: { path: { check_id: id } } }));
}

/* ---------------------------------------------------------------- the proof of purchase */

/** The receipt's photo, a private evidence row of the kind the reader picked (never public). */
export function uploadReceipt(
  file: UploadSource,
  kind: string,
  onProgress?: (p: UploadProgress) => void,
) {
  return uploadEvidence(file, { kind, onProgress });
}

/** A rating backed by the receipt (`store_url` + `evidence_id`): it waits for a moderator. */
export function sendRating(body: RatingIn) {
  return unwrap(api.POST("/api/v1/ratings", { body }));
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
