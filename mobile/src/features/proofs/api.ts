import {
  checkEvidenceFile,
  toUploadSource,
  uploadEvidence,
  type PickedAsset,
  type ReferenceLimits,
  type UploadSource,
} from "@/lib/api";

export * from "./web/api";

export async function prepareFile(
  asset: PickedAsset,
  limits: ReferenceLimits | null | undefined,
): Promise<{ source: UploadSource; problem: string | null }> {
  const source = await toUploadSource(asset);
  const problem = checkEvidenceFile(source, limits);
  return { source, problem: problem?.code ?? null };
}

export function sendKeptFile(source: UploadSource, kind: string) {
  return uploadEvidence(source, { kind });
}
