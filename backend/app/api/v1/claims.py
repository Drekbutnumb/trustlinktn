import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentUser, CurrentUserAllowSuspended, DbSession, RedisDep
from app.api.v1.evidence import EvidenceOut
from app.core.crypto import get_crypto
from app.models.claims import Claim, ClaimEntry
from app.models.commerce import Order
from app.models.credibility import Appeal
from app.models.users import User
from app.services import claim_views
from app.services.auth import ForbiddenError
from app.services.claim_drafts import ClaimDraftService
from app.services.claim_views import Seen
from app.services.claims import ClaimDetail, ClaimsService, content_hidden_for, hidden_title
from app.services.market_orders.order_record import attach_order_record
from app.services.moderation import final_review_pending
from app.services.public_disputes import PublicDisputes, public_state
from app.services.redaction import EvidenceViewer
from app.services.settings import get_setting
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
    draft_id: uuid.UUID | None = Field(
        default=None,
        description="the draft this claim was written from (`PUT /me/claim-drafts/{id}`): it is "
        "deleted once the claim is filed; an unknown id changes nothing",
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
    # The public state (describes the evidence): unverified ("Non vérifié": every required
    # automatic check passed), final_review ("Revue finale": the AI fast-track), verified
    # ("Vérifié par un modérateur"); null = private (not published yet, pulled back,
    # dismissed). Only verified counts in a store's level.
    public_state: Literal["unverified", "final_review", "verified"] | None = None
    # A dispute against a store or a delivery company that is a public thread: its public
    # code (GET /public/disputes/{case_number}); null otherwise (people, numbers, buyers,
    # delivery agents stay private).
    case_number: str | None = None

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
            public_state=public_state(c),
            case_number=c.case_number if public_state(c) else None,
        )


class ClaimSeenOut(BaseModel):
    """What the reader last saw (CLM-5). Only on the reader's own lists and threads."""

    moved: bool = Field(
        default=False,
        description="the other side or the platform did something since the reader's last look "
        "(an entry, a settlement proposal, an outcome, an approval); the reader's own moves never "
        "count; a claim about you that you never opened counts as moved",
    )
    seen_at: datetime | None = Field(
        default=None,
        description="the reader's last look at the thread (`POST /claims/{claim_id}/seen`); "
        "null = never",
    )


class MyClaimTargetOut(BaseModel):
    """Who a claim of my lists is about: the row says it (never a person's name)."""

    kind: Literal["store", "company", "person"]
    name: str | None = Field(
        description="the store's or the delivery company's public name; null for a person (a "
        "reported person, number, wallet, buyer or delivery agent is never named in a list)"
    )


class MyClaimOut(ClaimSummaryOut, ClaimSeenOut):
    """A claim in my lists (`GET /me/claims`, `GET /me/claims-against`)."""

    target: MyClaimTargetOut = Field(
        description="who the claim is about, for the row (a store or a delivery company by its "
        "name; a person is only `person`, without a name)"
    )

    @classmethod
    def mine(
        cls,
        c: Claim,
        seen: Seen | None,
        hide_content: bool = False,
        target: tuple[str, str | None] | None = None,
    ) -> "MyClaimOut":
        base = ClaimSummaryOut.of(c, hide_content=hide_content).model_dump()
        kind, name = target or ("person", None)
        return cls(
            **base,
            moved=seen.moved if seen else False,
            seen_at=seen.seen_at if seen else None,
            target=MyClaimTargetOut(kind=kind, name=name),  # type: ignore[arg-type]
        )


class OpenDisputeOut(BaseModel):
    """Your other claim on the same target that is still open (CLM-1: said, never blocked: it may
    be another order or another problem)."""

    claim_id: uuid.UUID
    case_number: str | None = Field(
        description="its public code when it is a public dispute (GET /public/disputes/{case})"
    )
    title: str = Field(description="its title (your own words: it is your claim)")
    status: str = Field(
        description="where it stands (submitted, awaiting_response, disputed...): the notice "
        "words it, with a link to the thread (GET /claims/{claim_id})"
    )

    @classmethod
    def of(cls, c: Claim) -> "OpenDisputeOut":
        return cls(
            claim_id=c.id,
            case_number=c.case_number if public_state(c) else None,
            title=c.title,
            status=c.status,
        )


