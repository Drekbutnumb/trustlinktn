import asyncio
import base64
import binascii
import contextlib
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import DateTime, and_, exists, func, or_, select, text, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.tz import TUNIS, tunis_today
from app.models.claims import Claim, ClaimEntry, ClaimOutcome, ClaimResolution, Evidence
from app.models.commerce import Carrier, Order
from app.models.community import StoreFollow
from app.models.home import DisputeFeedMark
from app.models.identity import Identifier, IdentifierEdge, Profile
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.system import OutboxJob
from app.models.users import User
from app.services import text_masking as tm
from app.services import turns
from app.services.ai.cites import STAFF_ONLY_CHECKS
from app.services.disputes_for_you import GROUPS
from app.services.disputes_for_you import group_sql as for_you_group_sql
from app.services.parties import party_role, party_roles, respondent_user_ids_many
from app.services.settings import get_setting

STATES = ("unverified", "final_review", "verified")
TABS = ("latest", "open", "unanswered", "resolved")
AGAINST = ("store", "company")
OPEN = ("awaiting_response", "disputed")
CARD_PROOFS = 4
CARD_REPLY_CHARS = 240
PARTY_ROLES = ("claimant", "respondent")
MINE = {"claimant": "reporter", "respondent": "store"}
SIDE_OF_ROLE = {"claimant": "claimant", "respondent": "respondent"}


def public_state(claim: Claim) -> str | None:
    if claim.visibility != "public" or claim.status == "removed_by_moderation":
        return None
    if claim.reviewed_by is None:
        if claim.fast_tracked_at is not None:
            return "final_review"
        if claim.unverified_published_at is not None:
            return "unverified"
    return "verified"


def auto_published(claim: Claim) -> bool:
    return claim.fast_tracked_at is not None or claim.unverified_published_at is not None


def unverified_sql():
    return and_(
        Claim.unverified_published_at.is_not(None),
        Claim.fast_tracked_at.is_(None),
        Claim.reviewed_by.is_(None),
    )


def final_review_sql():
    return and_(Claim.fast_tracked_at.is_not(None), Claim.reviewed_by.is_(None))


def verified_sql():
    return or_(
        Claim.reviewed_by.is_not(None),
        and_(Claim.fast_tracked_at.is_(None), Claim.unverified_published_at.is_(None)),
    )


_STATE_SQL = {
    "unverified": unverified_sql,
    "final_review": final_review_sql,
    "verified": verified_sql,
}


def _target_type_sql():
    return (
        select(Identifier.type_code)
        .where(Identifier.id == Claim.target_identifier_id)
        .correlate(Claim)
        .scalar_subquery()
    )


def public_kind_sql():
    target_type = _target_type_sql()
    return or_(
        and_(Claim.direction == "buyer_to_seller", target_type == "profile"),
        and_(
            Claim.direction == "to_delivery",
            Claim.carrier_code.is_not(None),
            target_type == "carrier",
        ),
    )


def listed_sql():
    return and_(
        Claim.case_number.is_not(None),
        Claim.visibility == "public",
        Claim.status != "removed_by_moderation",
        public_kind_sql(),
    )


async def is_public_kind(session: AsyncSession, claim: Claim) -> bool:
    if claim.direction == "buyer_to_seller":
        wanted = "profile"
    elif claim.direction == "to_delivery" and claim.carrier_code:
        wanted = "carrier"
    else:
        return False
    target_type = await session.scalar(
        select(Identifier.type_code).where(Identifier.id == claim.target_identifier_id)
    )
    return target_type == wanted


async def assign_case_number(session: AsyncSession, claim: Claim) -> str | None:
    if claim.case_number is not None or not await is_public_kind(session, claim):
        return claim.case_number
    n = await session.scalar(select(func.nextval("claim_case_number_seq")))
    prefix = str(await get_setting(session, "public_case_prefix")).strip().upper() or "TL"
    claim.case_number = f"{prefix}-{tunis_today().year}-{int(n):04d}"
    return claim.case_number


async def _party_texts(session: AsyncSession, claim: Claim) -> list[str]:
    texts = [claim.title, *(str(e.get("event", "")) for e in claim.timeline or [])]
    texts += list(
        await session.scalars(
            select(ClaimEntry.text)
            .where(
                ClaimEntry.claim_id == claim.id,
                ClaimEntry.status == "visible",
                ClaimEntry.role.in_(PARTY_ROLES),
            )
            .order_by(ClaimEntry.created_at)
        )
    )
    return texts


async def label_names(session: AsyncSession, claim: Claim, texts: list[str] | None = None) -> None:
    texts = texts if texts is not None else await _party_texts(session, claim)
    names = await tm.ai_person_names(session, texts, target_type="claim", target_id=claim.id)
    if names:
        claim.public_names = sorted(set(claim.public_names or []) | set(names))


