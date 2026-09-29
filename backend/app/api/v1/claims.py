import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, CurrentUserAllowSuspended, DbSession, RedisDep
from app.api.v1.evidence import EvidenceOut
from app.core.crypto import get_crypto
from app.models.claims import Claim, ClaimEntry
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ClaimDetail, ClaimsService, content_hidden_for, hidden_title
from app.services.threads import ThreadService

router = APIRouter(prefix="/api/v1", tags=["claims"])


def get_claims_service(session: DbSession, redis: RedisDep) -> ClaimsService:
    return ClaimsService(session, redis, get_crypto())


Service = Annotated[ClaimsService, Depends(get_claims_service)]


class TargetIn(BaseModel):
    # carrier = a delivery company (value = its code, e.g. "intigo")
    type: Literal["phone", "profile", "payment_handle", "carrier"]
    value: str = Field(min_length=1, max_length=512)
    provider: str | None = Field(default=None, max_length=32)


class TimelineEventIn(BaseModel):
    at: datetime
    event: str = Field(min_length=1, max_length=300)


class ClaimIn(BaseModel):
    title: str = Field(min_length=5, max_length=120)
    # Optional: pick a known type (guides required evidence) or leave empty for the AI.
    type: str | None = Field(default=None, max_length=32)
    # seller_to_buyer = a store reporting a buyer (verified stores only).
    # to_delivery = reporting a delivery company or one of its agents (target phone).
    direction: Literal["buyer_to_seller", "seller_to_buyer", "to_delivery"] = "buyer_to_seller"
    target: TargetIn
    platform: str | None = Field(default=None, max_length=32)
    incident_date: date
    amount: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=3)
    text: str = Field(min_length=20, max_length=2000)
    evidence_ids: list[uuid.UUID] = Field(min_length=1, max_length=20)
    order_id: uuid.UUID | None = None  # from the store's order book (refused parcel...)
    # Delivery reports
    carrier_code: str | None = Field(default=None, max_length=32)
    as_store: bool = False  # report as your verified store (COD, lost returns...)
    # The storyline: dated events, e.g. {"at": "2026-09-01T10:02", "event": "..."}
    timeline: list[TimelineEventIn] | None = Field(default=None, max_length=30)
    # Another claim about the same incident (e.g. the "refused parcel" claim you got)
    related_claim_id: uuid.UUID | None = None


class ClaimSummaryOut(BaseModel):
    id: uuid.UUID
    title: str
    type: str | None  # null = not classified yet
    classified_by: str | None
    carrier_code: str | None
    reporter_role: str | None  # delivery reports: buyer | store
    direction: str
    status: str
    outcome: str | None  # how it ended; null = still open
    visibility: str
    platform: str | None
    incident_date: date
    amount: Decimal | None
    currency: str
    created_at: datetime
    # Respondent before moderation: the claim exists, its content isn't shown yet
    # (title replaced, amount null). The app words it ("a claim about you is in review").
    content_hidden: bool = False

    @classmethod
    def of(cls, c: Claim, hide_content: bool = False) -> "ClaimSummaryOut":
        return cls(
            id=c.id,
            title=hidden_title(c) if hide_content else c.title,
            type=c.claim_type_code,
            classified_by=c.classified_by,
            carrier_code=c.carrier_code,
            reporter_role=c.reporter_role,
            direction=c.direction,
            status=c.status,
            outcome=c.outcome_code,
            visibility=c.visibility,
            platform=c.platform_code,
            incident_date=c.incident_date,
            amount=None if hide_content else c.amount,
            currency=c.currency,
            created_at=c.created_at,
            content_hidden=hide_content,
        )


class EntryOut(BaseModel):
    id: uuid.UUID
    role: str
    entry_type: str
    round: int
    text: str
    status: str
    created_at: datetime
    evidence: list[EvidenceOut]

    @classmethod
    def of(cls, e: ClaimEntry, evidence, viewer_id: uuid.UUID | None = None) -> "EntryOut":
        return cls(
            id=e.id,
            role=e.role,
            entry_type=e.entry_type,
            round=e.round,
            text=e.text,
            status=e.status,
            created_at=e.created_at,
            evidence=[EvidenceOut.of(ev, viewer_id) for ev in evidence],
        )


class OpenResolutionOut(BaseModel):
    """A settlement one side proposed; the other side accepts or declines it."""

    id: uuid.UUID
    outcome: str
    proposed_role: str
    note: str | None
    created_at: datetime
    can_answer: bool  # the viewer is on the other side: show Accept / Decline


class MoreEvidenceOut(BaseModel):
    """A moderator asked the claimant for more evidence (answer with a correction)."""

    note: str | None
    requested_at: datetime