class EntryOut(BaseModel):
    id: uuid.UUID
    role: str
    entry_type: str
    round: int
    # Computed from the order of the entries (services/turns.py): the turn the entry belongs
    # to ("TOUR n"; 0 = the claim's own turn) and what kind of entry it is: opening (the
    # claim), reply (it passed the turn), ajout (the one more entry of its turn) or review
    # (an answer to a moderator's request for evidence). Null on a staff note.
    turn: int | None = None
    slot: str | None = Field(default=None, description="opening | reply | ajout | review")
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
        slot: tuple[int, str] | None = None,
    ) -> "EntryOut":
        """viewer: who is looking (sets each file's `viewable`, same rule as the view link).
        slot: (turn, slot) of the entry, from the thread's turns."""
        return cls(
            id=e.id,
            role=e.role,
            entry_type=e.entry_type,
            round=e.round,
            turn=slot[0] if slot else None,
            slot=slot[1] if slot else None,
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
    # The viewer is on the other side and the claim is open: show Accept / Decline
    # (`POST /claims/{id}/resolutions/{rid}/accept` / `.../decline`).
    can_answer: bool
    # The viewer's own side proposed it: they may take it back (same `.../decline`).
    can_withdraw: bool = False


class TurnOut(BaseModel):
    """Whose turn it is in the thread, until when, and what the viewer can write now.
    The page shows exactly this: it decides nothing itself (services/turns.py)."""

    state: str = Field(
        description="in_review (not open yet) | open | limit_reached (every turn used: a "
        "moderator decides) | closed"
    )
    holder: str | None = Field(
        description="claimant | respondent: whose turn it is (only while open)"
    )
    number: int | None = Field(description="the turn the holder is on (1 = the first answer)")
    turns_per_side: int = Field(description="setting thread_max_rounds_per_side")
    turns_used: dict[str, int] = Field(description="replies taken so far: claimant, respondent")
    entries_per_turn: int = Field(description="2: the reply and one ajout")
    started_at: datetime | None = Field(description="when the holder's turn started")
    deadline: datetime | None = Field(
        description="until when the holder should write (a late turn is not locked: a "
        "moderator is told)"
    )
    overdue: bool
    can_write: bool = Field(
        description="the viewer holds the turn: they may post `allowed_entry_types[0]` (also "
        "an answer to a moderator's evidence request, or a late response)"
    )
    can_add: bool = Field(
        description="the viewer may post their ajout now (entry type `correction`, once per "
        "turn, usable while it is the other side's turn)"
    )
    next_entry: int | None = Field(
        description="1 = the viewer's next entry is the reply, 2 = the ajout, null = none"
    )
    late_reply: bool = Field(description="writing now reopens a claim closed as Not answered")


class MoreEvidenceOut(BaseModel):
    """A moderator asked the claimant for more evidence (answer with a correction)."""

    note: str | None
    requested_at: datetime


class TimelineEventOut(BaseModel):
    at: str = Field(description="ISO date-time, to the minute", examples=["2026-09-01T10:02"])
    event: str


class ClaimTargetOut(BaseModel):
    """The reported store or delivery company, as the public sees it."""

    kind: Literal["store", "company"]
    name: str
    platform: str | None
    slug: str | None = Field(description="the store's page on TrustLinkTN (/stores/<slug>)")
    owner_verified: bool


class ClaimDetailOut(ClaimSummaryOut, ClaimSeenOut):
    viewer_role: str = Field(description="claimant | respondent | staff")
    timeline: list[TimelineEventOut] | None
    related_claim_id: uuid.UUID | None
    response_deadline: datetime | None  # by when the respondent should answer (first turn)
    outcome_reason: str | None  # the moderator's written reason (moderator outcomes)
    outcome_set_at: datetime | None
    open_resolution: OpenResolutionOut | None
    more_evidence_request: MoreEvidenceOut | None  # claimant and staff only
    # What the viewer can do now (the thread rules, so the app shows the right buttons).
    allowed_entry_types: list[str]
    can_propose_resolution: bool
    turn: TurnOut
    entries: list[EntryOut]
    # A public dispute: texts that stay private because they use a label word (facts only:
    # "arnaqueur"...). The title, and these entries; the rest of the thread is public.
    public_title_withheld: bool = False
    public_withheld_entry_ids: list[uuid.UUID] = []
    # GET /claims/{id} only. The reported store or delivery company (null for a person, a
    # number, a buyer or an agent: those stay private and are not named here).
    target: ClaimTargetOut | None = None
    # A moderator's outcome: until when a party may appeal, and whether the viewer did.
    appeal_until: datetime | None = None
    appealed: bool = False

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
                can_answer=d.can_answer_proposal,
                can_withdraw=d.can_withdraw_proposal,
            )
            if r
            else None,
            more_evidence_request=more,
            allowed_entry_types=d.allowed_entry_types,
            can_propose_resolution=d.can_propose,
            turn=TurnOut.model_validate(d.turn, from_attributes=True),
            entries=[
                EntryOut.of(
                    e, d.evidence.get(e.id, []), viewer_id, evidence_viewer, d.entry_slots.get(e.id)
                )
                for e in d.entries
            ],
            public_title_withheld=d.public_title_withheld,
            public_withheld_entry_ids=d.public_withheld_entry_ids,
        )