async def on_published(session: AsyncSession, claim: Claim) -> None:
    if await assign_case_number(session, claim):
        session.add(OutboxJob(job_type="claim.names", payload={"claim_id": str(claim.id)}))


async def on_entry_added(session: AsyncSession, claim: Claim, entry: ClaimEntry) -> None:
    if claim.case_number is not None and claim.visibility == "public":
        payload = {"claim_id": str(claim.id), "entry_id": str(entry.id)}
        session.add(OutboxJob(job_type="claim.names", payload=payload))


async def label_names_later(
    session: AsyncSession, claim_id: uuid.UUID, entry_id: uuid.UUID | None = None
) -> bool:
    claim = await session.get(Claim, claim_id, with_for_update=True)
    if claim is None or claim.case_number is None:
        return False
    texts = None
    if entry_id is not None:
        entry = await session.get(ClaimEntry, entry_id)
        if entry is None:
            return False
        texts = [entry.text]
    await label_names(session, claim, texts)
    return True


async def withheld_parts(
    session: AsyncSession, claim: Claim, entries: list[ClaimEntry]
) -> tuple[bool, list[uuid.UUID]]:
    if not await is_public_kind(session, claim):
        return False, []
    rules = await tm.load_rules(session)
    return tm.uses_label_words(claim.title, rules), [
        e.id
        for e in entries
        if e.role in PARTY_ROLES and e.status == "visible" and tm.uses_label_words(e.text, rules)
    ]


@dataclass
class PublicText:
    text: str | None
    masks: list[tm.Span]
    withheld: bool


def _public(masked: tm.Masked) -> PublicText:
    return PublicText(masked.text, masked.masks, masked.withheld)


def _first_words(text: PublicText, limit: int) -> PublicText:
    if text.text is None or len(text.text) <= limit:
        return text
    cut = text.text.rfind(" ", 0, limit)
    cut = cut if cut > limit // 2 else limit
    for span in text.masks:
        if span.start < cut < span.end:
            cut = span.start
    masks = [m for m in text.masks if m.end <= cut]
    return PublicText(text.text[:cut].rstrip() + "…", masks, text.withheld)


def _picture(pictures: dict, media_id: uuid.UUID | None) -> str | None:
    pic = pictures.get(media_id) if media_id else None
    return (pic.thumb_url or pic.url) if pic else None


@dataclass
class Respondent:
    kind: str
    name: str
    platform: str | None
    handle: str | None
    url: str | None
    profile_id: uuid.UUID | None
    slug: str | None
    carrier_code: str | None
    owner_verified: bool
    verification_kind: str | None
    logo_url: str | None = None
    cover_url: str | None = None
    tint_code: str | None = None


@dataclass
class Claimant:
    kind: str
    member_since: int | None


@dataclass
class SideCount:
    entries: int
    proofs: int
    last_at: datetime | None


@dataclass
class Move:
    kind: str
    side: str | None
    at: datetime


@dataclass
class Outcome:
    code: str
    category: str
    set_by: str
    at: datetime | None
    reason: PublicText | None


@dataclass
class DisputeCard:
    case_number: str
    title: PublicText
    story: PublicText
    respondent: Respondent
    claimant: Claimant
    public_state: str
    status: str
    answered: bool
    outcome: Outcome | None
    type: str | None
    amount: Decimal | None
    currency: str
    incident_date: date
    platform: str | None
    filed_at: datetime
    published_at: datetime
    activity_at: datetime
    response_deadline: datetime | None
    claimant_side: SideCount
    respondent_side: SideCount
    last_move: Move
    proofs: "list[PublicFile]"
    reply: "CardReply | None"
    mine: str | None


@dataclass
class CardReply:
    text: PublicText
    at: datetime
    proofs: int


@dataclass
class PublicFile:
    number: int
    side: str
    kind: str
    media: str
    status: str
    url: str | None


@dataclass
class PublicEntry:
    number: int
    side: str
    kind: str
    at: datetime
    text: PublicText
    proofs: list[int]


@dataclass
class TimelineEvent:
    at: str
    text: PublicText


@dataclass
class PassedCheck:
    code: str
    proofs: list[int]


@dataclass
class Proposal:
    outcome: str
    proposed_by: str
    at: datetime


@dataclass
class OrderFacts:
    reference: str
    ordered_on: date
    delivered_on: date | None
    payment_method: str


@dataclass
class DisputeThread(DisputeCard):
    viewer_role: str
    claim_id: uuid.UUID | None
    verified_at: datetime | None
    timeline: list[TimelineEvent]
    entries: list[PublicEntry]
    files: list[PublicFile]
    checks: list[PassedCheck]
    open_proposal: Proposal | None
    order: OrderFacts | None
    turn_holder: str | None = None
    turn_deadline: datetime | None = None


