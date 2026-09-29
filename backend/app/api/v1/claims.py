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
from app.services.moderation import final_review_pending
from app.services.redaction import EvidenceViewer
from app.services.threads import ThreadService

router = APIRouter(prefix="/api/v1", tags=["claims"])


def get_claims_service(session: DbSession, redis: RedisDep) -> ClaimsService:
    return ClaimsService(session, redis, get_crypto())


Service = Annotated[ClaimsService, Depends(get_claims_service)]


class TargetIn(BaseModel):
    """Who the claim is about."""

    # carrier = a delivery company (value = its code, e.g. "intigo")
    type: Literal["phone", "profile", "payment_handle", "carrier"] = Field(
        description="phone number, store link (profile), wallet (payment_handle) or "
        "delivery company (carrier)"
    )
    value: str = Field(
        min_length=1,
        max_length=512,
        description="the number, the store link, the wallet handle or the carrier code",
        examples=["https://www.facebook.com/some.store", "+216 20 123 456", "intigo"],
    )
    provider: str | None = Field(
        default=None,
        max_length=32,
        description="payment_handle only: the wallet (e.g. d17, flouci)",
        examples=["d17"],
    )


class TimelineEventIn(BaseModel):
    at: datetime = Field(examples=["2026-09-01T10:02:00+01:00"])
    event: str = Field(min_length=1, max_length=300, examples=["Paid 85 TND by D17"])


class ClaimIn(BaseModel):
    title: str = Field(min_length=5, max_length=120, examples=["Paid by D17, parcel never sent"])
    # Optional: pick a known type (guides required evidence) or leave empty for the AI.
    type: str | None = Field(
        default=None,
        max_length=32,
        description="a claim type code (GET /api/v1/reference); empty: classified later",
    )
    # seller_to_buyer = a store reporting a buyer (verified stores only).
    # to_delivery = reporting a delivery company or one of its agents (target phone).
    direction: Literal["buyer_to_seller", "seller_to_buyer", "to_delivery"] = Field(
        default="buyer_to_seller",
        description="seller_to_buyer: a verified store reports a buyer; to_delivery: a "
        "delivery company or one of its agents",
    )
    target: TargetIn
    platform: str | None = Field(
        default=None,
        max_length=32,
        description="platform code (GET /api/v1/reference)",
        examples=["facebook"],
    )
    incident_date: date = Field(description="not in the future")
    amount: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=3, description="TND", examples=["85.000"]
    )
    text: str = Field(
        min_length=20,
        max_length=2000,
        description="what happened (facts, not labels about the person)",
    )
    evidence_ids: list[uuid.UUID] = Field(
        min_length=1, max_length=20, description="completed uploads of the claimant"
    )
    order_id: uuid.UUID | None = Field(
        default=None, description="an order from your order book (refused parcel...)"
    )
    # Delivery reports
    carrier_code: str | None = Field(
        default=None,
        max_length=32,
        description="to_delivery: the delivery company (target phone = one of its agents)",
    )
    as_store: bool = Field(
        default=False, description="to_delivery: report as your verified store (COD, returns)"
    )
    # The storyline: dated events, e.g. {"at": "2026-09-01T10:02", "event": "..."}
    timeline: list[TimelineEventIn] | None = Field(
        default=None, max_length=30, description="the storyline: dated events"
    )
    # Another claim about the same incident (e.g. the "refused parcel" claim you got)
    related_claim_id: uuid.UUID | None = Field(
        default=None, description="another claim about the same incident"
    )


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
    # Published after the automatic evidence checks (AI fast-track); while
    # final_review_pending, a moderator still does the final review. The app words it.
    fast_tracked: bool = False
    final_review_pending: bool = False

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
            fast_tracked=c.fast_tracked_at is not None,
            final_review_pending=final_review_pending(c),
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
    def of(
        cls,
        e: ClaimEntry,
        evidence,
        viewer_id: uuid.UUID | None = None,
        viewer: EvidenceViewer | None = None,
    ) -> "EntryOut":
        """viewer: who is looking (sets each file's `viewable`, same rule as the view link)."""
        return cls(
            id=e.id,
            role=e.role,
            entry_type=e.entry_type,
            round=e.round,
            text=e.text,
            status=e.status,
            created_at=e.created_at,
            evidence=[
                EvidenceOut.of(ev, viewer_id, viewer=viewer, entry_status=e.status)
                for ev in evidence
            ],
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


class TimelineEventOut(BaseModel):
    at: str = Field(description="ISO date-time, to the minute", examples=["2026-09-01T10:02"])
    event: str


class ClaimDetailOut(ClaimSummaryOut):
    viewer_role: str = Field(description="claimant | respondent | staff")
    timeline: list[TimelineEventOut] | None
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
        evidence_viewer = EvidenceViewer(
            viewer_id,
            party=d.viewer_role in ("claimant", "respondent"),
            staff=d.viewer_role == "staff",
            claim_status=c.status,
        )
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
            entries=[
                EntryOut.of(e, d.evidence.get(e.id, []), viewer_id, evidence_viewer)
                for e in d.entries
            ],
        )