class ClaimDetailOut(ClaimSummaryOut):
    viewer_role: str
    timeline: list[dict] | None
    related_claim_id: uuid.UUID | None
    response_deadline: datetime | None  # by when the respondent should answer
    outcome_reason: str | None  # the moderator's written reason (moderator outcomes)
    outcome_set_at: datetime | None
    open_resolution: OpenResolutionOut | None
    more_evidence_request: MoreEvidenceOut | None  # claimant and staff only
    # What the viewer can do now (the thread rules, so the app shows the right buttons).
    allowed_entry_types: list[str]
    can_propose_resolution: bool
    entries: list[EntryOut]

    @classmethod
    def of_detail(cls, d: ClaimDetail, viewer_id: uuid.UUID | None = None) -> "ClaimDetailOut":
        c, hidden = d.claim, d.content_hidden
        r = d.open_resolution
        more = None
        if d.viewer_role in ("claimant", "staff") and c.more_evidence_requested_at:
            more = MoreEvidenceOut(
                note=c.more_evidence_note, requested_at=c.more_evidence_requested_at
            )
        return cls(
            **ClaimSummaryOut.of(c, hide_content=hidden).model_dump(),
            viewer_role=d.viewer_role,
            timeline=None if hidden else c.timeline,
            related_claim_id=None if hidden else c.related_claim_id,
            response_deadline=c.response_deadline,
            outcome_reason=None if hidden else c.outcome_reason,  # may restate the claim
            outcome_set_at=c.outcome_set_at,
            open_resolution=OpenResolutionOut(
                id=r.id,
                outcome=r.outcome_code,
                proposed_role=r.proposed_role,
                note=r.note,
                created_at=r.created_at,
                can_answer=d.viewer_role in ("claimant", "respondent")
                and r.proposed_role != d.viewer_role,
            )
            if r
            else None,
            more_evidence_request=more,
            allowed_entry_types=d.allowed_entry_types,
            can_propose_resolution=d.can_propose,
            entries=[EntryOut.of(e, d.evidence.get(e.id, []), viewer_id) for e in d.entries],
        )


@router.post("/claims", response_model=ClaimDetailOut, status_code=status.HTTP_201_CREATED)
async def file_claim(body: ClaimIn, user: CurrentUser, svc: Service) -> ClaimDetailOut:
    claim = await svc.file_claim(
        user,
        title=body.title,
        type_code=body.type,
        direction=body.direction,
        target_type=body.target.type,
        target_value=body.target.value,
        target_provider=body.target.provider,
        platform=body.platform,
        incident_date=body.incident_date,
        amount=body.amount,
        text=body.text,
        evidence_ids=body.evidence_ids,
        order_id=body.order_id,
        carrier_code=body.carrier_code,
        as_store=body.as_store,
        timeline=[e.model_dump(mode="json") for e in body.timeline] if body.timeline else None,
        related_claim_id=body.related_claim_id,
    )
    await svc.s.commit()
    return ClaimDetailOut.of_detail(await svc.detail(user, claim.id), user.id)


def _suspended_check(user: User, role: str, allowed: tuple[str, ...]) -> None:
    """A suspended account keeps only its own claims and the right of reply."""
    if user.status != "active" and role not in allowed:
        raise ForbiddenError("account not active", code="account_inactive")


@router.get("/claims/{claim_id}", response_model=ClaimDetailOut)
async def get_claim(
    claim_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Service
) -> ClaimDetailOut:
    d = await svc.detail(user, claim_id)
    _suspended_check(user, d.viewer_role, ("claimant", "respondent"))
    return ClaimDetailOut.of_detail(d, user.id)


@router.get("/me/claims", response_model=list[ClaimSummaryOut])
async def my_claims(user: CurrentUserAllowSuspended, svc: Service) -> list[ClaimSummaryOut]:
    """Claims you filed (a suspended account still sees them, see get_claim)."""
    return [ClaimSummaryOut.of(c) for c in await svc.filed_by(user)]


@router.get("/me/claims-against", response_model=list[ClaimSummaryOut])
async def claims_against_me(user: CurrentUserAllowSuspended, svc: Service) -> list[ClaimSummaryOut]:
    """Self-check: every claim you answer for (your number and its wallets, your stores,
    the delivery companies you represent). Content shows once a moderator made it public."""
    return [
        ClaimSummaryOut.of(c, hide_content=content_hidden_for(c, "respondent"))
        for c in await svc.against(user)
    ]


class EntryIn(BaseModel):
    entry_type: Literal["response", "rebuttal", "correction"]
    text: str = Field(min_length=10, max_length=2000)
    evidence_ids: list[uuid.UUID] = Field(min_length=1, max_length=20)


@router.post(
    "/claims/{claim_id}/entries", response_model=ClaimDetailOut, status_code=status.HTTP_201_CREATED
)
async def add_entry(
    claim_id: uuid.UUID,
    body: EntryIn,
    user: CurrentUserAllowSuspended,
    svc: Service,
    redis: RedisDep,
) -> ClaimDetailOut:
    """Reply in the thread. Each entry needs its own evidence; entries can't be edited.
    A suspended account keeps its right of reply (respondent side only)."""
    if user.status != "active":
        _suspended_check(user, (await svc.detail(user, claim_id)).viewer_role, ("respondent",))
    threads = ThreadService(svc.s, redis, get_crypto())
    await threads.add_entry(user, claim_id, body.entry_type, body.text, body.evidence_ids)
    await svc.s.commit()
    return ClaimDetailOut.of_detail(await svc.detail(user, claim_id), user.id)