@dataclass
class DisputePage:
    items: list[DisputeCard]
    next_cursor: str | None


@dataclass
class WhyReason:
    code: str
    values: dict[str, str]


@dataclass
class StoreCounts:
    public_disputes: int = 0
    resolved: int = 0
    unanswered: int = 0


@dataclass
class Preview:
    title: tm.Masked | None
    text: tm.Masked
    timeline: list[tm.Masked]
    public_thread: bool | None


def file_public(ev: Evidence) -> bool:
    return (
        ev.status == "uploaded"
        and ev.mime.startswith("image/")
        and ev.redacted_key is not None
        and ev.redaction_published_at is not None
        and ev.redacted_key.startswith("redacted/")
        and ev.redacted_key != ev.storage_key
    )


def _media(mime: str) -> str:
    if mime.startswith("image/"):
        return "image"
    if mime.startswith("video/"):
        return "video"
    return "pdf" if mime == "application/pdf" else "other"


def file_url(case_number: str, number: int) -> str:
    return f"/api/v1/public/disputes/{case_number}/evidence/{number}"


def _published_sql():
    return func.coalesce(
        Claim.unverified_published_at, Claim.fast_tracked_at, Claim.reviewed_at, Claim.created_at
    )


def activity_sql():
    last_entry = (
        select(func.max(ClaimEntry.created_at))
        .where(
            ClaimEntry.claim_id == Claim.id,
            ClaimEntry.status == "visible",
            ClaimEntry.role.in_(PARTY_ROLES),
        )
        .correlate(Claim)
        .scalar_subquery()
    )
    return func.greatest(
        _published_sql(), last_entry, Claim.outcome_set_at, type_=DateTime(timezone=True)
    )


def respondent_settlement(claim_id):
    return and_(
        ClaimResolution.claim_id == claim_id,
        or_(
            ClaimResolution.proposed_role == "respondent", ClaimResolution.accepted_at.is_not(None)
        ),
    )


def answered_sql():
    return or_(
        exists(
            select(ClaimEntry.id).where(
                ClaimEntry.claim_id == Claim.id,
                ClaimEntry.role == "respondent",
                ClaimEntry.status == "visible",
            )
        ),
        exists(select(ClaimResolution.id).where(respondent_settlement(Claim.id))),
    )


def marked_sql(user_id: uuid.UUID):
    return exists(
        select(DisputeFeedMark.id).where(
            DisputeFeedMark.user_id == user_id,
            DisputeFeedMark.claim_id == Claim.id,
            DisputeFeedMark.kind == "not_interested",
            DisputeFeedMark.removed_at.is_(None),
        )
    )


def published_at(claim: Claim) -> datetime:
    return (
        claim.unverified_published_at or claim.fast_tracked_at or claim.reviewed_at
    ) or claim.created_at


def encode_cursor(at: datetime, case_number: str) -> str:
    raw = f"{at.isoformat()}|{case_number}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> tuple[datetime, str] | None:
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        when, _, case = raw.partition("|")
        at = datetime.fromisoformat(when)
        if at.tzinfo is None or not case:
            raise ValueError("bad cursor")
        return at, case
    except (ValueError, UnicodeDecodeError, binascii.Error) as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc


GROUP_PREFIX = "g"


def encode_group_cursor(group: int, at: datetime, case_number: str) -> str:
    return f"{GROUP_PREFIX}{group}:{encode_cursor(at, case_number)}"


def decode_group_cursor(cursor: str | None) -> tuple[int, datetime, str] | None:
    if not cursor:
        return None
    head, _, rest = cursor.partition(":")
    if not (head.startswith(GROUP_PREFIX) and head[1:].isdigit() and rest):
        raise ValidationFailedError("invalid cursor", code="invalid_cursor")
    group = int(head[1:])
    at, case = decode_cursor(rest) or (None, None)
    if not 0 <= group < GROUPS or at is None or case is None:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor")
    return group, at, case


@dataclass
class _Context:
    rules: tm.MaskRules
    entries: dict[uuid.UUID, list[ClaimEntry]] = field(default_factory=dict)
    files: dict[uuid.UUID, list[Evidence]] = field(default_factory=dict)
    respondents: dict[uuid.UUID, Respondent] = field(default_factory=dict)
    claimants: dict[uuid.UUID, User] = field(default_factory=dict)
    people: dict[uuid.UUID, list[str]] = field(default_factory=dict)
    outcomes: dict[str, ClaimOutcome] = field(default_factory=dict)
    answering: dict[uuid.UUID, list[uuid.UUID]] = field(default_factory=dict)
    settled_by_respondent: set[uuid.UUID] = field(default_factory=set)

    def rules_for(self, claim: Claim) -> tm.MaskRules:
        r = self.respondents[claim.id]
        keep = [r.name, r.handle, r.slug, r.carrier_code]
        return self.rules.with_people(
            [*self.people.get(claim.id, []), *(claim.public_names or [])], keep
        )