@router.post(
    "/claims",
    response_model=ClaimDetailOut,
    status_code=status.HTTP_201_CREATED,
    summary="File a claim",
)
async def file_claim(body: ClaimIn, user: CurrentUser, svc: Service) -> ClaimDetailOut:
    """Signed-in, active user (seller_to_buyer: verified stores only). Every claim needs
    evidence. Returns the new thread; it goes live as "under review" (count + type
    only) until a moderator reviews it.

    Errors: `403 filing_suspended`, `403 store_required`, `409 duplicate_claim` (you
    already have an open claim on this target), `422 missing_evidence`,
    `evidence_invalid`, `too_much_evidence`, `invalid_type`, `invalid_direction`,
    `invalid_platform`, `invalid_target`, `invalid_identifier`, `invalid_carrier`,
    `invalid_reporter`, `invalid_date`, `invalid_timeline`, `invalid_order`,
    `invalid_related`, `self_claim`; `429 rate_limited`."""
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


@router.get("/claims/{claim_id}", response_model=ClaimDetailOut, summary="Read a claim thread")
async def get_claim(
    claim_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Service
) -> ClaimDetailOut:
    """The claimant, the respondent or staff (a suspended account: its own claims and
    claims about it). Returns the thread with entries, evidence, the open settlement
    proposal and what the viewer may do now (`allowed_entry_types`,
    `can_propose_resolution`). Before moderation the respondent sees that a claim exists,
    not its content (`content_hidden`).

    Errors: `404 not_found` (unknown or not a party), `403 account_inactive`."""
    d = await svc.detail(user, claim_id)
    _suspended_check(user, d.viewer_role, ("claimant", "respondent"))
    return ClaimDetailOut.of_detail(d, user.id)


@router.get("/me/claims", response_model=list[ClaimSummaryOut], summary="Claims I filed")
async def list_my_claims(user: CurrentUserAllowSuspended, svc: Service) -> list[ClaimSummaryOut]:
    """Signed-in user (a suspended account too). Returns the claims you filed, as
    summaries (open one with `getClaim`)."""
    return [ClaimSummaryOut.of(c) for c in await svc.filed_by(user)]


@router.get("/me/claims-against", response_model=list[ClaimSummaryOut], summary="Claims about me")
async def list_claims_against_me(
    user: CurrentUserAllowSuspended, svc: Service
) -> list[ClaimSummaryOut]:
    """Signed-in user (a suspended account too). Self-check: every claim you answer for
    (your number and its wallets, your stores, the delivery companies you represent).
    Content shows once a moderator made it public (`content_hidden` until then)."""
    return [
        ClaimSummaryOut.of(c, hide_content=content_hidden_for(c, "respondent"))
        for c in await svc.against(user)
    ]


class EntryIn(BaseModel):
    entry_type: Literal["response", "rebuttal", "correction"] = Field(
        description="respondent: response; claimant: rebuttal or correction (the thread's "
        "`allowed_entry_types` says which one is possible now)"
    )
    text: str = Field(min_length=10, max_length=2000)
    evidence_ids: list[uuid.UUID] = Field(
        min_length=1, max_length=20, description="new completed uploads of the author"
    )


@router.post(
    "/claims/{claim_id}/entries",
    response_model=ClaimDetailOut,
    status_code=status.HTTP_201_CREATED,
    summary="Reply in a claim thread",
)
async def add_claim_entry(
    claim_id: uuid.UUID,
    body: EntryIn,
    user: CurrentUserAllowSuspended,
    svc: Service,
    redis: RedisDep,
) -> ClaimDetailOut:
    """The claimant or the respondent. Reply in the thread. Each entry needs its own
    evidence; entries can't be edited. A suspended account keeps its right of reply
    (respondent side only). Returns the updated thread.

    Errors: `404 not_found`, `403 account_inactive`, `409 claim_not_open`, `409
    newer_claim_open`, `400 rounds_exhausted` (no replies left for your side), `422
    invalid_entry_type`, `missing_evidence`, `evidence_invalid`."""
    if user.status != "active":
        _suspended_check(user, (await svc.detail(user, claim_id)).viewer_role, ("respondent",))
    threads = ThreadService(svc.s, redis, get_crypto())
    await threads.add_entry(user, claim_id, body.entry_type, body.text, body.evidence_ids)
    await svc.s.commit()
    return ClaimDetailOut.of_detail(await svc.detail(user, claim_id), user.id)
