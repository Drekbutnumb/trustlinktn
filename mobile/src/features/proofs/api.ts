/**
 * "Mes preuves"' calls. The website's calls are shared whole (`./web/api`, synced: the purchases,
 * the kept files, an order's purchase, the picker's files, the recorder's session and its upload
 * with one more PUT when the first drops); here only what the phone adds: a file picked on the
 * phone sent as a private evidence of the chosen kind, before it is kept.
 */
import {
  checkEvidenceFile,
  toUploadSource,
  uploadEvidence,
  type PickedAsset,
  type ReferenceLimits,
  type UploadSource,
} from "@/lib/api";

export * from "./web/api";

/** A picked file as the upload helpers take it, or the reason it can't go (type, size). */
export async function prepareFile(
  asset: PickedAsset,
  limits: ReferenceLimits | null | undefined,
): Promise<{ source: UploadSource; problem: string | null }> {
  const source = await toUploadSource(asset);
  const problem = checkEvidenceFile(source, limits);
  return { source, problem: problem?.code ?? null };
}

/** One file, sent at once as a private evidence of `kind` (kept afterwards with one call). */
export function sendKeptFile(source: UploadSource, kind: string) {
  return uploadEvidence(source, { kind });
}
