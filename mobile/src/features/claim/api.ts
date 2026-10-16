/**
 * The phone's own calls around the website's claim window (`./web/api.ts` is the website's, synced):
 * a proof restored from a draft is shown again from its view link (as the dispute thread opens a
 * party's proof, `GET /evidence/{id}/view`), and a proof whose kind changes is read back to be sent
 * again. The uploader sees the original; nobody else does here.
 */
import { mediaUrl } from "@/components/brand";
import { api, unwrap, type UploadSource } from "@/lib/api";

/** A short-lived link to one of my proofs (absolute, ready for `expo-image`). */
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

/**
 * A file again, from the phone's own copy or a view link (the website keeps the File in memory):
 * a Blob with its name and type, as the shared upload helpers take it.
 */
export async function fileFrom(uri: string, name: string, mime: string): Promise<UploadSource> {
  const response = await fetch(uri);
  if (!response.ok) throw new Error(`file not readable (${response.status})`);
  const raw = await response.blob();
  const blob = raw.type === mime ? raw : new Blob([raw], { type: mime });
  return Object.assign(blob, { name }) as UploadSource;
}
