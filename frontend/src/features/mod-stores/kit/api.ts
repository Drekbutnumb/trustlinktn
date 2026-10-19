import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type StaffUser = components["schemas"]["UserOut"];
export type FileLink = components["schemas"]["ViewOut"];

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

export const getStaffUser = (userId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/users/{user_id}", {
      params: { path: { user_id: userId } },
      signal,
    }),
  );
