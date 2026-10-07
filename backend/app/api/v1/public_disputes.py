"""Public disputes (build map PUB-1..10): the feed, one public thread, its masked proofs, a
store's / a delivery company's disputes, and the author's preview of the public text.

Readable signed out. Everything comes from one projection (services/public_disputes.py):
disputes against stores and delivery companies only, the buyer as the anonymous
"Acheteur", masked texts, and files only as the masked copy a moderator confirmed. People,
phone numbers, buyers, delivery agents and seller->buyer claims are never here.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import AppSettings, CurrentUser, DbSession, OptionalUser
from app.core.crypto import get_crypto
from app.services.public_disputes import PublicDisputes

router = APIRouter(prefix="/api/v1", tags=["public disputes"])


def get_service(session: DbSession) -> PublicDisputes:
    return PublicDisputes(session, get_crypto())


Service = Annotated[PublicDisputes, Depends(get_service)]

PublicState = Literal["unverified", "final_review", "verified"]
CASE = Path(
    min_length=6,
    max_length=24,
    description="the dispute's public code",
    examples=["TL-2026-0143"],
)


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- shapes ----------


class PublicMaskOut(_Out):
    """One hidden part of a public text: where its "•••" is, and what was hidden."""

    start: int
    end: int
    kind: Literal["phone", "email", "address", "name"]


class PublicTextOut(_Out):
    text: str | None = Field(
        description="the public text: every hidden part (number, e-mail, address, name) is "
        '"•••" (see masks); null when withheld'
    )
    masks: list[PublicMaskOut]
    withheld: bool = Field(
        description="the text uses a label word, so it stays private (facts only)"
    )


class DisputeRespondentOut(_Out):
    """The store or the delivery company the dispute is about (public)."""

    kind: Literal["store", "company"]
    name: str
    platform: str | None = Field(description="the store's platform; null for a company")
    handle: str | None
    url: str | None = Field(description="the store's page elsewhere, or the company's website")
    profile_id: uuid.UUID | None = Field(description="the store (its page, its disputes)")
    slug: str | None = Field(description="the store's page on TrustLinkTN (/stores/<slug>)")
    carrier_code: str | None = Field(description="the company's code (its disputes)")
    owner_verified: bool
    verification_kind: Literal["social", "native"] | None = Field(
        description='social: "Vérifiée" (a code on its page elsewhere); native: "Vérifiée sur '
        'TrustLinkTN" (a store born here)'
    )


class DisputeClaimantOut(_Out):
    """Never who: the page shows "Acheteur" (buyer) or a store's delivery report (store)."""

    kind: Literal["buyer", "store"]
    member_since: int | None = Field(description="the year the account was created")


class DisputeSideOut(_Out):
    entries: int
    proofs: int
    last_at: datetime | None


class DisputeMoveOut(_Out):
    kind: str = Field(
        description="published | opening | response | rebuttal | correction | outcome"
    )
    side: Literal["claimant", "respondent"] | None
    at: datetime


class DisputeOutcomeOut(_Out):
    """How it ended, as a fact (never won / lost)."""

    code: str
    category: str = Field(description="resolved | unanswered | contested | dismissed")
    set_by: str = Field(description="both_parties | moderator | system")
    at: datetime | None
    reason: PublicTextOut | None = Field(description="the moderator's written reason, masked")


class DisputeCardOut(_Out):
    """A public dispute in a list (feed, a store's or a company's disputes)."""

    case_number: str
    title: PublicTextOut
    story: PublicTextOut = Field(description="the claim's text (the opening entry), masked")
    respondent: DisputeRespondentOut
    claimant: DisputeClaimantOut
    public_state: PublicState = Field(
        description='unverified ("Non vérifié"), final_review ("Revue finale"), verified '
        '("Vérifié par un modérateur"); only verified counts in the level'
    )
    status: str = Field(
        description="awaiting_response | disputed | unanswered | resolved_by_agreement | "
        "closed_by_moderation"
    )
    answered: bool = Field(description="the store / company replied in the thread")
    outcome: DisputeOutcomeOut | None
    type: str | None = Field(description="claim type code; null = not classified yet")
    amount: Decimal | None
    currency: str
    incident_date: date
    platform: str | None
    filed_at: datetime
    published_at: datetime
    activity_at: datetime = Field(description="the last move: lists are sorted by it")
    response_deadline: datetime | None
    claimant_side: DisputeSideOut
    respondent_side: DisputeSideOut
    last_move: DisputeMoveOut
    proofs: list["PublicFileOut"] = Field(
        description="the claim's first proofs (P1…, at most 4): masked copies only"
    )
    reply: "CardReplyOut | None" = Field(
        description="the store's / company's latest answer: its first words (masked), when, proofs"
    )
    mine: Literal["reporter", "store"] | None = Field(
        description="the signed-in reader is a party (their claim, their store); null otherwise"
    )


