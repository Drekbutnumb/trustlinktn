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
export type OcrWord = S["OcrWordOut"];
export type EvidenceCite = S["EvidenceCiteOut"];
export type PictureSign = S["PictureSignOut"];

export const listToReview = (limit: number, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/evidence/to-review", { params: { query: { limit } }, signal }),
  );

export const getReview = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/evidence/{evidence_id}", {
      params: { path: { evidence_id: id } },
      signal,
    }),
  );

export const drawBox = (id: string, box: BoxIn) =>
  unwrap(
    api.POST("/api/v1/moderation/evidence/{evidence_id}/redactions", {
      params: { path: { evidence_id: id } },
      body: box,
    }),
  );

export const decideBox = (redactionId: string, status: BoxDecision) =>
  unwrap(
    api.POST("/api/v1/moderation/redactions/{redaction_id}/decision", {
      params: { path: { redaction_id: redactionId } },
      body: { status },
    }),
  );

export const decideReporterMasks = (id: string, decision: MasksDecision) =>
  unwrap(
    api.POST("/api/v1/moderation/evidence/{evidence_id}/reporter-masks/decision", {
      params: { path: { evidence_id: id } },
      body: { decision },
    }),
  );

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

export const publishEvidence = (id: string) =>
  unwrap(
    api.POST("/api/v1/moderation/evidence/{evidence_id}/publish", {
      params: { path: { evidence_id: id } },
    }),
  );

export const publishClaimEvidence = (claimId: string) =>
  unwrap(
    api.POST("/api/v1/moderation/claims/{claim_id}/evidence/publish", {
      params: { path: { claim_id: claimId } },
    }),
  );

export const similarToEvidence = (id: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/evidence/{evidence_id}/similar", {
      params: { path: { evidence_id: id } },
      signal,
    }),
  );

export const similarToImage = (imageId: string, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/images/{image_id}/similar", {
      params: { path: { image_id: imageId } },
      signal,
    }),
  );

export const webSearchImage = (imageId: string) =>
  unwrap(
    api.POST("/api/v1/moderation/images/{image_id}/web-search", {
      params: { path: { image_id: imageId } },
    }),
  );

export const rawFileUrl = async (id: string) =>
  (
    await unwrap(
      api.GET("/api/v1/evidence/{evidence_id}/view", {
        params: { path: { evidence_id: id }, query: { variant: "original" } },
      }),
    )
  ).url;

export const reprocessEvidence = (id: string) =>
  unwrap(
    api.POST("/api/v1/admin/evidence/{evidence_id}/reprocess", {
      params: { path: { evidence_id: id } },
    }),
  );
