import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUserAllowSuspended, DbSession, RedisDep
from app.models.claims import Evidence
from app.services.evidence import EvidenceService
from app.services.redaction import VIEW_URL_TTL, EvidenceViewer, RedactionService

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
        "video/quicktime or application/pdf",
        examples=["image/jpeg"],
    )
    size_bytes: int = Field(
        gt=0, description="exact file size (limits: GET /api/v1/reference)", examples=[245000]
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
    processing_status: str  # pending | done | skipped | failed
    # The viewer can open the original now with GET /evidence/{id}/view: the uploader;
    # the claim's other party once a moderator approved the claim (files of visible
    # entries); staff (audited). Nobody else. False = the view call would 404.
    viewable: bool
    # A moderator made a blurred copy (optional): open it with ?variant=redacted.
    # (Name kept for compatibility: the other party sees the original anyway.)
    shared_with_other_party: bool

    @classmethod
    def of(
        cls,
        e: Evidence,
        viewer_id: uuid.UUID | None = None,
        *,
        viewer: EvidenceViewer | None = None,
        entry_status: str | None = None,
    ) -> "EvidenceOut":
        """viewer: who is looking, relative to the file's claim (same rule as the view
        link). Without it only the uploader (viewer_id) counts as able to view.
        entry_status: status of the claim entry the file is attached to."""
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
    Returns the evidence (`processing_status` pending until the worker is done).

    Errors: `404 not_found`, `400 upload_missing` (no PUT yet), `400 evidence_rejected`,
    `422 upload_mismatch` (size differs), `422 invalid_file_type` (content doesn't match
    the mime)."""
    ev = await svc.complete(user.id, evidence_id)
    await svc.s.commit()
    return EvidenceOut.of(ev, user.id)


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
    variant: Literal["redacted", "original"] | None = None,
) -> ViewOut:
    """Signed-in user allowed to see this file (`EvidenceOut.viewable`). Returns a
    short-lived link. Who: the uploader; the claim's other party once a moderator
    approved the claim (files of visible entries); staff (audited). Nobody else.
    No variant / `original`: the original file. `redacted`: the blurred copy, if a
    moderator made one (optional).

    Errors: `404 not_found` (unknown or not yours to see), `400 not_published` (no
    blurred copy)."""
    state = request.app.state
    svc = RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)
    url = await svc.view_url(user, evidence_id, variant)
    await session.commit()
    return ViewOut(url=url, expires_in=VIEW_URL_TTL)
