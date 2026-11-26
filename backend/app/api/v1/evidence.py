import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUserAllowSuspended, DbSession, RedisDep
from app.models.claims import Evidence
from app.services import pdf_pages, video_evidence
from app.services.evidence import EvidenceService
from app.services.evidence_kind import shape_of
from app.services.redaction import VIEW_URL_TTL, EvidenceViewer, RedactionService
from app.services.reporter_masks import Box, ReporterMaskService

router = APIRouter(prefix="/api/v1/evidence", tags=["evidence"])


def get_evidence_service(
    request: Request, session: DbSession, redis: RedisDep, settings: AppSettings
) -> EvidenceService:
    state = request.app.state
    return EvidenceService(session, redis, state.s3, state.s3_public, settings.s3_bucket_evidence)


Service = Annotated[EvidenceService, Depends(get_evidence_service)]


class UploadIn(BaseModel):
    kind: str = Field(
        max_length=32,
        description="an evidence kind code (GET /api/v1/reference: evidence_kinds)",
        examples=["chat_screenshot"],
    )
    mime: str = Field(
        max_length=64,
        description="image/jpeg, image/png, image/webp, image/heic, video/mp4, "
        "video/quicktime, video/webm or application/pdf",
        examples=["image/jpeg"],
    )
    size_bytes: int = Field(
        gt=0, description="exact file size (limits: GET /api/v1/reference)", examples=[245000]
    )


class VideoOut(BaseModel):
    """What was read from a video file (OpenCV, in the worker): shown as
    "vidéo · 0:42 · 720x1280". No picture or frame is part of it."""

    duration_seconds: float | None = Field(description="frames / fps; null when unknown")
    duration_label: str | None = Field(description='the duration as "0:42" or "1:02:05"')
    width: int | None = Field(description="pixels, as the video is shown")
    height: int | None
    fps: float | None
    frame_count: int | None
    unreadable: bool = Field(
        description="true when the file could not be read: the other fields are null and the "
        "video is reviewed by a moderator as before"
    )


class EvidenceOut(BaseModel):
    id: uuid.UUID
    kind: str
    mime: str
    size_bytes: int
    status: str
    strength_level: int
    reused_elsewhere: bool
    uploaded_at: datetime | None
    processing_status: str
    viewable: bool
    shared_with_other_party: bool
    video: VideoOut | None = Field(
        default=None,
        description="a video's duration and size once the worker read it (null for any other "
        "file, or while it is processing)",
    )
    pages: int | None = Field(
        default=None,
        description="a PDF: how many of its pages were rendered as pictures (open them with "
        "`view?variant=page&page=N`, N from 0); null for any other file or while it is processing",
    )
    pages_total: int | None = Field(
        default=None, description="a PDF: its number of pages (only the first ones are rendered)"
    )
    same_as_id: uuid.UUID | None = Field(
        default=None,
        description="set only by `complete`: your own earlier upload with exactly the same bytes "
        "(null if none), so a claim window can refuse the same file twice",
    )

    @classmethod
    def of(
        cls,
        e: Evidence,
        viewer_id: uuid.UUID | None = None,
        *,
        viewer: EvidenceViewer | None = None,
        entry_status: str | None = None,
    ) -> "EvidenceOut":
        shared = e.redacted_key is not None
        who = viewer or EvidenceViewer(viewer_id)
        return cls(
            id=e.id,
            kind=e.kind_code,
            mime=e.mime,
            size_bytes=e.size_bytes,
            status=e.status,
            strength_level=e.strength_level,
            reused_elsewhere=e.duplicate_of_id is not None,
            uploaded_at=e.uploaded_at,
            processing_status=e.processing_status or "pending",
            viewable=who.can_view(e, entry_status),
            shared_with_other_party=shared,
            video=VideoOut(**seen) if (seen := video_evidence.summary(e)) else None,
            pages=len(pdf_pages.rendered(e)) if pdf_pages.facts_of(e) else None,
            pages_total=(pdf_pages.facts_of(e) or {}).get("pages"),
        )