class PublicDisputes:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def feed(
        self,
        *,
        tab: str = "latest",
        platform: str | None = None,
        state: str | None = None,
        type_code: str | None = None,
        against: str | None = None,
        cursor: str | None = None,
        limit: int = 20,
        viewer: User | None = None,
        sort: str = "newest",
    ) -> DisputePage:
        where = []
        if viewer is not None:
            where.append(~marked_sql(viewer.id))
        if tab == "open":
            where.append(Claim.status.in_(OPEN))
        elif tab == "unanswered":
            where += [Claim.status.in_(("awaiting_response", "unanswered")), ~answered_sql()]
        elif tab == "resolved":
            where.append(Claim.status == "resolved_by_agreement")
        if platform:
            where.append(Claim.platform_code == platform)
        if state:
            where.append(_STATE_SQL[state]())
        if type_code:
            where.append(Claim.claim_type_code == type_code)
        if against == "store":
            where.append(Claim.direction == "buyer_to_seller")
        elif against == "company":
            where.append(Claim.direction == "to_delivery")
        if sort == "for_you" and viewer is not None:
            group = await for_you_group_sql(self.s, viewer)
            return await self._page(where, cursor, limit, viewer, group=group)
        return await self._page(where, cursor, limit, viewer)

    async def of_store(self, profile_id: uuid.UUID, cursor: str | None, limit: int) -> DisputePage:
        profile = await self.s.get(Profile, profile_id)
        if profile is None:
            raise NotFoundError("store not found")
        idents = await self._same_account_identifiers(profile.identifier_id)
        where = [Claim.direction == "buyer_to_seller", Claim.target_identifier_id.in_(idents)]
        return await self._page(where, cursor, limit)

    async def of_company(self, code: str, cursor: str | None, limit: int) -> DisputePage:
        carrier = await self.s.get(Carrier, code.strip().lower())
        if carrier is None or not carrier.active:
            raise NotFoundError("unknown delivery company")
        where = [Claim.direction == "to_delivery", Claim.carrier_code == carrier.code]
        return await self._page(where, cursor, limit)

    async def cards_of(
        self, claim_ids: list[uuid.UUID], viewer: User | None = None
    ) -> dict[uuid.UUID, DisputeCard]:
        if not claim_ids:
            return {}
        claims = list(
            await self.s.scalars(select(Claim).where(Claim.id.in_(claim_ids), listed_sql()))
        )
        ctx = await self._context(claims)
        roles = await party_roles(self.s, viewer, claims, ctx.answering) if viewer else {}
        return {c.id: self._card(c, ctx, None, MINE.get(roles.get(c.id) or "")) for c in claims}

    async def store_identifiers(self, profile: Profile) -> list[uuid.UUID]:
        return await self._same_account_identifiers(profile.identifier_id)

    async def store_counts(self, identifier_ids: list[uuid.UUID]) -> StoreCounts:
        row = (
            await self.s.execute(
                select(
                    func.count(),
                    func.count().filter(Claim.status == "resolved_by_agreement"),
                    func.count().filter(
                        Claim.status.in_(("awaiting_response", "unanswered")), ~answered_sql()
                    ),
                ).where(
                    listed_sql(),
                    Claim.direction == "buyer_to_seller",
                    Claim.target_identifier_id.in_(identifier_ids),
                )
            )
        ).one()
        return StoreCounts(*row)

    async def _same_account_identifiers(self, identifier_id: uuid.UUID) -> list[uuid.UUID]:
        seen, frontier = {identifier_id}, [identifier_id]
        for _ in range(10):
            if not frontier:
                break
            rows = await self.s.execute(
                select(IdentifierEdge.identifier_a_id, IdentifierEdge.identifier_b_id).where(
                    IdentifierEdge.reason_code == "same_account",
                    IdentifierEdge.status == "active",
                    or_(
                        IdentifierEdge.identifier_a_id.in_(frontier),
                        IdentifierEdge.identifier_b_id.in_(frontier),
                    ),
                )
            )
            frontier = [x for pair in rows for x in pair if x not in seen]
            seen.update(frontier)
        return list(seen)

    async def _page(
        self,
        where: list,
        cursor: str | None,
        limit: int,
        viewer: User | None = None,
        group=None,
    ) -> DisputePage:
        activity = activity_sql()
        columns = [Claim, activity.label("activity")]
        order = [activity.desc(), Claim.case_number.desc()]
        stmt_where = [listed_sql(), *where]
        if group is not None:
            columns.append(group.label("grp"))
            order.insert(0, group.asc())
            after_group = decode_group_cursor(cursor)
            if after_group is not None:
                g, at, case = after_group
                stmt_where.append(
                    or_(
                        group > g,
                        and_(group == g, tuple_(activity, Claim.case_number) < tuple_(at, case)),
                    )
                )
        else:
            after = decode_cursor(cursor)
            if after is not None:
                stmt_where.append(tuple_(activity, Claim.case_number) < tuple_(*after))
        stmt = select(*columns).where(*stmt_where)
        rows = (await self.s.execute(stmt.order_by(*order).limit(limit + 1))).all()
        page = rows[:limit]
        claims = [row[0] for row in page]
        ctx = await self._context(claims)
        roles = await party_roles(self.s, viewer, claims, ctx.answering) if viewer else {}
        items = [
            self._card(row[0], ctx, row[1], MINE.get(roles.get(row[0].id) or "")) for row in page
        ]
        next_cursor = None
        if len(rows) > limit and page:
            last = page[-1]
            next_cursor = (
                encode_group_cursor(last[2], last[1], last[0].case_number)
                if group is not None
                else encode_cursor(last[1], last[0].case_number)
            )
        return DisputePage(items, next_cursor)

    async def _listed(self, case_number: str) -> Claim:
        claim = await self.s.scalar(
            select(Claim).where(Claim.case_number == case_number.strip().upper(), listed_sql())
        )
        if claim is None:
            raise NotFoundError("dispute not found")
        return claim

    async def thread(self, case_number: str, viewer: User | None) -> DisputeThread:
        claim = await self._listed(case_number)
        ctx = await self._context([claim])
        card = self._card(claim, ctx, None)
        role = await party_role(self.s, viewer, claim) if viewer is not None else None
        viewer_role = (
            {"claimant": "reporter", "respondent": "store"}[role]
            if role
            else "public"
            if viewer is not None
            else "guest"
        )
        rules = ctx.rules_for(claim)
        files, numbers = self._numbered_files(claim, ctx)
        entries = []
        for i, e in enumerate(ctx.entries.get(claim.id, []), start=1):
            entries.append(
                PublicEntry(
                    number=i,
                    side=SIDE_OF_ROLE[e.role],
                    kind=e.entry_type,
                    at=e.created_at,
                    text=_public(tm.mask(e.text, rules)),
                    proofs=[numbers[ev.id] for ev in ctx.files.get(e.id, [])],
                )
            )
        timeline = [
            TimelineEvent(str(ev.get("at", "")), _public(tm.mask(str(ev.get("event", "")), rules)))
            for ev in claim.timeline or []
        ]
        open_resolution = await self.s.scalar(
            select(ClaimResolution).where(
                ClaimResolution.claim_id == claim.id,
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
        )
        return DisputeThread(
            **vars(card),
            viewer_role=viewer_role,
            claim_id=claim.id if role else None,
            verified_at=claim.reviewed_at if card.public_state == "verified" else None,
            timeline=timeline,
            entries=entries,
            files=files,
            checks=self._checks(claim, numbers),
            open_proposal=Proposal(
                open_resolution.outcome_code,
                open_resolution.proposed_role,
                open_resolution.created_at,
            )
            if open_resolution
            else None,
            order=await self._order(claim),
            **(await self._turn(claim)),
        )

    async def _turn(self, claim: Claim) -> dict:
        if claim.status not in ("awaiting_response", "disputed"):
            return {}
        entries = (await turns.entries_of(self.s, [claim.id])).get(claim.id, [])
        rounds = int(await get_setting(self.s, "thread_max_rounds_per_side"))
        t = turns.compute_turns(claim, entries, rounds)
        if t.limit_reached:
            return {}
        days = int(await get_setting(self.s, "thread_turn_window_days"))
        return {"turn_holder": t.holder, "turn_deadline": turns.turn_deadline(claim, t, days)}

    def _numbered_files(
        self, claim: Claim, ctx: _Context
    ) -> tuple[list[PublicFile], dict[uuid.UUID, int]]:
        out: list[PublicFile] = []
        numbers: dict[uuid.UUID, int] = {}
        for e in ctx.entries.get(claim.id, []):
            for ev in ctx.files.get(e.id, []):
                n = len(out) + 1
                numbers[ev.id] = n
                shown = file_public(ev)
                status = (
                    "masked"
                    if shown
                    else "awaiting_masking"
                    if ev.mime.startswith("image/")
                    else "not_public"
                )
                out.append(
                    PublicFile(
                        number=n,
                        side=SIDE_OF_ROLE[e.role],
                        kind=ev.kind_code,
                        media=_media(ev.mime),
                        status=status,
                        url=file_url(claim.case_number, n) if shown else None,
                    )
                )
        return out, numbers

    @staticmethod
    def _checks(claim: Claim, numbers: dict[uuid.UUID, int]) -> list[PassedCheck]:
        out = []
        for check in (claim.ai_checks or {}).get("checks") or []:
            if not isinstance(check, dict) or check.get("passed") is not True:
                continue
            if check.get("code") in STAFF_ONLY_CHECKS:
                continue
            proofs = []
            for raw in check.get("evidence_ids") or []:
                try:
                    n = numbers.get(uuid.UUID(str(raw)))
                except ValueError:
                    n = None
                if n is not None:
                    proofs.append(n)
            out.append(PassedCheck(str(check.get("code")), sorted(set(proofs))))
        return out

    async def _order(self, claim: Claim) -> OrderFacts | None:
        if claim.order_id is None:
            return None
        order = await self.s.get(Order, claim.order_id)
        if order is None:
            return None
        delivered = order.delivered_at or order.buyer_received_at
        return OrderFacts(
            reference=order.reference,
            ordered_on=order.created_at.date(),
            delivered_on=delivered.date() if delivered else None,
            payment_method=order.payment_method,
        )

    async def masked_file(self, case_number: str, number: int, s3, bucket: str) -> bytes:
        claim = await self._listed(case_number)
        ctx = await self._context([claim])
        files = [ev for e in ctx.entries.get(claim.id, []) for ev in ctx.files.get(e.id, [])]
        if not 1 <= number <= len(files):
            raise NotFoundError("proof not found")
        ev = files[number - 1]
        if not file_public(ev):
            raise NotFoundError("this proof has no public copy", code="not_public")
        key = ev.redacted_key
        return await asyncio.to_thread(lambda: s3.get_object(Bucket=bucket, Key=key)["Body"].read())

    async def set_not_interested(self, user: User, case_number: str, on: bool) -> None:
        claim = await self._listed(case_number)
        if on:
            await self.s.execute(
                insert(DisputeFeedMark)
                .values(user_id=user.id, claim_id=claim.id, kind="not_interested")
                .on_conflict_do_nothing(
                    index_elements=["user_id", "claim_id", "kind"],
                    index_where=text("removed_at IS NULL"),
                )
            )
        else:
            live = await self.s.scalars(
                select(DisputeFeedMark).where(
                    DisputeFeedMark.user_id == user.id,
                    DisputeFeedMark.claim_id == claim.id,
                    DisputeFeedMark.kind == "not_interested",
                    DisputeFeedMark.removed_at.is_(None),
                )
            )
            for mark in live:
                mark.removed_at = datetime.now(UTC)
        await self.s.flush()

    async def why(
        self, case_number: str, viewer: User | None, platform: str | None = None
    ) -> list[WhyReason]:
        claim = await self._listed(case_number)
        ctx = await self._context([claim])
        card = self._card(claim, ctx, None)
        reasons = [
            WhyReason(
                "recent_activity",
                {
                    "date": card.activity_at.astimezone(TUNIS).date().isoformat(),
                    "move": card.last_move.kind,
                },
            )
        ]
        store = card.respondent
        if viewer is not None and store.profile_id is not None:
            follows = await self.s.scalar(
                select(StoreFollow.id).where(
                    StoreFollow.user_id == viewer.id, StoreFollow.profile_id == store.profile_id
                )
            )
            if follows:
                reasons.append(WhyReason("followed_store", {"store": store.name}))
        if platform and claim.platform_code == platform:
            reasons.append(WhyReason("same_platform", {"platform": platform}))
        if claim.status in ("awaiting_response", "unanswered") and not card.answered:
            reasons.append(
                WhyReason(
                    "unanswered", {"since": card.published_at.astimezone(TUNIS).date().isoformat()}
                )
            )
        if claim.status == "resolved_by_agreement":
            when = claim.outcome_set_at or claim.resolved_at
            reasons.append(
                WhyReason(
                    "resolved",
                    {
                        "outcome": claim.outcome_code or "",
                        "date": when.astimezone(TUNIS).date().isoformat() if when else "",
                    },
                )
            )
        return reasons

    async def preview(
        self,
        user: User,
        *,
        title: str | None,
        text: str,
        timeline: list[str],
        claim_id: uuid.UUID | None,
    ) -> Preview:
        rules = await tm.load_rules(self.s)
        public_thread = None
        if claim_id is not None:
            claim = await self.s.get(Claim, claim_id)
            if claim is None or await party_role(self.s, user, claim) is None:
                raise NotFoundError("claim not found")
            ctx = await self._context([claim])
            rules = ctx.rules_for(claim)
            public_thread = await is_public_kind(self.s, claim)
        else:
            rules = rules.with_people(self._names_of(user))
        texts = [title, text, *timeline]
        rules = rules.with_people(await tm.ai_person_names(self.s, texts))
        return Preview(
            title=tm.mask(title, rules) if title is not None else None,
            text=tm.mask(text, rules),
            timeline=[tm.mask(t, rules) for t in timeline],
            public_thread=public_thread,
        )

    def _names_of(self, user: User) -> list[str]:
        names = [user.nickname, user.display_name]
        if user.full_name_encrypted:
            with contextlib.suppress(Exception):
                names.append(self.crypto.decrypt(user.full_name_encrypted, aad="full_name"))
        return [n for n in names if n]

    async def _context(self, claims: list[Claim]) -> _Context:
        ctx = _Context(rules=await tm.load_rules(self.s))
        if not claims:
            return ctx
        ids = [c.id for c in claims]
        for e in await self.s.scalars(
            select(ClaimEntry)
            .where(
                ClaimEntry.claim_id.in_(ids),
                ClaimEntry.status == "visible",
                ClaimEntry.role.in_(PARTY_ROLES),
            )
            .order_by(ClaimEntry.created_at, ClaimEntry.id)
        ):
            ctx.entries.setdefault(e.claim_id, []).append(e)
        entry_ids = [e.id for es in ctx.entries.values() for e in es]
        if entry_ids:
            for ev in await self.s.scalars(
                select(Evidence)
                .where(Evidence.entry_id.in_(entry_ids), Evidence.status == "uploaded")
                .order_by(Evidence.created_at, Evidence.id)
            ):
                ctx.files.setdefault(ev.entry_id, []).append(ev)
        ctx.respondents = await self._respondents(claims)
        users = {
            u.id: u
            for u in await self.s.scalars(
                select(User).where(User.id.in_({c.claimant_user_id for c in claims}))
            )
        }
        ctx.answering = await respondent_user_ids_many(self.s, claims)
        missing = {u for ids in ctx.answering.values() for u in ids} - set(users)
        if missing:
            users |= {
                u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(missing)))
            }
        for c in claims:
            ctx.claimants[c.id] = users[c.claimant_user_id]
            names = self._names_of(users[c.claimant_user_id])
            for user_id in ctx.answering[c.id]:
                other = users.get(user_id)
                if other is not None:
                    names += self._names_of(other)
            ctx.people[c.id] = names
        ctx.settled_by_respondent = set(
            await self.s.scalars(
                select(ClaimResolution.claim_id).where(
                    ClaimResolution.claim_id.in_(ids),
                    respondent_settlement(ClaimResolution.claim_id),
                )
            )
        )
        codes = {c.outcome_code for c in claims if c.outcome_code}
        if codes:
            ctx.outcomes = {
                o.code: o
                for o in await self.s.scalars(
                    select(ClaimOutcome).where(ClaimOutcome.code.in_(codes))
                )
            }
        return ctx

    async def respondent_of(self, claim: Claim) -> Respondent | None:
        if not await is_public_kind(self.s, claim):
            return None
        return (await self._respondents([claim])).get(claim.id)

    async def targets_of(self, claims: list[Claim]) -> dict[uuid.UUID, tuple[str, str | None]]:
        ids = [c.id for c in claims]
        if not ids:
            return {}
        public = set(
            await self.s.scalars(select(Claim.id).where(Claim.id.in_(ids), public_kind_sql()))
        )
        named = await self._respondents([c for c in claims if c.id in public])
        return {
            c.id: (named[c.id].kind, named[c.id].name) if c.id in named else ("person", None)
            for c in claims
        }

    async def _respondents(self, claims: list[Claim]) -> dict[uuid.UUID, Respondent]:
        out: dict[uuid.UUID, Respondent] = {}
        store_claims = [c for c in claims if c.direction != "to_delivery"]
        profiles: dict[uuid.UUID, Profile] = {}
        details: dict[uuid.UUID, StoreDetails] = {}
        verified: dict[uuid.UUID, str] = {}
        hints: dict[uuid.UUID, str] = {}
        if store_claims:
            idents = {c.target_identifier_id for c in store_claims}
            profiles = {
                p.identifier_id: p
                for p in await self.s.scalars(
                    select(Profile).where(Profile.identifier_id.in_(idents))
                )
            }
            hints = dict(
                (
                    await self.s.execute(
                        select(Identifier.id, Identifier.display_hint).where(
                            Identifier.id.in_(idents)
                        )
                    )
                ).all()
            )
            profile_ids = [p.id for p in profiles.values()]
            if profile_ids:
                details = {
                    d.profile_id: d
                    for d in await self.s.scalars(
                        select(StoreDetails).where(StoreDetails.profile_id.in_(profile_ids))
                    )
                }
                now = datetime.now(UTC)
                verified = dict(
                    (
                        await self.s.execute(
                            select(OwnershipPeriod.profile_id, OwnershipPeriod.verification_kind)
                            .where(
                                OwnershipPeriod.profile_id.in_(profile_ids),
                                OwnershipPeriod.ended_at.is_(None),
                                OwnershipPeriod.valid_until > now,
                            )
                            .order_by(OwnershipPeriod.started_at)
                        )
                    ).all()
                )
        from app.services.store_page.common import Pictures

        pictures = await Pictures(self.s).many(
            [m for d in details.values() for m in (d.logo_media_id, d.cover_media_id)]
        )
        codes = {c.carrier_code for c in claims if c.direction == "to_delivery" and c.carrier_code}
        carriers = (
            {
                x.code: x
                for x in await self.s.scalars(select(Carrier).where(Carrier.code.in_(codes)))
            }
            if codes
            else {}
        )
        for c in claims:
            if c.direction == "to_delivery":
                carrier = carriers.get(c.carrier_code or "")
                out[c.id] = Respondent(
                    kind="company",
                    name=carrier.name if carrier else (c.carrier_code or ""),
                    platform=None,
                    handle=None,
                    url=carrier.website if carrier else None,
                    profile_id=None,
                    slug=None,
                    carrier_code=c.carrier_code,
                    owner_verified=False,
                    verification_kind=None,
                )
                continue
            p = profiles.get(c.target_identifier_id)
            d = details.get(p.id) if p else None
            kind = verified.get(p.id) if p else None
            out[c.id] = Respondent(
                kind="store",
                name=(d.name if d else None)
                or (p.current_handle if p else None)
                or hints.get(c.target_identifier_id, ""),
                platform=p.platform_code if p else c.platform_code,
                handle=p.current_handle if p else None,
                url=p.url if p else None,
                profile_id=p.id if p else None,
                slug=d.slug if d else None,
                carrier_code=None,
                owner_verified=kind is not None,
                verification_kind=kind,
                logo_url=_picture(pictures, d.logo_media_id if d else None),
                cover_url=_picture(pictures, d.cover_media_id if d else None),
                tint_code=d.tint_code if d else None,
            )
        return out

    def _card(
        self, claim: Claim, ctx: _Context, activity: datetime | None, mine: str | None = None
    ) -> DisputeCard:
        rules = ctx.rules_for(claim)
        entries = ctx.entries.get(claim.id, [])
        opening = next((e for e in entries if e.entry_type == "opening"), None)
        files, _ = self._numbered_files(claim, ctx)
        opening_files = len(ctx.files.get(opening.id, [])) if opening else 0
        answers = [e for e in entries if e.role == "respondent"]
        reply = None
        if answers:
            last = answers[-1]
            reply = CardReply(
                text=_first_words(_public(tm.mask(last.text, rules)), CARD_REPLY_CHARS),
                at=last.created_at,
                proofs=len(ctx.files.get(last.id, [])),
            )
        sides = {}
        for role in PARTY_ROLES:
            own = [e for e in entries if e.role == role]
            sides[role] = SideCount(
                entries=len(own),
                proofs=sum(len(ctx.files.get(e.id, [])) for e in own),
                last_at=own[-1].created_at if own else None,
            )
        published = published_at(claim)
        moves = [Move("published", None, published)]
        moves += [Move(e.entry_type, SIDE_OF_ROLE[e.role], e.created_at) for e in entries]
        if claim.outcome_code and claim.outcome_set_at:
            moves.append(Move("outcome", None, claim.outcome_set_at))
        last_move = max(moves, key=lambda m: m.at)
        outcome = None
        if claim.outcome_code:
            row = ctx.outcomes.get(claim.outcome_code)
            outcome = Outcome(
                code=claim.outcome_code,
                category=row.category if row else "",
                set_by=row.set_by if row else "",
                at=claim.outcome_set_at,
                reason=_public(tm.mask(claim.outcome_reason, rules))
                if claim.outcome_reason
                else None,
            )
        claimant = ctx.claimants[claim.id]
        return DisputeCard(
            case_number=claim.case_number or "",
            title=_public(tm.mask(claim.title, rules)),
            story=_public(tm.mask(opening.text if opening else "", rules)),
            respondent=ctx.respondents[claim.id],
            claimant=Claimant(
                kind="store" if claim.reporter_role == "store" else "buyer",
                member_since=claimant.created_at.year if claimant.created_at else None,
            ),
            public_state=public_state(claim) or "verified",
            status=claim.status,
            answered=sides["respondent"].entries > 0 or claim.id in ctx.settled_by_respondent,
            outcome=outcome,
            type=claim.claim_type_code,
            amount=claim.amount,
            currency=claim.currency,
            incident_date=claim.incident_date,
            platform=claim.platform_code,
            filed_at=claim.created_at,
            published_at=published,
            activity_at=activity or last_move.at,
            response_deadline=claim.response_deadline,
            claimant_side=sides["claimant"],
            respondent_side=sides["respondent"],
            last_move=last_move,
            proofs=files[: min(opening_files, CARD_PROOFS)],
            reply=reply,
            mine=mine,
        )
