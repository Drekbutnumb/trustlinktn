/**
 * "Modération › Preuves à masquer": every call of the evidence review (backend
 * `app/api/v1/moderation_evidence.py`, `images.py`, `admin.py`), through the typed client only.
 * Opening a file (`getReview`) gives staff the original: the API logs that access.
 */
import { api, unwrap, type components } from "@/lib/api";

type S = components["schemas"];

export type QueueItem = S["ToReviewOut"];
export type Review = S["ReviewOut"];
export type EvidenceFile = S["EvidenceOut"];
export type Box = S["RedactionOut"];
export type BoxIn = S["BoxIn"];
export type BoxKind = BoxIn["kind"];
export type BoxDecision = S["RedactionDecisionIn"]["status"];
export type ReporterMask = S["ReporterMaskOut"];
export type MasksDecision = S["ReporterMasksDecisionIn"]["decision"];
export type Keyframe = S["KeyframeOut"];
export type KeyframeFace = S["KeyframeFaceOut"];
export type FaceDecision = S["KeyframeFaceDecisionIn"]["status"];
export type ImageView = S["ImageOut"];
export type ImageMatch = S["MatchOut"];
export type WebResult = S["WebResult"];
export type ClaimPublish = S["ClaimPublishOut"];

/** `GET /moderation/evidence/to-review?limit=`: files the other party can't see yet, oldest first. */
export const listToReview = (limit: number, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/evidence/to-review", { params: { query: { limit } }, signal }),
  );

/** `GET /moderation/evidence/{id}`: the file, what was read in it, its boxes, the original link. */
export const getReview = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/evidence/{evidence_id}", {
      params: { path: { evidence_id: id } },
      signal,
    }),
  );

/** `POST /moderation/evidence/{id}/redactions`: a box the moderator drew (confirmed at once). */
export const drawBox = (id: string, box: BoxIn) =>
  unwrap(
    api.POST("/api/v1/moderation/evidence/{evidence_id}/redactions", {
      params: { path: { evidence_id: id } },
      body: box,
    }),
  );

/** `POST /moderation/redactions/{id}/decision`: masked (confirmed) or left visible (rejected). */
export const decideBox = (redactionId: string, status: BoxDecision) =>
  unwrap(
    api.POST("/api/v1/moderation/redactions/{redaction_id}/decision", {
      params: { path: { redaction_id: redactionId } },
      body: { status },
    }),
  );

/** `POST /moderation/evidence/{id}/reporter-masks/decision`: adopt or dismiss the reporter's zones. */
export const decideReporterMasks = (id: string, decision: MasksDecision) =>
  unwrap(
    api.POST("/api/v1/moderation/evidence/{evidence_id}/reporter-masks/decision", {
      params: { path: { evidence_id: id } },
      body: { decision },
    }),
  );

/** `POST /moderation/evidence/{id}/keyframes/{index}/faces/{face_id}/decision` (a video frame). */
export const decideFace = (id: string, index: number, faceId: string, status: FaceDecision) =>
  unwrap(
    api.POST(
      "/api/v1/moderation/evidence/{evidence_id}/keyframes/{index}/faces/{face_id}/decision",
      {
        params: { path: { evidence_id: id, index, face_id: faceId } },
        body: { status },
      },
    ),
  );

/** `POST /moderation/evidence/{id}/publish`: renders the masked copy; the other party sees it. */
export const publishEvidence = (id: string) =>
  unwrap(
    api.POST("/api/v1/moderation/evidence/{evidence_id}/publish", {
      params: { path: { evidence_id: id } },
    }),
  );

/** `POST /moderation/claims/{id}/evidence/publish`: every reviewed file of the claim at once. */
export const publishClaimEvidence = (claimId: string) =>
  unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/evidence/publish", {
      params: { path: { claim_id: claimId } },
    }),
  );

/** `GET /moderation/evidence/{id}/similar`: the same or similar images anywhere (images only). */
export const similarToEvidence = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/evidence/{evidence_id}/similar", {
      params: { path: { evidence_id: id } },
      signal,
    }),
  );

/** `GET /moderation/images/{image_id}/similar`: the same, from one indexed image (a match). */
export const similarToImage = (imageId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/images/{image_id}/similar", {
      params: { path: { image_id: imageId } },
      signal,
    }),
  );

/** `POST /moderation/images/{image_id}/web-search`: a public photo searched on the web. */
export const webSearchImage = (imageId: string) =>
  unwrap(
    api.POST("/api/v1/moderation/images/{image_id}/web-search", {
      params: { path: { image_id: imageId } },
    }),
  );

/** `POST /admin/evidence/{id}/reprocess` (admin): metadata, fingerprint and suggestions again. */
export const reprocessEvidence = (id: string) =>
  unwrap(
    api.POST("/api/v1/admin/evidence/{evidence_id}/reprocess", {
      params: { path: { evidence_id: id } },
    }),
  );