class ClaimFiledOut(ClaimDetailOut):
    """The answer to `POST /claims`: the new thread, and what to say about an open dispute."""

    open_dispute: OpenDisputeOut | None = Field(
        default=None,
        description="you already have another open claim on the same target (another order or "
        "another day): said, never blocked (CLM-1); null = none",
    )


@router.post(
    "/claims",
    response_model=ClaimFiledOut,
    status_code=status.HTTP_201_CREATED,
    summary="File a claim",
)
async def file_claim(
    body: ClaimIn, request: Request, settings: AppSettings, user: CurrentUser, svc: Service
) -> ClaimFiledOut:
    """Signed-in, active user (seller_to_buyer: verified stores only). Every claim needs
    evidence. Returns the new thread. Every claim starts private (`public_state` null):
    the automatic checks publish it when every required check passed ("Non vérifié" /
    "Revue finale"), otherwise a moderator does ("Vérifié par un modérateur"). A claim
    against a store or a delivery company then becomes a public thread, masked (preview
    the public text first: `POST /claims/public-preview`).

    A claim about a Marché order you bought (`order_id`) also gets the order's record, made by the
    server (a PDF: the lines, the prices, the fee, the steps with their dates, the tracking
    number), attached to its first entry as evidence of kind `order_record`; the claim still needs
    its own photo.

    Another claim of yours on the same target that is still open does not stop this one (it
    may be another order or another problem): the answer carries it as `open_dispute`. Only a
    real double (the same incident day and the same order) is refused. With `draft_id` the
    draft this claim was written from is deleted.

    Errors: `403 filing_suspended`, `403 store_required`, `409 duplicate_claim` (you already
    have an open claim about this same incident: same day, same order), `422
    missing_evidence`, `422 photo_required` (no photo or screenshot among the files: setting
    claim_min_photos), `evidence_invalid`, `too_much_evidence`, `invalid_type`,
    `invalid_direction`, `invalid_platform`, `invalid_target`, `invalid_identifier`,
    `invalid_carrier`, `invalid_reporter`, `invalid_date`, `invalid_timeline`,
    `invalid_order`, `invalid_related`, `self_claim`; `429 rate_limited`."""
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
    if body.order_id is not None and (order := await svc.s.get(Order, body.order_id)) is not None:
        await attach_order_record(
            svc.s, request.app.state.s3, settings.s3_bucket_evidence, claim, order, user
        )
    await ClaimDraftService(svc.s, get_crypto()).close_after_filing(user.id, body.draft_id)
    open_claim = await svc.open_dispute_besides(claim)
    await svc.s.commit()
    out = ClaimFiledOut.of_detail(await svc.detail(user, claim.id), user.id)
    out.open_dispute = OpenDisputeOut.of(open_claim) if open_claim else None
    return out


class OpenCheckIn(BaseModel):
    target: TargetIn
    incident_date: date | None = Field(
        default=None, description="with it, `duplicate` says whether this would be a real double"
    )
    order_id: uuid.UUID | None = None


class OpenCheckOut(BaseModel):
    open_dispute: OpenDisputeOut | None = Field(
        description="your open claim on this target (the newest), null = none"
    )
    duplicate: bool = Field(
        description="filing with this incident day and order would be refused (409 duplicate_claim)"
    )


