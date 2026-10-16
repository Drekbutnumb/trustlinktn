/**
 * Messages' calls. The conversation calls are the website's (`./web/api`, synced); here only what the
 * phone adds: a photo picked on the phone sent as a message photo, and the report of a message (the
 * website's ticket window lives in its shell, so its few calls are repeated here).
 */
import { api, toUploadSource, unwrap, uploadEvidence, type PickedAsset } from "@/lib/api";
import { apiOrigin } from "@/lib/config";

import { uploadPhoto } from "./web/api";

export * from "./web/api";

/** A photo picked on the phone, uploaded as a message photo (`POST /media/uploads`). */
export async function uploadPickedPhoto(asset: PickedAsset) {
  const source = await toUploadSource(asset);
  // the website's helper takes a File; the phone's Blob with a name and a type is the same thing
  return uploadPhoto(source as unknown as File);
}

/** A storage URL as the phone can load it (relative ones go to the API's origin). */
export function absoluteUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^(https?:|data:|blob:|file:)/.test(url) ? url : `${apiOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;
}

/* ---------------------------------------------------------------- the report (a ticket) */

export function ticketReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/tickets", { signal }));
}
export type TicketReference = Awaited<ReturnType<typeof ticketReference>>;
export type TicketSubject = TicketReference["subjects"][number];

export function sendTicket(body: {
  subject: string;
  reason: string;
  target_type?: string | null;
  target_id?: string | null;
  body: string;
  evidence_ids?: string[];
}) {
  return unwrap(api.POST("/api/v1/me/tickets", { body }));
}

/** A proof file: a private evidence row (never public, never shown to the reported side). */
export async function uploadProof(asset: PickedAsset, kind: string) {
  return uploadEvidence(await toUploadSource(asset), { kind });
}
