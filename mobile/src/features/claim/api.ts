import { mediaUrl } from "@/components/brand";
import { api, readBlob, retype, unwrap, type UploadSource } from "@/lib/api";

export async function evidenceViewUrl(
  evidenceId: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const out = await unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/view", {
      params: { path: { evidence_id: evidenceId } },
      signal,
    }),
  );
  return mediaUrl(out.url);
}

export async function fileFrom(uri: string, name: string, mime: string): Promise<UploadSource> {
  const raw = await readBlob(uri);
  return Object.assign(retype(raw, mime), { name }) as UploadSource;
}