class CardReplyOut(_Out):
    text: PublicTextOut
    at: datetime
    proofs: int


class DisputePageOut(_Out):
    """Newest activity first. Pass next_cursor back as ?cursor= for more; null = no more."""

    items: list[DisputeCardOut]
    next_cursor: str | None
    sort: Literal["newest", "for_you"] = Field(
        default="newest",
        description="the order served: for_you needs a signed-in reader, a signed-out one gets "
        "newest",
    )


class PublicFileOut(_Out):
    """A proof (P1, P2...). Only a masked copy a moderator confirmed is ever shown."""

    number: int = Field(description="P<number>, in thread order")
    side: Literal["claimant", "respondent"]
    kind: str = Field(description="evidence kind code")
    media: Literal["image", "pdf", "video", "other"]
    status: Literal["masked", "awaiting_masking", "not_public"] = Field(
        description="masked: the masked copy is at url; awaiting_masking: a moderator has "
        "not confirmed its masked copy yet (no image); not_public: never shown in public "
        "(a PDF or a video)"
    )
    url: str | None


class PublicEntryOut(_Out):
    number: int
    side: Literal["claimant", "respondent"]
    kind: str = Field(description="opening | response | rebuttal | correction")
    at: datetime
    text: PublicTextOut
    proofs: list[int] = Field(description="its proofs, by number (P<n>)")


class PublicTimelineEventOut(_Out):
    at: str
    text: PublicTextOut


class DisputeCheckOut(_Out):
    """An automatic check that passed (the details are for moderators)."""

    code: str = Field(
        description="target_in_evidence | required_evidence | evidence_not_reused | "
        "reporter_in_good_standing | facts_only_wording | dates_consistent | "
        "amount_in_evidence | no_edit_signs | type_confident"
    )
    proofs: list[int] = Field(description="the proofs it is about, by number")


class DisputeProposalOut(_Out):
    outcome: str
    proposed_by: Literal["claimant", "respondent"]
    at: datetime


class DisputeOrderOut(_Out):
    reference: str
    ordered_on: date
    delivered_on: date | None
    payment_method: str


DisputeCardOut.model_rebuild()


class DisputeThreadOut(DisputeCardOut):
    viewer_role: Literal["reporter", "store", "public", "guest"] = Field(
        description="reporter / store: a party reading the public view (offer Originaux / Vue "
        "publique); public: signed in, not a party; guest: signed out"
    )
    claim_id: uuid.UUID | None = Field(
        description="parties only: their original thread is GET /claims/{claim_id}"
    )
    verified_at: datetime | None
    timeline: list[PublicTimelineEventOut]
    entries: list[PublicEntryOut]
    files: list[PublicFileOut]
    checks: list[DisputeCheckOut]
    open_proposal: DisputeProposalOut | None
    order: DisputeOrderOut | None
    turn_holder: Literal["claimant", "respondent"] | None = Field(
        default=None, description="whose turn it is (open threads only)"
    )
    turn_deadline: datetime | None = Field(default=None, description="until when (the clock)")


class WhyReasonOut(_Out):
    """One fact that explains why a dispute is in the feed. Never a rank, never a
    recommendation: the app words it from the code and the values."""

    code: Literal["recent_activity", "followed_store", "same_platform", "unanswered", "resolved"]
    values: dict[str, str] = Field(
        description="recent_activity: date (Tunis day), move (the last move: published | "
        "opening | response | rebuttal | correction | outcome); followed_store: store; "
        "same_platform: platform; unanswered: since (date); resolved: outcome, date"
    )


class WhyOut(_Out):
    reasons: list[WhyReasonOut] = Field(description="recent_activity first, then the true ones")


class DisputeMarkOut(_Out):
    case_number: str
    not_interested: bool = Field(description="true: the feed leaves it out for this reader")