@router.post(
    "/claims/open-check",
    response_model=OpenCheckOut,
    summary="Do I already have an open claim on this target?",
)
async def check_open_claim(body: OpenCheckIn, user: CurrentUser, svc: Service) -> OpenCheckOut:
    """Signed in. The claim window's notice, before sending: your own open claim on this target
    (CLM-1: said, never blocked). Only your own claims are looked at; nothing is created, the
    target is never named in the answer.

    Errors: `422 invalid_identifier` (the number or the link can't be read)."""
    open_claim, double = await svc.check_open_on_target(
        user,
        body.target.type,
        body.target.value,
        body.target.provider,
        body.incident_date,
        body.order_id,
    )
    return OpenCheckOut(
        open_dispute=OpenDisputeOut.of(open_claim) if open_claim else None, duplicate=double
    )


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

    `moved` / `seen_at`: what changed since the viewer's last look (this call does not mark it
    seen: `POST /claims/{claim_id}/seen` does).

    Errors: `404 not_found` (unknown or not a party), `403 account_inactive`."""
    d = await svc.detail(user, claim_id)
    _suspended_check(user, d.viewer_role, ("claimant", "respondent"))
    out = ClaimDetailOut.of_detail(d, user.id)
    c = d.claim
    if d.viewer_role in ("claimant", "respondent"):
        seen = (await claim_views.seen_states(svc.s, user, [(c, d.viewer_role)]))[c.id]
        out.moved, out.seen_at = seen.moved, seen.seen_at
    respondent = await PublicDisputes(svc.s, get_crypto()).respondent_of(c)
    if respondent is not None:
        out.target = ClaimTargetOut(
            kind=respondent.kind,
            name=respondent.name,
            platform=respondent.platform,
            slug=respondent.slug,
            owner_verified=respondent.owner_verified,
        )
    if c.status in ("closed_by_moderation", "removed_by_moderation") and c.outcome_set_at:
        days = int(await get_setting(svc.s, "appeal_window_days"))
        out.appeal_until = c.outcome_set_at + timedelta(days=days)
        out.appealed = (
            await svc.s.scalar(
                select(Appeal.id).where(
                    Appeal.target_type == "claim_outcome",
                    Appeal.target_id == c.id,
                    Appeal.appellant_id == user.id,
                    Appeal.created_at >= c.outcome_set_at,
                )
            )
        ) is not None
    return out


@router.get("/me/claims", response_model=list[MyClaimOut], summary="Claims I filed")
async def list_my_claims(user: CurrentUserAllowSuspended, svc: Service) -> list[MyClaimOut]:
    """Signed-in user (a suspended account too). Returns the claims you filed, as
    summaries (open one with `getClaim`), each with `moved` since your last look and
    `seen_at` (CLM-5), and `target`: who it is about (a store or a delivery company by its name,
    a person never named)."""
    claims = await svc.filed_by(user)
    seen = await claim_views.seen_states(svc.s, user, [(c, "claimant") for c in claims])
    targets = await PublicDisputes(svc.s, get_crypto()).targets_of(claims)
    return [MyClaimOut.mine(c, seen.get(c.id), target=targets.get(c.id)) for c in claims]


@router.get("/me/claims-against", response_model=list[MyClaimOut], summary="Claims about me")
async def list_claims_against_me(user: CurrentUserAllowSuspended, svc: Service) -> list[MyClaimOut]:
    """Signed-in user (a suspended account too). Self-check: every claim you answer for
    (your number and its wallets, your stores, the delivery companies you represent).
    Content shows once a moderator made it public (`content_hidden` until then). `moved`
    since your last look: a claim about you you never opened counts as moved. `target` as in
    `GET /me/claims`."""
    claims = await svc.against(user)
    seen = await claim_views.seen_states(svc.s, user, [(c, "respondent") for c in claims])
    targets = await PublicDisputes(svc.s, get_crypto()).targets_of(claims)
    return [
        MyClaimOut.mine(
            c,
            seen.get(c.id),
            hide_content=content_hidden_for(c, "respondent"),
            target=targets.get(c.id),
        )
        for c in claims
    ]


class ClaimCountsOut(BaseModel):
    """The four numbers of "Mes litiges" (my claims = filed by me + about me, no overlap: a
    claim is in exactly one of to_answer, open, finished)."""

    to_answer: int = Field(
        description="À vous: it is your move, a late first answer still possible included (the "
        "menu badge and the disputes of /me/todo count the same claims)"
    )
    open: int = Field(description="En cours: still open and not waiting for you")
    finished: int = Field(
        description="Terminés: closed, whatever the outcome (a late answer still possible is in "
        "to_answer)"
    )
    drafts: int = Field(description="Brouillons: your claim drafts (GET /me/claim-drafts)")
    moved_since_visit: int = Field(
        description="how many of your claims and of the public disputes you follow moved since "
        "your last look at them"
    )
    followed: int = Field(
        description="the public disputes you follow (GET /me/followed-disputes): Suivis"
    )
    filed_today: int = Field(
        description="claims you filed in the current window of the daily limit (24 hours from "
        "the first one): the claim window's 'Limite du jour atteinte' when it reaches "
        "`claims_per_user_per_day`",
    )
    claims_per_user_per_day: int = Field(
        description="the daily limit (setting claims_per_user_per_day)"
    )
    limit_resets_in_seconds: int | None = Field(
        description="seconds before the window ends and the count starts again; null when "
        "nothing was filed in it",
    )


@router.get("/me/claims/counts", response_model=ClaimCountsOut, summary="My dispute numbers")
async def my_claim_counts(user: CurrentUserAllowSuspended, svc: Service) -> ClaimCountsOut:
    """Signed-in user (a suspended account too). The numbers of the "Mes litiges" tiles:
    `to_answer` + `open` + `finished` cover every claim you filed or answer for; `drafts` counts
    your saved drafts; `moved_since_visit` is what "Depuis votre dernière visite" shows.
    `filed_today` / `claims_per_user_per_day`: the daily filing limit (the claim window disables
    sending once it is reached; `POST /claims` answers `429 rate_limited` past it).

    Errors: `401 unauthorized`."""
    c = await claim_views.counts(svc.s, user)
    daily = await svc.daily_filing(user)
    return ClaimCountsOut(
        **vars(c),
        filed_today=daily.filed_today,
        claims_per_user_per_day=daily.per_day,
        limit_resets_in_seconds=daily.resets_in_seconds,
    )


class SeenAllOut(BaseModel):
    marked: int = Field(description="how many threads were marked seen")
    seen_at: datetime


@router.post("/me/claims/seen", response_model=SeenAllOut, summary="Mark everything as seen")
async def mark_all_claims_seen(user: CurrentUserAllowSuspended, svc: Service) -> SeenAllOut:
    """Signed-in user. "Tout marquer comme vu": every claim you filed or answer for, and every
    public dispute you follow, counts as seen now (`moved` goes back to false until something
    new happens). Nothing about the claims themselves changes.

    Errors: `401 unauthorized`."""
    marked, at = await claim_views.mark_all_seen(svc.s, user)
    await svc.s.commit()
    return SeenAllOut(marked=marked, seen_at=at)


class SeenOut(BaseModel):
    claim_id: uuid.UUID
    seen_at: datetime


@router.post("/claims/{claim_id}/seen", response_model=SeenOut, summary="I looked at this claim")
async def mark_claim_seen(
    claim_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Service
) -> SeenOut:
    """A party of the claim (a suspended account too). Marks the thread as seen now: opening a
    row of "Mes litiges" calls it. Only a party has a last look; staff do not.

    Errors: `404 not_found` (unknown or not a party)."""
    at = await claim_views.mark_seen(svc.s, user, claim_id)
    await svc.s.commit()
    return SeenOut(claim_id=claim_id, seen_at=at)


class EntryIn(BaseModel):
    entry_type: Literal["response", "rebuttal", "correction"] = Field(
        description="the thread's `allowed_entry_types` says which one is possible now: "
        "response (the reported side's first answer), rebuttal (a later reply, either side) "
        "or correction (the ajout: the one more entry of your turn, or the answer to a "
        "moderator's request for evidence)"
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
    """The claimant or the respondent. Reply in the thread; the two sides write in turns
    (`turn` in the thread says whose turn it is). A reply passes the turn at once and you
    keep one more entry for that turn (the ajout, `correction`), even while it is the other
    side's turn. Each entry needs its own evidence; entries can't be edited. A suspended
    account keeps its right of reply (respondent side only). Returns the updated thread.

    Errors: `404 not_found`, `403 account_inactive`, `409 claim_not_open`, `409
    newer_claim_open`, `409 not_your_turn` (the other side writes now), `409 ajout_used`
    (you already added to this turn), `400 rounds_exhausted` (every turn used), `422
    invalid_entry_type`, `missing_evidence`, `evidence_invalid`."""
    if user.status != "active":
        _suspended_check(user, (await svc.detail(user, claim_id)).viewer_role, ("respondent",))
    threads = ThreadService(svc.s, redis, get_crypto())
    await threads.add_entry(user, claim_id, body.entry_type, body.text, body.evidence_ids)
    await svc.s.commit()
    return ClaimDetailOut.of_detail(await svc.detail(user, claim_id), user.id)
