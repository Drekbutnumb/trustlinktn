import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUserAllowSuspended, DbSession, RedisDep
from app.models.claims import Evidence
from app.services.evidence import EvidenceService
from app.services.redaction import VIEW_URL_TTL, RedactionService

router = APIRouter(prefix="/api/v1/evidence", tags=["evidence"])


def get_evidence_service(
    request: Request, session: DbSession, redis: RedisDep, settings: AppSettings
) -> EvidenceService:
    state = request.app.state
    return EvidenceService(session, redis, state.s3, state.s3_public, settings.s3_bucket_evidence)


Service = Annotated[EvidenceService, Depends(get_evidence_service)]


class UploadIn(BaseModel):
    kind: str = Field(max_length=32)
    mime: str = Field(max_length=64)
    size_bytes: int = Field(gt=0)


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
    # The viewer can open it now with GET /evidence/{id}/view (no variant): the
    # uploader always; the other party once a moderator reviewed it (blurred copy).
    viewable: bool
    # A reviewed (blurred) copy is published: the other party can see it.
    shared_with_other_party: bool

    @classmethod
    def of(cls, e: Evidence, viewer_id: uuid.UUID | None = None) -> "EvidenceOut":
        shared = e.redacted_key is not None
        own = viewer_id is not None and e.uploader_user_id == viewer_id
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
            viewable=e.status == "uploaded" and (own or shared),
            shared_with_other_party=shared,
        )


class UploadOut(BaseModel):
    evidence: EvidenceOut
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str]
    expires_in: int


@router.post("/uploads", response_model=UploadOut)
async def create_upload(body: UploadIn, user: CurrentUserAllowSuspended, svc: Service) -> UploadOut:
    """Step 1: get a URL, then PUT the file bytes to it with the given headers.
    A suspended account can upload too: every reply needs evidence (right of reply);
    the routes that use evidence decide what it may do with it."""
    ticket = await svc.create_upload(user.id, body.kind, body.mime, body.size_bytes)
    await svc.s.commit()
    return UploadOut(
        evidence=EvidenceOut.of(ticket.evidence, user.id),
        upload_url=ticket.upload_url,
        headers=ticket.headers,
        expires_in=ticket.expires_in,
    )


@router.post("/{evidence_id}/complete", response_model=EvidenceOut)
async def complete_upload(
    evidence_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Service
) -> EvidenceOut:
    """Step 2: after the PUT, confirm. The server verifies and fingerprints the file."""
    ev = await svc.complete(user.id, evidence_id)
    await svc.s.commit()
    return EvidenceOut.of(ev, user.id)


class ViewOut(BaseModel):
    url: str
    expires_in: int


@router.get("/{evidence_id}/view", response_model=ViewOut)
async def view_evidence(
    evidence_id: uuid.UUID,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    user: CurrentUserAllowSuspended,
    variant: Literal["redacted", "original"] | None = None,
) -> ViewOut:
    """Short-lived link. Original: uploader and staff (audited). Redacted (blurred,
    after moderator review): the other party too. No variant: the original for the
    uploader, the blurred copy for everyone else."""
    state = request.app.state
    svc = RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)
    url = await svc.view_url(user, evidence_id, variant)
    await session.commit()
    return ViewOut(url=url, expires_in=VIEW_URL_TTL)
