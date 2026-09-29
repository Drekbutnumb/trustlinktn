"""Staff: review evidence, confirm / reject / draw redaction boxes, publish."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, DbSession, require_role
from app.api.v1.evidence import EvidenceOut
from app.models.claims import Evidence, Redaction
from app.models.users import User
from app.services.ocr import reading_facts
from app.services.redaction import EvidenceViewer, RedactionService

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: evidence"])

Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Kind = Literal["face", "phone", "name", "address", "rib", "plate", "other"]


def get_redaction_service(
    request: Request, session: DbSession, settings: AppSettings
) -> RedactionService:
    state = request.app.state
    return RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)


Service = Annotated[RedactionService, Depends(get_redaction_service)]


def _staff_viewer(mod: User) -> EvidenceViewer:
    """These routes serve staff who aren't a party (conflicts are refused / skipped)."""
    return EvidenceViewer(mod.id, staff=True)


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


class ReadingAmountOut(BaseModel):
    value: str  # decimal as text, e.g. "150.000"
    currency: str | None  # TND | EUR | USD; null = not written
    as_written: str


class EvidenceReadingOut(BaseModel):
    """What was read in the image (staff only): the local OCR, plus the external vision
    model when one is configured (its reading first). A reading, not a finding: the
    file itself is the source of truth."""

    text: str | None  # merged text (Arabic script, Derja, Arabizi, French...)
    description: str | None  # the vision model's neutral description, if any
    sources: list[str]  # who read it, e.g. ["ocr/rapid", "gemini/gemini-flash-latest"]
    phones: list[str]  # E.164
    handles: list[str]
    links: list[str]
    dates: list[str]  # ISO dates
    amounts: list[ReadingAmountOut]

    @classmethod
    def of(cls, ev: Evidence) -> "EvidenceReadingOut | None":
        fields = ev.extracted_fields or {}
        reading = fields.get("reading") or {}
        external = reading.get("external") or {}
        if not ev.ocr_text and not external:
            return None
        facts = reading.get("merged") or reading_facts(ev.ocr_text, fields)
        sources = []
        if (fields.get("ocr") or {}).get("engine"):
            sources.append(f"ocr/{fields['ocr']['engine']}")
        if external.get("provider"):
            sources.append(f"{external['provider']}/{external.get('model') or ''}".rstrip("/"))
        return cls(
            text=ev.ocr_text,
            description=external.get("description"),
            sources=sources,
            phones=facts.get("phones", []),
            handles=facts.get("handles", []),
            links=facts.get("links", []),
            dates=facts.get("dates", []),
            amounts=[ReadingAmountOut(**a) for a in facts.get("amounts", [])],
        )


class ReviewOut(BaseModel):
    evidence: EvidenceOut
    processing_status: str
    width: int | None  # boxes are in these pixels (display orientation)
    height: int | None
    metadata: dict | None  # device, edit software, dates, GPS presence (staff only)
    reading: EvidenceReadingOut | None  # text, phones, dates, amounts read (staff only)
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
    """A box to blur, in the image's pixels (`width` x `height` of the review)."""

    kind: Kind = Field(description="what the box hides")
    x: int = Field(ge=0, description="left edge", examples=[120])
    y: int = Field(ge=0, description="top edge", examples=[40])
    w: int = Field(gt=0, description="width", examples=[200])
    h: int = Field(gt=0, description="height", examples=[60])


class RedactionDecisionIn(BaseModel):
    status: Literal["confirmed", "rejected"] = Field(
        description="confirmed: blurred in the published copy; rejected: left visible"
    )


@router.get("/evidence/to-review", response_model=list[ToReviewOut], summary="Evidence to review")
async def list_evidence_to_review(
    mod: Staff, svc: Service, limit: int = Query(default=50, ge=1, le=200)
) -> list[ToReviewOut]:
    """Moderator or admin. Evidence on open claims the other party can't see yet,
    oldest first. Reply evidence waits here until a moderator reviews its blur boxes and
    publishes.

    Errors: `403 forbidden`."""
    return [
        ToReviewOut(
            evidence=EvidenceOut.of(t.evidence, viewer=_staff_viewer(mod)),
            claim_id=t.claim_id,
            claim_status=t.claim_status,
            entry_role=t.entry_role,
            entry_type=t.entry_type,
            suggested_boxes=t.suggested_boxes,
        )
        for t in await svc.to_review(mod, limit)
    ]