class UploadOut(BaseModel):
    evidence: EvidenceOut
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str]
    expires_in: int


@router.post("/uploads", response_model=UploadOut, summary="Start an evidence upload")
async def create_evidence_upload(
    body: UploadIn, user: CurrentUserAllowSuspended, svc: Service
) -> UploadOut:
    """Signed-in user. Step 1: returns the evidence record and a presigned URL; PUT the
    file bytes to it with the given headers, then call `completeEvidenceUpload`.
    A suspended account can upload too: every reply needs evidence (right of reply);
    the routes that use evidence decide what it may do with it.
    Errors: `422 invalid_kind`, `422 invalid_file_type` (mime not accepted), `422
    file_too_large`, `429 rate_limited`."""
    ticket = await svc.create_upload(user.id, body.kind, body.mime, body.size_bytes)
    await svc.s.commit()
    return UploadOut(
        evidence=EvidenceOut.of(ticket.evidence, user.id),
        upload_url=ticket.upload_url,
        headers=ticket.headers,
        expires_in=ticket.expires_in,
    )


@router.post("/{evidence_id}/complete", response_model=EvidenceOut, summary="Finish an upload")
async def complete_evidence_upload(
    evidence_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Service
) -> EvidenceOut:
    """The uploader. Step 2: after the PUT, confirm. The server checks size and file
    type, fingerprints the file and queues its processing (OCR, blur suggestions...).
    Returns the evidence (`processing_status` pending until the worker is done) and
    `same_as_id`, your own earlier upload with the same bytes if there is one.
    Errors: `404 not_found`, `400 upload_missing` (no PUT yet), `400 evidence_rejected`,
    `422 upload_mismatch` (size differs), `422 invalid_file_type` (content doesn't match
    the mime)."""
    ev = await svc.complete(user.id, evidence_id)
    same_as = await svc.own_copy_of(ev)
    await svc.s.commit()
    return EvidenceOut.of(ev, user.id).model_copy(update={"same_as_id": same_as})


class ViewOut(BaseModel):
    url: str
    expires_in: int


@router.get("/{evidence_id}/view", response_model=ViewOut, summary="Link to view evidence")
async def view_evidence(
    evidence_id: uuid.UUID,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    user: CurrentUserAllowSuspended,
    variant: Literal["redacted", "original", "page"] | None = None,
    page: int = Query(default=0, ge=0, description="variant `page`: the PDF page, from 0"),
) -> ViewOut:
    """Signed-in user allowed to see this file (`EvidenceOut.viewable`). Returns a
    short-lived link. Who: the uploader; the claim's other party once a moderator
    approved the claim (files of visible entries); staff (audited). Nobody else.
    No variant / `original`: the original file. `redacted`: the blurred copy, if a
    moderator made one (optional). `page`: one rendered page of a PDF (a PNG); a PDF file
    itself goes only to staff and back to its uploader, everyone else reads its pages. Staff
    opening someone's original: logged with a reason, filled in from the case when it is theirs
    (assigned, decided, still open); a case that is not theirs needs a reason first
    (`POST /moderation/claims/{claim_id}/original-access`).
    Errors: `404 not_found` (unknown or not yours to see, or no such page), `400
    not_published` (no blurred copy), `403 pdf_pages_only` (a PDF: open its pages), `400
    not_processed` (the PDF is not rendered yet), `422 not_a_pdf` (`page` on another file),
    `403 original_reason_required` (staff: give a reason first; `claim_id`, `reasons`)."""
    state = request.app.state
    svc = RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)
    url = await svc.view_url(user, evidence_id, variant, page)
    await session.commit()
    return ViewOut(url=url, expires_in=VIEW_URL_TTL)


class MaskBoxIn(BaseModel):
    """A zone to hide, as shares of the image: x, y = top left corner, w, h = size (0..1)."""

    x: float = Field(ge=0, le=1, examples=[0.12])
    y: float = Field(ge=0, le=1, examples=[0.4])
    w: float = Field(gt=0, le=1, examples=[0.3])
    h: float = Field(gt=0, le=1, examples=[0.05])


