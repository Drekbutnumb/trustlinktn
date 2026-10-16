/**
 * The phone's own call around the website's claim window (`./web/api.ts` is the website's, synced):
 * a proof restored from a draft is shown again from its view link (as the dispute thread opens a
 * party's proof, `GET /evidence/{id}/view`). The uploader sees the original; nobody else does here.
 */
import { mediaUrl } from "@/components/brand";
import { api, unwrap } from "@/lib/api";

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
