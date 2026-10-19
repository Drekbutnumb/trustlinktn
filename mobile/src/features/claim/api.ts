import { mediaUrl } from "@/components/brand";
import { api, unwrap, type UploadSource } from "@/lib/api";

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
  const response = await fetch(uri);
  if (!response.ok) throw new Error(`file not readable (${response.status})`);
  const raw = await response.blob();
  const blob = raw.type === mime ? raw : new Blob([raw], { type: mime });
  return Object.assign(blob, { name }) as UploadSource;
}