class PublicPreviewIn(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    text: str = Field(min_length=1, max_length=2000)
    timeline: list[Annotated[str, Field(max_length=300)]] = Field(default=[], max_length=30)
    claim_id: uuid.UUID | None = Field(
        default=None, description="an entry in this claim (you are a party); empty: a new claim"
    )


class PublicPreviewTextOut(PublicTextOut):
    label_words: list[str] = Field(description="the label words that keep it private")
    label_spans: list[tuple[int, int]] = Field(
        description="where they are in the text you sent (start, end)"
    )


class PublicPreviewOut(_Out):
    title: PublicPreviewTextOut | None
    text: PublicPreviewTextOut
    timeline: list[PublicPreviewTextOut]
    masked_kinds: list[str] = Field(description="what is hidden: phone, email, address, name")
    public_thread: bool | None = Field(
        description="this claim is a public thread (null: a new claim; the target decides)"
    )


# ---------- routes ----------

LIMIT = Query(default=20, ge=1, le=50)
CURSOR = Query(default=None, max_length=200, description="next_cursor of the previous page")


@router.get("/public/disputes", response_model=DisputePageOut, summary="Public disputes feed")
async def list_public_disputes(
    svc: Service,
    user: OptionalUser,
    tab: Literal["latest", "open", "unanswered", "resolved"] = Query(
        default="latest",
        description="latest: all; open: waiting for an answer or answered; unanswered: no "
        "answer from the store / company yet; resolved: settled by both sides",
    ),
    platform: str | None = Query(default=None, max_length=32, examples=["instagram"]),
    state: PublicState | None = None,
    type: str | None = Query(default=None, max_length=32, description="claim type code"),
    against: Literal["store", "company"] | None = Query(
        default=None, description="store: disputes against stores; company: delivery companies"
    ),
    sort: Literal["newest", "for_you"] = Query(
        default="newest",
        description="newest: newest activity first; for_you: first the disputes about stores you "
        "follow, ordered from or saved (and the disputes you follow), then those about stores of "
        "the categories of the communities you follow, then the rest, newest first inside each "
        "group (a signed-out reader gets newest; the page says which order it served)",
    ),
    cursor: str | None = CURSOR,
    limit: int = LIMIT,
) -> DisputePageOut:
    """Anyone, no sign-in. Public disputes against stores and delivery companies, the
    newest activity first (the app groups them by day). Never a person, a number or a
    buyer. A signed-in reader (send the token) no longer gets the disputes they marked
    "pas intéressé" (`POST /public/disputes/{case}/not-interested`), and may ask
    `sort=for_you` ("Pour vous": her own follows, orders and saves decide the order, never other
    people's, never a rank of a store, nothing paid).

    Errors: `422 invalid_cursor` (damaged cursor, or a cursor of the other `sort`: reload the
    first page)."""
    page = await svc.feed(
        tab=tab,
        platform=platform,
        state=state,
        type_code=type,
        against=against,
        cursor=cursor,
        limit=limit,
        viewer=user,
        sort=sort,
    )
    return DisputePageOut.model_validate(page)


@router.get(
    "/public/disputes/{case_number}",
    response_model=DisputeThreadOut,
    summary="One public dispute",
)
async def get_public_dispute(
    svc: Service, user: OptionalUser, case_number: str = CASE
) -> DisputeThreadOut:
    """Anyone, no sign-in. The public, masked thread: facts, the storyline, every entry, the
    proofs (P1, P2...: masked copies only) and the automatic checks that passed, with the
    reader's role (a party gets `claim_id` to switch to the originals).

    Errors: `404 not_found` (unknown, private, pulled back or dismissed)."""
    return DisputeThreadOut.model_validate(await svc.thread(case_number, user))


@router.post(
    "/public/disputes/{case_number}/not-interested",
    response_model=DisputeMarkOut,
    summary="Not interested in this dispute",
)
async def mark_dispute_not_interested(
    svc: Service, session: DbSession, user: CurrentUser, case_number: str = CASE
) -> DisputeMarkOut:
    """Signed in. The feed leaves this dispute out for you from now on. Only your own feed
    changes: nothing about the dispute, the store or its level. Idempotent.

    Errors: `404 not_found` (unknown, private, pulled back or dismissed)."""
    await svc.set_not_interested(user, case_number, True)
    await session.commit()
    return DisputeMarkOut(case_number=case_number.strip().upper(), not_interested=True)


@router.delete(
    "/public/disputes/{case_number}/not-interested",
    response_model=DisputeMarkOut,
    summary="Undo: not interested",
)
async def unmark_dispute_not_interested(
    svc: Service, session: DbSession, user: CurrentUser, case_number: str = CASE
) -> DisputeMarkOut:
    """Signed in. Undo the mark: the dispute can show in your feed again. Idempotent (the
    mark is kept with a removal date).

    Errors: `404 not_found`."""
    await svc.set_not_interested(user, case_number, False)
    await session.commit()
    return DisputeMarkOut(case_number=case_number.strip().upper(), not_interested=False)


@router.get(
    "/public/disputes/{case_number}/why",
    response_model=WhyOut,
    summary="Why a dispute is in the feed",
)
async def why_in_feed(
    svc: Service,
    user: OptionalUser,
    case_number: str = CASE,
    platform: str | None = Query(
        default=None,
        max_length=32,
        description="the platform the reader filtered the feed by (adds `same_platform`)",
    ),
) -> WhyOut:
    """Anyone, no sign-in (a signed-in reader may also get `followed_store`). Facts that
    explain why this dispute is listed: when it last moved, whether you follow the store,
    your platform filter, no answer yet, settled. Never a ranking, never "recommended".

    Errors: `404 not_found`."""
    reasons = await svc.why(case_number, user, platform)
    return WhyOut(reasons=[WhyReasonOut.model_validate(r) for r in reasons])


@router.get(
    "/public/disputes/{case_number}/evidence/{number}",
    response_class=Response,
    responses={
        200: {"content": {"image/jpeg": {"schema": {"type": "string", "format": "binary"}}}}
    },
    summary="A masked proof",
)
async def get_public_dispute_proof(
    request: Request,
    svc: Service,
    settings: AppSettings,
    case_number: str = CASE,
    number: int = Path(ge=1, le=500, description="P<number>"),
) -> Response:
    """Anyone, no sign-in. The masked copy of a proof (JPEG re-encoded without metadata, the
    boxes a moderator confirmed). Originals are never served here.

    Errors: `404 not_found`, `404 not_public` (no confirmed masked copy yet, or not an image)."""
    data = await svc.masked_file(
        case_number, number, request.app.state.s3, settings.s3_bucket_evidence
    )
    return Response(
        data,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get(
    "/public/stores/{profile_id}/disputes",
    response_model=DisputePageOut,
    summary="A store's public disputes",
)
async def list_store_public_disputes(
    profile_id: uuid.UUID, svc: Service, cursor: str | None = CURSOR, limit: int = LIMIT
) -> DisputePageOut:
    """Anyone, no sign-in. The public disputes against this store (also under its earlier
    names), newest activity first.

    Errors: `404 not_found` (unknown store), `422 invalid_cursor`."""
    return DisputePageOut.model_validate(await svc.of_store(profile_id, cursor, limit))


@router.get(
    "/public/companies/{code}/disputes",
    response_model=DisputePageOut,
    summary="A delivery company's public disputes",
)
async def list_company_public_disputes(
    svc: Service,
    code: str = Path(max_length=32, examples=["colisexpress"]),
    cursor: str | None = CURSOR,
    limit: int = LIMIT,
) -> DisputePageOut:
    """Anyone, no sign-in. The public disputes against this delivery company (never its
    agents), newest activity first.

    Errors: `404 not_found` (unknown company), `422 invalid_cursor`."""
    return DisputePageOut.model_validate(await svc.of_company(code, cursor, limit))


@router.post(
    "/claims/public-preview",
    response_model=PublicPreviewOut,
    summary="Preview the public text",
)
async def preview_public_text(
    body: PublicPreviewIn, user: CurrentUser, svc: Service
) -> PublicPreviewOut:
    """Signed in. What the public will read (dry run, nothing saved): numbers, e-mails,
    addresses and names become "•••"; a text with a label word stays private (its words and
    where they are). For a new claim (your own names are hidden) or an entry in a claim you
    are a party to (`claim_id`: both sides' names hidden, the store's name kept).

    Errors: `404 not_found` (claim_id: unknown or not a party)."""
    p = await svc.preview(
        user, title=body.title, text=body.text, timeline=body.timeline, claim_id=body.claim_id
    )
    parts = [x for x in (p.title, p.text, *p.timeline) if x is not None]
    return PublicPreviewOut(
        title=PublicPreviewTextOut.model_validate(p.title) if p.title else None,
        text=PublicPreviewTextOut.model_validate(p.text),
        timeline=[PublicPreviewTextOut.model_validate(t) for t in p.timeline],
        masked_kinds=list(dict.fromkeys(k for x in parts for k in x.kinds)),
        public_thread=p.public_thread,
    )
