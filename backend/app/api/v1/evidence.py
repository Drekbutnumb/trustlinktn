import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.models.claims import Evidence
from app.services.evidence import EvidenceService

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

    @classmethod
    def of(cls, e: Evidence) -> "EvidenceOut":
        return cls(
            id=e.id,
            kind=e.kind_code,
            mime=e.mime,
            size_bytes=e.size_bytes,
            status=e.status,
            strength_level=e.strength_level,
            reused_elsewhere=e.duplicate_of_id is not None,
            uploaded_at=e.uploaded_at,
        )


class UploadOut(BaseModel):
    evidence: EvidenceOut
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str]
    expires_in: int


@router.post("/uploads", response_model=UploadOut)
async def create_upload(body: UploadIn, user: CurrentUser, svc: Service) -> UploadOut:
    """Step 1: get a URL, then PUT the file bytes to it with the given headers."""
    ticket = await svc.create_upload(user.id, body.kind, body.mime, body.size_bytes)
    await svc.s.commit()
    return UploadOut(
        evidence=EvidenceOut.of(ticket.evidence),
        upload_url=ticket.upload_url,
        headers=ticket.headers,
        expires_in=ticket.expires_in,
    )


@router.post("/{evidence_id}/complete", response_model=EvidenceOut)
async def complete_upload(evidence_id: uuid.UUID, user: CurrentUser, svc: Service) -> EvidenceOut:
    """Step 2: after the PUT, confirm. The server verifies and fingerprints the file."""
    ev = await svc.complete(user.id, evidence_id)
    await svc.s.commit()
    return EvidenceOut.of(ev)