@router.get("/evidence/{evidence_id}", response_model=ReviewOut, summary="Open evidence to review")
async def get_evidence_review(evidence_id: uuid.UUID, mod: Staff, svc: Service) -> ReviewOut:
    """Moderator or admin (not a party to the claim). The file's metadata, what was read
    in it (OCR + the AI vision reading: text, phones, handles, links, dates, amounts), blur
    boxes (suggested and decided), near-identical files elsewhere, and links to the
    original (access audited) and to the published copy.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`."""
    r = await svc.review(evidence_id, mod)
    ev = r.evidence
    preview = await svc.view_url(mod, ev.id, "original")  # audited
    await svc.s.commit()
    return ReviewOut(
        evidence=EvidenceOut.of(ev, viewer=_staff_viewer(mod)),
        processing_status=ev.processing_status,
        width=ev.width,
        height=ev.height,
        metadata=ev.exif,
        reading=EvidenceReadingOut.of(ev),
        redactions=[RedactionOut.of(b) for b in r.redactions],
        similar=[SimilarOut(evidence_id=i, distance=d) for i, d in r.similar],
        published=ev.redacted_key is not None,
        claim_id=r.claim_id,
        entry_role=r.entry_role,
        preview_url=preview,
        published_url=await svc.presign(ev.redacted_key) if ev.redacted_key else None,
    )


@router.post(
    "/evidence/{evidence_id}/redactions", response_model=RedactionOut, summary="Draw a blur box"
)
async def add_redaction_box(
    evidence_id: uuid.UUID, body: BoxIn, mod: Staff, svc: Service
) -> RedactionOut:
    """Moderator or admin (not a party). Adds a confirmed box. Returns it.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_processed` (image size not known yet), `400 not_publishable`, `422 invalid_box`
    (outside the image)."""
    box = await svc.add_box(mod, evidence_id, body.kind, body.x, body.y, body.w, body.h)
    await svc.s.commit()
    return RedactionOut.of(box)


@router.post(
    "/redactions/{redaction_id}/decision",
    response_model=RedactionOut,
    summary="Confirm or reject a blur box",
)
async def decide_redaction_box(
    redaction_id: uuid.UUID, body: RedactionDecisionIn, mod: Staff, svc: Service
) -> RedactionOut:
    """Moderator or admin (not a party). Decides a suggested (or drawn) box. Returns it.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_publishable`."""
    box = await svc.decide(mod, redaction_id, body.status)
    await svc.s.commit()
    return RedactionOut.of(box)


@router.post(
    "/evidence/{evidence_id}/publish", response_model=EvidenceOut, summary="Publish evidence"
)
async def publish_evidence(evidence_id: uuid.UUID, mod: Staff, svc: Service) -> EvidenceOut:
    """Moderator or admin (not a party). Renders the redacted copy (solid boxes, no
    metadata); the other party can then see it. The original is untouched.
    PDF / video: published as-is (you looked at it). Returns the evidence.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_processed` (still processing), `400 unreviewed_redactions` (decide every
    suggested box first), `400 not_publishable`."""
    ev = await svc.publish(mod, evidence_id)
    await svc.s.commit()
    return EvidenceOut.of(ev, viewer=_staff_viewer(mod))


@router.post(
    "/claims/{claim_id}/evidence/publish",
    response_model=ClaimPublishOut,
    summary="Publish a claim's reviewed evidence",
)
async def publish_claim_evidence(claim_id: uuid.UUID, mod: Staff, svc: Service) -> ClaimPublishOut:
    """Moderator or admin (not a party). Publishes every reviewed file of a claim at
    once (e.g. after reviewing a reply). Returns what was published and what still needs
    a review (undecided boxes, still processing, or failed).

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_publishable`."""
    published, pending = await svc.publish_claim(claim_id, mod)
    await svc.s.commit()
    return ClaimPublishOut(published=published, needs_review=pending)