class MaskBoxOut(MaskBoxIn):
    pass


class SuggestedMaskOut(MaskBoxOut):
    kind: Literal["face", "phone", "name", "address", "rib", "plate", "other"] = Field(
        description="what the zone hides"
    )
    source: Literal["face_detector", "ocr", "ai"] = Field(description="who proposed it")
    confidence: float | None


class ReporterMasksIn(BaseModel):
    boxes: list[MaskBoxIn] = Field(
        max_length=100,
        description="the zones to hide, replacing the earlier ones (empty: none). At most "
        "`reporter_masks_max_boxes` (setting)",
    )


class ReporterMasksOut(BaseModel):
    evidence_id: uuid.UUID
    boxes: list[MaskBoxOut]


class MaskSuggestionsOut(ReporterMasksOut):
    processing_status: str = Field(
        description="pending: the image is still being read, `suggestions` is empty for now "
        "(ask again); done | skipped | failed"
    )
    suggestions: list[SuggestedMaskOut] = Field(
        description="zones the system proposes (faces, lines with a phone number), not decided by "
        "anyone yet; `boxes` are yours"
    )
    looks_like: Literal["screenshot", "photo", "no_product"] | None = Field(
        default=None,
        description="once read: no_product (a photo of the item in which the image model sees "
        "no product: it can't join a claim, `422 not_a_product_photo`), screenshot (a "
        "screen-shaped picture full of text, no camera data) or photo; null while pending",
    )


@router.get(
    "/{evidence_id}/mask-suggestions",
    response_model=MaskSuggestionsOut,
    summary="Zones proposed to hide on my screenshot",
)
async def get_mask_suggestions(
    evidence_id: uuid.UUID, session: DbSession, user: CurrentUserAllowSuspended
) -> MaskSuggestionsOut:
    """The uploader, an image. The zones the evidence pipeline already found (faces, lines with a
    phone number) as shares of the image, the zones you drew yourself (`boxes`) and
    `looks_like` (screenshot or photo, a hint only). The reading
    takes a few seconds after the upload: `processing_status` pending = ask again. Only you see
    this; nothing is public.
    Errors: `404 not_found` (unknown or not yours), `422 not_an_image`."""
    r = await ReporterMaskService(session).suggestions(user, evidence_id)
    return MaskSuggestionsOut(
        evidence_id=r.evidence.id,
        processing_status=r.evidence.processing_status or "pending",
        looks_like=await shape_of(session, r.evidence),
        suggestions=[
            SuggestedMaskOut(
                x=s.box.x,
                y=s.box.y,
                w=s.box.w,
                h=s.box.h,
                kind=s.kind,
                source=s.source,
                confidence=s.confidence,
            )
            for s in r.suggestions
        ],
        boxes=[MaskBoxOut(x=b.x, y=b.y, w=b.w, h=b.h) for b in r.boxes],
    )


@router.post(
    "/{evidence_id}/reporter-masks",
    response_model=ReporterMasksOut,
    summary="Hide parts of my screenshot",
)
async def set_reporter_masks(
    evidence_id: uuid.UUID,
    body: ReporterMasksIn,
    session: DbSession,
    user: CurrentUserAllowSuspended,
) -> ReporterMasksOut:
    """The uploader, an image not attached to a claim yet. Keeps the zones you want hidden
    (replacing the earlier ones). They are a proposal for the masked copy of a public dispute:
    a moderator adopts or dismisses them, and confirms the masking before any copy is public.
    Your original is never touched; the other side and staff still see it.
    Errors: `404 not_found` (unknown or not yours), `409 evidence_attached` (already part of a
    claim), `422 not_an_image`, `422 too_many_boxes`, `422 invalid_box` (outside the image)."""
    boxes = await ReporterMaskService(session).set_boxes(
        user, evidence_id, [Box(b.x, b.y, b.w, b.h) for b in body.boxes]
    )
    await session.commit()
    return ReporterMasksOut(
        evidence_id=evidence_id, boxes=[MaskBoxOut(x=b.x, y=b.y, w=b.w, h=b.h) for b in boxes]
    )
