import { api, unwrap, type components } from "@/lib/api";

import { PHOTO_LIMIT } from "./data";

type S = components["schemas"];
export type ReviewPhoto = S["ReviewPhotoItemOut"];
export type ReviewPhotoDecided = S["ReviewPhotoDecidedOut"];
export type RatingToCheck = S["RatingReviewOut"];
export type EvidenceReview = S["ReviewOut"];

export function listReviewPhotos(signal?: AbortSignal): Promise<ReviewPhoto[]> {
  return unwrap(
    api.GET("/api/v1/moderation/review-photos", {
      params: { query: { limit: PHOTO_LIMIT } },
      signal,
    }),
  );
}

export function decideReviewPhoto(
  ratingId: string,
  mediaId: string,
  decision: "show" | "hide",
  reason: string | null,
): Promise<ReviewPhotoDecided> {
  return unwrap(
    api.POST("/api/v1/moderation/review-photos/{rating_id}/{media_id}", {
      params: { path: { rating_id: ratingId, media_id: mediaId } },
      body: { decision, reason: reason?.trim() || null },
    }),
  );
}

export function listRatingsToCheck(signal?: AbortSignal): Promise<RatingToCheck[]> {
  return unwrap(api.GET("/api/v1/moderation/ratings", { signal }));
}

export function decideRating(
  ratingId: string,
  decision: "publish" | "reject",
  reason: string,
): Promise<RatingToCheck> {
  return unwrap(
    api.POST("/api/v1/moderation/ratings/{rating_id}/decision", {
      params: { path: { rating_id: ratingId } },
      body: { decision, reason: reason.trim() },
    }),
  );
}

export function openEvidence(evidenceId: string, signal?: AbortSignal): Promise<EvidenceReview> {
  return unwrap(
    api.GET("/api/v1/moderation/evidence/{evidence_id}", {
      params: { path: { evidence_id: evidenceId } },
      signal,
    }),
  );
}
