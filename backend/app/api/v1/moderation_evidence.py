"""Staff: review evidence, confirm / reject / draw redaction boxes, publish."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, DbSession, require_role
from app.api.v1.evidence import EvidenceOut
from app.models.claims import Redaction
from app.models.users import User
from app.services.redaction import RedactionService

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: evidence"])

Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Kind = Literal["face", "phone", "name", "address", "rib", "plate", "other"]


def get_redaction_service(
    request: Request, session: DbSession, settings: AppSettings
) -> RedactionService:
    state = request.app.state
    return RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)


Service = Annotated[RedactionService, Depends(get_redaction_service)]


class RedactionOut(BaseModel):
    id: uuid.UUID
    source: str
    kind: str
    x: int
    y: int
    w: int
    h: int
    confidence: float | None
    status: str

    @classmethod
    def of(cls, r: Redaction) -> "RedactionOut":
        return cls(
            id=r.id,
            source=r.source,
            kind=r.kind,
            x=r.x,
            y=r.y,
            w=r.w,
            h=r.h,
            confidence=r.confidence,
            status=r.status,
        )


class SimilarOut(BaseModel):
    evidence_id: uuid.UUID
    distance: int  # 0 = identical image, up to 6 = near-identical


class ReviewOut(BaseModel):
    evidence: EvidenceOut
    processing_status: str
    width: int | None  # boxes are in these pixels (display orientation)
    height: int | None
    metadata: dict | None  # device, edit software, dates, GPS presence (staff only)
    redactions: list[RedactionOut]
    similar: list[SimilarOut]
    published: bool
    claim_id: uuid.UUID | None
    entry_role: str | None  # claimant | respondent | moderator
    preview_url: str  # the original, for the blur editor (staff access is audited)
    published_url: str | None  # what the other party sees


class ToReviewOut(BaseModel):
    evidence: EvidenceOut
    claim_id: uuid.UUID
    claim_status: str
    entry_role: str  # claimant | respondent
    entry_type: str  # opening | response | rebuttal | ...
    suggested_boxes: int  # undecided blur suggestions


class ClaimPublishOut(BaseModel):
    published: list[uuid.UUID]
    needs_review: list[uuid.UUID]  # undecided boxes, still processing, or failed


class BoxIn(BaseModel):
    kind: Kind
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    w: int = Field(gt=0)
    h: int = Field(gt=0)


class DecisionIn(BaseModel):
    status: Literal["confirmed", "rejected"]


@router.get("/evidence/to-review", response_model=list[ToReviewOut])
async def evidence_to_review(
    mod: Staff, svc: Service, limit: int = Query(default=50, ge=1, le=200)
) -> list[ToReviewOut]:
    """Evidence on open claims the other party can't see yet, oldest first.
    Reply evidence waits here until a moderator reviews its blur boxes and publishes."""
    return [
        ToReviewOut(
            evidence=EvidenceOut.of(t.evidence, mod.id),
            claim_id=t.claim_id,
            claim_status=t.claim_status,
            entry_role=t.entry_role,
            entry_type=t.entry_type,
            suggested_boxes=t.suggested_boxes,
        )
        for t in await svc.to_review(mod, limit)
    ]


@router.get("/evidence/{evidence_id}", response_model=ReviewOut)
async def review_evidence(evidence_id: uuid.UUID, mod: Staff, svc: Service) -> ReviewOut:
    r = await svc.review(evidence_id, mod)
    ev = r.evidence
    preview = await svc.view_url(mod, ev.id, "original")  # audited
    await svc.s.commit()
    return ReviewOut(
        evidence=EvidenceOut.of(ev, mod.id),
        processing_status=ev.processing_status,
        width=ev.width,
        height=ev.height,
        metadata=ev.exif,
        redactions=[RedactionOut.of(b) for b in r.redactions],
        similar=[SimilarOut(evidence_id=i, distance=d) for i, d in r.similar],
        published=ev.redacted_key is not None,
        claim_id=r.claim_id,
        entry_role=r.entry_role,
        preview_url=preview,
        published_url=await svc.presign(ev.redacted_key) if ev.redacted_key else None,
    )


@router.post("/evidence/{evidence_id}/redactions", response_model=RedactionOut)
async def draw_box(evidence_id: uuid.UUID, body: BoxIn, mod: Staff, svc: Service) -> RedactionOut:
    box = await svc.add_box(mod, evidence_id, body.kind, body.x, body.y, body.w, body.h)
    await svc.s.commit()
    return RedactionOut.of(box)


@router.post("/redactions/{redaction_id}/decision", response_model=RedactionOut)
async def decide_box(
    redaction_id: uuid.UUID, body: DecisionIn, mod: Staff, svc: Service
) -> RedactionOut:
    box = await svc.decide(mod, redaction_id, body.status)
    await svc.s.commit()
    return RedactionOut.of(box)


@router.post("/evidence/{evidence_id}/publish", response_model=EvidenceOut)
async def publish(evidence_id: uuid.UUID, mod: Staff, svc: Service) -> EvidenceOut:
    """Render the redacted copy (solid boxes, no metadata). The original is untouched.
    PDF / video: published as-is (you looked at it)."""
    ev = await svc.publish(mod, evidence_id)
    await svc.s.commit()
    return EvidenceOut.of(ev, mod.id)


@router.post("/claims/{claim_id}/evidence/publish", response_model=ClaimPublishOut)
async def publish_claim_evidence(claim_id: uuid.UUID, mod: Staff, svc: Service) -> ClaimPublishOut:
    """Publish every reviewed file of a claim at once (e.g. after reviewing a reply)."""
    published, pending = await svc.publish_claim(claim_id, mod)
    await svc.s.commit()
    return ClaimPublishOut(published=published, needs_review=pending)
