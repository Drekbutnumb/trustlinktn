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

export function storeByProfile(profileId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
      params: { path: { profile_id: profileId } },
      signal,
    }),
  );
}

export function myChecks(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/checks", { signal }));
}

export function forgetCheck(id: string) {
  return unwrap(api.DELETE("/api/v1/me/checks/{check_id}", { params: { path: { check_id: id } } }));
}

export function uploadReceipt(
  file: UploadSource,
  kind: string,
  onProgress?: (p: UploadProgress) => void,
) {
  return uploadEvidence(file, { kind, onProgress });
}

export function sendRating(body: RatingIn) {
  return unwrap(api.POST("/api/v1/ratings", { body }));
}

export function ticketReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/tickets", { signal }));
}

export function checkTicketText(text: string, signal?: AbortSignal) {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

export function sendTicket(body: Schemas["TicketIn"]) {
  return unwrap(api.POST("/api/v1/me/tickets", { body }));
}

export function uploadProof(file: UploadSource, kind: string) {
  return uploadEvidence(file, { kind });
}
