/**
 * Staff views the moderator queues share: an evidence original (the API logs every opening) and
 * an account seen by staff (no phone: a number is shown only through the audited reveal).
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type StaffUser = components["schemas"]["UserOut"];
export type FileLink = components["schemas"]["ViewOut"];

/** A short-lived link to an evidence file; `original` is the unblurred file (audited). */
export const viewEvidence = (
  evidenceId: string,
  variant: "original" | "redacted" = "original",
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/evidence/{evidence_id}/view", {
      params: { path: { evidence_id: evidenceId }, query: { variant } },
      signal,
    }),
  );

/** An account as staff see it: claims filed and against, sanctions, stores, credibility. */
export const getStaffUser = (userId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/users/{user_id}", {
      params: { path: { user_id: userId } },
      signal,
    }),
  );
