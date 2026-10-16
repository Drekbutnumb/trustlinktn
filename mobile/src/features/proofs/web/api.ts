// SYNCED FROM frontend/src/features/proofs/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The proof locker's calls ("Mes preuves", project-context 14): the purchases of the account and
 * the files kept in them, the files a claim may take ("Depuis mes preuves"), what is kept for one
 * order, and the in-app recorder (open a session, send the video, finish). Private to the account.
 */
import { api, unwrap, type components } from "@/lib/api";
import { putUploadBytes, type UploadSource } from "@/lib/api/uploads";

type Schemas = components["schemas"];

export type ProofsReference = Schemas["ProofReferenceOut"];
export type Purchase = Schemas["ProofPurchaseOut"];
export type PurchasePage = Schemas["ProofPurchasePageOut"];
export type KeptFile = Schemas["KeptFileOut"];
export type PickableFile = Schemas["PickableFileOut"];
export type OrderProofs = Schemas["OrderProofsOut"];
export type CaptureSession = Schemas["CaptureSessionOut"];
export type RecordingDone = Schemas["RecordingDoneOut"];
export type PurchaseIn = Schemas["ProofPurchaseIn"];
export type PurchasePatch = Schemas["ProofPurchasePatchIn"];
export type Side = Purchase["side"];

export const proofsReference = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/proofs/reference", { signal }));

export const listPurchases = (
  q: { side?: Side; cursor?: string | null; limit?: number } = {},
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/me/proofs", {
      params: {
        query: { side: q.side ?? "buyer", cursor: q.cursor ?? undefined, limit: q.limit },
      },
      signal,
    }),
  );

export const getPurchase = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/me/proofs/{purchase_id}", { params: { path: { purchase_id: id } }, signal }),
  );

export const createPurchase = (body: PurchaseIn) => unwrap(api.POST("/api/v1/me/proofs", { body }));

export const patchPurchase = (id: string, body: PurchasePatch) =>
  unwrap(
    api.PATCH("/api/v1/me/proofs/{purchase_id}", { params: { path: { purchase_id: id } }, body }),
  );

export const removePurchase = (id: string) =>
  unwrap(api.DELETE("/api/v1/me/proofs/{purchase_id}", { params: { path: { purchase_id: id } } }));

export const keepFiles = (id: string, evidenceIds: string[]) =>
  unwrap(
    api.POST("/api/v1/me/proofs/{purchase_id}/files", {
      params: { path: { purchase_id: id } },
      body: { evidence_ids: evidenceIds },
    }),
  );

export const removeFile = (purchaseId: string, fileId: string) =>
  unwrap(
    api.DELETE("/api/v1/me/proofs/{purchase_id}/files/{file_id}", {
      params: { path: { purchase_id: purchaseId, file_id: fileId } },
    }),
  );

/** "Depuis mes preuves": the kept files a claim (or a proof of purchase) may still take. */
export const pickableFiles = (
  q: { kinds?: readonly string[]; images?: boolean } = {},
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/me/proofs/files", {
      params: {
        query: {
          usable: true,
          kinds: q.kinds && q.kinds.length ? [...q.kinds] : undefined,
          images: q.images || undefined,
        },
      },
      signal,
    }),
  );

export const orderProofs = (orderId: string, side: Side, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/me/proofs/orders/{order_id}", {
      params: { path: { order_id: orderId }, query: { side } },
      signal,
    }),
  );

/* ---- the recorder ---- */

export const openRecording = (body: {
  purpose: string;
  order_id?: string | null;
  purchase_id?: string | null;
}) => unwrap(api.POST("/api/v1/me/proofs/recordings", { body }));

/**
 * Sends a finished recording: asks for the upload (the server's end time), PUTs the bytes, then
 * finishes (the server's sha256, the file kept in the locker). A dropped PUT is tried once more.
 */
export async function sendRecording(
  session: CaptureSession,
  video: UploadSource,
  mime: string,
  onProgress?: (ratio: number) => void,
): Promise<RecordingDone> {
  const ticket = await unwrap(
    api.POST("/api/v1/me/proofs/recordings/{session_id}/upload", {
      params: { path: { session_id: session.id } },
      body: { nonce: session.nonce, mime, size_bytes: video.size },
    }),
  );
  const put = () =>
    putUploadBytes(ticket, video, {
      onProgress: (loaded, total) => onProgress?.(total ? loaded / total : 0),
    });
  try {
    await put();
  } catch {
    await put();
  }
  return unwrap(
    api.POST("/api/v1/me/proofs/recordings/{session_id}/complete", {
      params: { path: { session_id: session.id } },
      body: { nonce: session.nonce },
    }),
  );
}
