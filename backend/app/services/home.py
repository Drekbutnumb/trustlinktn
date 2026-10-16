"""The home's Litiges side, the reader's own part: "À vous", "Pour info" and "Vos échéances"
(build map section 3, HOME-1 and HOME-2). The platform-wide parts (the week's counts, the
stores you follow, the tours) are in services/home_feed.py.

What this module says is codes and facts; the app writes the words.

- One item per thing the reader has to do, across disputes, orders and their store. A dispute
  is one item at most (the same rule as the menu badge, services/counters.py): the other side's
  open settlement first, else the turn (services/turns.py: the turn, a request for more
  evidence, a late answer on a claim closed as "Not answered").
- Whose turn it is and until when always come from services/turns.py; nothing is re-derived.
- The orders' deadlines are the Marché timers' own (services/order_jobs.py, the same settings):
  the store confirms a placed order, the buyer picks up, says it arrived, says how it went. The
  order book has no timers; its parcels to hand over are counted for today, never listed.
- A reader sees only the content of their own disputes (their side's originals, the other side's
  entries once the claim is public). People, buyers and delivery agents are never listed: the
  only entities named are stores.
"""

import uuid
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from redis.asyncio import Redis
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.tz import TUNIS, tunis_today
from app.models.claims import Claim, ClaimEntry, ClaimResolution, Evidence
from app.models.commerce import Order, StoreRating
from app.models.identity import Profile
from app.models.images import Image, Notification
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User
from app.services import turns
from app.services.claims import ClaimsService, content_hidden_for
from app.services.counters import _my_claims as my_claims  # the menu badge's own list
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import owned_profile_identifiers
from app.services.public_disputes import auto_published, public_state, published_at
from app.services.settings import get_setting

# Where each kind of item is listed ("Tout", then one filter per category).
CATEGORY = {
    "dispute_turn": "dispute",
    "dispute_late": "dispute",
    "dispute_proposal": "dispute",
    "dispute_evidence": "dispute",
    "order_confirm": "orders",
    "orders_to_ship": "orders",
    "rating_unanswered": "store",
    "photo_elsewhere": "store",
}
CATEGORIES = ("dispute", "orders", "store")
INFO_KINDS = ("claim_published", "claim_verified", "order_received", "proposal_accepted")
# The buyer can answer "received" / "not received" once the store moved the order on.
_TO_RECEIVE = ("shipped", "delivered")
_FAR = datetime.max.replace(tzinfo=UTC)


# ---------- shapes ----------


@dataclass
class StoreRef:
    """A store, the one kind of entity the home names (name and page as the store gave them)."""

    profile_id: uuid.UUID
    name: str
    slug: str | None  # its page on TrustLinkTN (/stores/<slug>), once it has one
    platform: str | None
    verified: bool  # the owner proved it (a code on its page elsewhere, or born here)


@dataclass
class Quote:
    """The other side's last entry the reader may read (shortened)."""

    side: str  # claimant | respondent
    text: str
    at: datetime
    proofs: int  # how many files it carries


@dataclass
class Todo:
    kind: str
    category: str
    at: datetime  # when it started to wait for the reader
    deadline: datetime | None = None
    started_at: datetime | None = None  # when the deadline's clock started (the ring)
    claim_id: uuid.UUID | None = None
    case_number: str | None = None
    order_id: uuid.UUID | None = None
    order_reference: str | None = None
    rating_id: uuid.UUID | None = None
    store: StoreRef | None = None
    title: str | None = None
    quote: Quote | None = None
    count: int | None = None
    # Orders: how the order stands, and its total (the line "Robe lin beige · 89 DT · #CS-1042").
    order_status: str | None = None
    amount: Decimal | None = None
    currency: str | None = None
    notification_id: uuid.UUID | None = None  # photo_elsewhere: mark it read to close the item


@dataclass
class Info:
    kind: str
    at: datetime
    claim_id: uuid.UUID | None = None
    case_number: str | None = None
    order_reference: str | None = None
    public_state: str | None = None


@dataclass
class TodoList:
    items: list[Todo]
    info: list[Info]
    counts: dict[str, int]


@dataclass
class DeadlineItem:
    # dispute_first_answer | dispute_turn | order_confirm | orders_to_hand_over | order_pickup |
    # order_received | order_how_it_went
    kind: str
    mine: bool  # the reader must act ("à vous"); false: waiting for the other side
    deadline: datetime
    side: str  # the reader's side: claimant | respondent (a dispute), buyer | store (an order)
    link: str  # the website path of the page where it is done (the phone app routes it too)
    claim_id: uuid.UUID | None = None
    case_number: str | None = None
    title: str | None = None  # a dispute's title, an order's first item
    order_id: uuid.UUID | None = None
    order_reference: str | None = None
    store: StoreRef | None = None  # the order's store
    count: int | None = None  # orders_to_hand_over: how many
    all_day: bool = False  # due that day, no hour (the parcels to hand over today)


@dataclass
class DeadlineDay:
    date: date
    items: list[DeadlineItem] = field(default_factory=list)


@dataclass
class Deadlines:
    from_date: date
    to_date: date
    days: list[DeadlineDay]


# ---------- stores, shown the same way everywhere ----------


async def store_refs(session: AsyncSession, profile_ids) -> dict[uuid.UUID, StoreRef]:
    """Store cards for the home (name, page, platform, verified), a few queries for any number."""
    ids = list(dict.fromkeys(profile_ids))
    if not ids:
        return {}
    profiles = {p.id: p for p in await session.scalars(select(Profile).where(Profile.id.in_(ids)))}
    details = {
        d.profile_id: d
        for d in await session.scalars(select(StoreDetails).where(StoreDetails.profile_id.in_(ids)))
    }
    verified = set(
        await session.scalars(
            select(OwnershipPeriod.profile_id).where(
                OwnershipPeriod.profile_id.in_(ids),
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )
    )
    out = {}
    for pid, p in profiles.items():
        d = details.get(pid)
        out[pid] = StoreRef(
            profile_id=pid,
            name=(d.name if d and d.name else None) or p.current_handle or p.url,
            slug=d.slug if d else None,
            platform=p.platform_code,
            verified=pid in verified,
        )
    return out


def opened_at(claim: Claim) -> datetime:
    """When the claim opened for replies (the reported side's first clock started)."""
    opened = [
        at
        for at in (claim.reviewed_at, claim.fast_tracked_at, claim.unverified_published_at)
        if at is not None
    ]
    return min(opened) if opened else claim.created_at


def case_of(claim: Claim) -> str | None:
    """The public code, only while the dispute is public (a pulled-back claim has none)."""
    if claim.visibility == "public" and claim.status != "removed_by_moderation":
        return claim.case_number
    return None


def _cut(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: max(limit - 1, 1)].rstrip() + "…"


def _order_key(item: Todo):
    """Soonest deadline first (none last), then the newest."""
    return (item.deadline is None, item.deadline or _FAR, -item.at.timestamp())


class HomeService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.claims = ClaimsService(session, redis, crypto)

    # ---------- HOME-1: "À vous" and "Pour info" ----------

    async def todo(self, user: User) -> TodoList:
        items = [
            *await self._dispute_items(user),
            *await self._buyer_order_items(user),
            *await self._store_items(user),
        ]
        items.sort(key=_order_key)
        by_category = Counter(i.category for i in items)
        counts = {"all": len(items), **{c: by_category.get(c, 0) for c in CATEGORIES}}
        return TodoList(items, await self.info(user), counts)

    async def _dispute_items(self, user: User) -> list[Todo]:
        live = [
            (c, role)
            for c, role in await my_claims(self.s, user)
            if c.status in OPEN_STATUSES
            or (c.status == "submitted" and c.more_evidence_requested_at is not None)
            or (c.status == "unanswered" and role == "respondent")
        ]
        if not live:
            return []
        ids = [c.id for c, _ in live]
        entries = await turns.entries_of(self.s, ids)
        proposals = {
            row.claim_id: row
            for row in await self.s.execute(
                select(
                    ClaimResolution.claim_id,
                    ClaimResolution.proposed_role,
                    ClaimResolution.created_at,
                ).where(
                    ClaimResolution.claim_id.in_(ids),
                    ClaimResolution.accepted_at.is_(None),
                    ClaimResolution.cancelled_at.is_(None),
                )
            )
        }
        quotes = await self._last_entries(ids)
        stores = await self._stores_of([c for c, _ in live])
        quote_chars = int(await get_setting(self.s, "home_quote_chars"))
        out: list[Todo] = []
        for claim, role in live:
            thread, turn = await self.claims.turns_for(claim, role, entries.get(claim.id, []))
            proposal = proposals.get(claim.id)
            at = deadline = started = None
            if (
                claim.status in OPEN_STATUSES
                and proposal is not None
                and proposal.proposed_role != role
            ):
                kind, at = "dispute_proposal", proposal.created_at
                if turn.can_write and turn.state == "open":
                    deadline = turn.deadline  # the turn I hold runs while I decide
            elif turn.can_write and turn.late_reply:
                kind = "dispute_late"
                at = claim.outcome_set_at or claim.resolved_at or claim.updated_at
            elif turn.can_write and turn.state == "in_review":
                kind, at = "dispute_evidence", claim.more_evidence_requested_at
            elif turn.can_write and turn.state == "open":
                kind, deadline = "dispute_turn", turn.deadline
            else:
                continue
            if deadline is not None:
                first = thread.holder == "respondent" and not thread.answered
                started = opened_at(claim) if first else thread.started_at
                if kind == "dispute_turn":
                    at = started
            hidden = content_hidden_for(claim, role)
            other = "respondent" if role == "claimant" else "claimant"
            quote = None
            if not hidden and kind != "dispute_evidence":
                last = next((q for q in reversed(quotes.get(claim.id, [])) if q[0] == other), None)
                if last is not None:
                    _, text, when, proofs = last
                    quote = Quote(other, _cut(text, quote_chars), when, proofs)
            out.append(
                Todo(
                    kind=kind,
                    category="dispute",
                    at=at or claim.updated_at,
                    deadline=deadline,
                    started_at=started if deadline is not None else None,
                    claim_id=claim.id,
                    case_number=case_of(claim),
                    store=stores.get(claim.id),
                    title=None if hidden else claim.title,
                    quote=quote,
                )
            )
        return out

    async def _last_entries(self, claim_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[tuple]]:
        """Each claim's visible entries of the two sides, oldest first: (side, text, at, proofs)."""
        rows = list(
            await self.s.scalars(
                select(ClaimEntry)
                .where(
                    ClaimEntry.claim_id.in_(claim_ids),
                    ClaimEntry.status == "visible",
                    ClaimEntry.role.in_(("claimant", "respondent")),
                )
                .order_by(ClaimEntry.created_at, ClaimEntry.id)
            )
        )
        proofs = (
            dict(
                (
                    await self.s.execute(
                        select(Evidence.entry_id, func.count())
                        .where(
                            Evidence.entry_id.in_([e.id for e in rows]),
                            Evidence.status == "uploaded",
                        )
                        .group_by(Evidence.entry_id)
                    )
                ).all()
            )
            if rows
            else {}
        )
        out: dict[uuid.UUID, list[tuple]] = {}
        for e in rows:
            out.setdefault(e.claim_id, []).append(
                (e.role, e.text, e.created_at, proofs.get(e.id, 0))
            )
        return out

    async def _stores_of(self, claims: list[Claim]) -> dict[uuid.UUID, StoreRef]:
        """The reported store of each claim against a store page (never a number, a person, a
        delivery agent or a company: those have no store card)."""
        targets = {c.target_identifier_id for c in claims if c.direction == "buyer_to_seller"}
        if not targets:
            return {}
        profile_of = dict(
            (
                await self.s.execute(
                    select(Profile.identifier_id, Profile.id).where(
                        Profile.identifier_id.in_(targets)
                    )
                )
            ).all()
        )
        refs = await store_refs(self.s, profile_of.values())
        return {
            c.id: refs[profile_of[c.target_identifier_id]]
            for c in claims
            if c.direction == "buyer_to_seller" and profile_of.get(c.target_identifier_id) in refs
        }

    async def _buyer_order_items(self, user: User) -> list[Todo]:
        """Orders where the buyer answers: confirm the order, or say it arrived (same rules as
        the menu badge's orders_to_act)."""
        mine = or_(
            Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id
        )
        to_confirm = and_(
            Order.status == "pending_confirmation", Order.buyer_confirmed_at.is_(None)
        )
        to_receive = and_(
            Order.status.in_(_TO_RECEIVE),
            # a Marché order asks "reçu ?" only once the tracking says delivered
            or_(Order.source == "book", Order.status == "delivered"),
            Order.buyer_received_at.is_(None),
            Order.buyer_not_received_at.is_(None),
        )
        orders = list(
            await self.s.scalars(
                select(Order)
                .where(mine, or_(to_confirm, to_receive))
                .order_by(Order.updated_at.desc())
            )
        )
        refs = await store_refs(self.s, [o.store_profile_id for o in orders])
        out = []
        for o in orders:
            first = o.items[0] if o.items else {}
            when = o.delivered_at if o.status == "delivered" and o.delivered_at else o.updated_at
            out.append(
                Todo(
                    kind="order_confirm",
                    category="orders",
                    at=when,
                    order_id=o.id,
                    order_reference=o.reference,
                    store=refs.get(o.store_profile_id),
                    title=str(first.get("name")) if first.get("name") else None,
                    order_status=o.status,
                    amount=o.total,
                    currency=o.currency,
                )
            )
        return out

    async def _store_items(self, user: User) -> list[Todo]:
        """The store's side: confirmed orders to ship, ratings without a reply, photo notices."""
        out: list[Todo] = []
        to_ship = (
            await self.s.execute(
                select(Order.store_profile_id, func.count(), func.max(Order.updated_at))
                .where(Order.seller_user_id == user.id, Order.status == "confirmed")
                .group_by(Order.store_profile_id)
            )
        ).all()
        owned = select(Profile.id).where(
            Profile.identifier_id.in_(owned_profile_identifiers(user.id))
        )
        unanswered = list(
            await self.s.scalars(
                select(StoreRating)
                .where(
                    StoreRating.profile_id.in_(owned),
                    StoreRating.status == "published",
                    StoreRating.store_reply.is_(None),
                )
                .order_by(StoreRating.created_at.desc(), StoreRating.id.desc())
            )
        )
        notices = list(
            await self.s.scalars(
                select(Notification)
                .where(
                    Notification.user_id == user.id,
                    Notification.kind == "photo_used_elsewhere",
                    Notification.read_at.is_(None),
                )
                .order_by(Notification.created_at.desc(), Notification.id.desc())
            )
        )
        copy_ids = [_uuid(n.payload.get("copy_image_id")) for n in notices]
        copy_store = dict(
            (
                await self.s.execute(
                    select(Image.id, Image.profile_id).where(
                        Image.id.in_([c for c in copy_ids if c])
                    )
                )
            ).all()
        )
        refs = await store_refs(
            self.s,
            [
                *(profile_id for profile_id, _, _ in to_ship),
                *(r.profile_id for r in unanswered),
                *(p for p in copy_store.values() if p),
            ],
        )
        for profile_id, n, latest in to_ship:
            out.append(
                Todo(
                    kind="orders_to_ship",
                    category="orders",
                    at=latest,
                    store=refs.get(profile_id),
                    count=n,
                )
            )
        by_store: dict[uuid.UUID, list[StoreRating]] = {}
        for r in unanswered:
            by_store.setdefault(r.profile_id, []).append(r)
        for profile_id, ratings in by_store.items():
            out.append(
                Todo(
                    kind="rating_unanswered",
                    category="store",
                    at=ratings[0].created_at,
                    rating_id=ratings[0].id,
                    store=refs.get(profile_id),
                    count=len(ratings),
                )
            )
        for n, copy_id in zip(notices, copy_ids, strict=True):
            out.append(
                Todo(
                    kind="photo_elsewhere",
                    category="store",
                    at=n.created_at,
                    store=refs.get(copy_store.get(copy_id)) if copy_id else None,
                    notification_id=n.id,
                )
            )
        return out

    async def info(self, user: User) -> list[Info]:
        """Recent news that needs nothing, newest first."""
        days = int(await get_setting(self.s, "home_info_days"))
        limit = int(await get_setting(self.s, "home_info_max"))
        since = datetime.now(UTC) - timedelta(days=days)
        out: list[Info] = []
        filed = await self.s.scalars(
            select(Claim).where(
                Claim.claimant_user_id == user.id,
                Claim.visibility == "public",
                Claim.status != "removed_by_moderation",
                or_(
                    Claim.unverified_published_at >= since,
                    Claim.fast_tracked_at >= since,
                    Claim.reviewed_at >= since,
                ),
            )
        )
        for c in filed:
            state = public_state(c)
            if published_at(c) >= since:
                out.append(Info("claim_published", published_at(c), c.id, case_of(c), None, state))
            if (
                auto_published(c)
                and c.reviewed_by is not None
                and c.reviewed_at is not None
                and c.reviewed_at >= since
            ):
                out.append(Info("claim_verified", c.reviewed_at, c.id, case_of(c), None, state))
        accepted = await self.s.execute(
            select(ClaimResolution.accepted_at, Claim)
            .join(Claim, Claim.id == ClaimResolution.claim_id)
            .where(ClaimResolution.proposed_by == user.id, ClaimResolution.accepted_at >= since)
        )
        for at, c in accepted:
            out.append(Info("proposal_accepted", at, c.id, case_of(c)))
        received = await self.s.execute(
            select(Order.buyer_received_at, Order.reference).where(
                Order.seller_user_id == user.id, Order.buyer_received_at >= since
            )
        )
        for at, reference in received:
            out.append(Info("order_received", at, order_reference=reference))
        out.sort(key=lambda i: i.at, reverse=True)
        return out[:limit]

    # ---------- HOME-2: the next days ----------

    async def deadlines(self, user: User, days: int) -> Deadlines:
        """What is due in the next `days` Tunis days: the first answer of the reported side and
        every later turn of my open disputes, then my orders' deadlines (`_order_deadlines`).
        `mine`: I must act; else I wait for the other side. Something already late shows today
        (it is not locked, it is late)."""
        start = tunis_today()
        end = start + timedelta(days=days - 1)
        buckets = [DeadlineDay(start + timedelta(days=i)) for i in range(days)]

        def put(item: DeadlineItem) -> None:
            day = max(item.deadline.astimezone(TUNIS).date(), start)
            if day <= end:
                buckets[(day - start).days].items.append(item)

        open_claims = [
            (c, r) for c, r in await my_claims(self.s, user) if c.status in OPEN_STATUSES
        ]
        entries = await turns.entries_of(self.s, [c.id for c, _ in open_claims])
        for claim, role in open_claims:
            thread, turn = await self.claims.turns_for(claim, role, entries.get(claim.id, []))
            if turn.state != "open" or turn.holder is None or turn.deadline is None:
                continue
            hidden = content_hidden_for(claim, role)
            first = turn.holder == "respondent" and not thread.answered
            put(
                DeadlineItem(
                    kind="dispute_first_answer" if first else "dispute_turn",
                    mine=turn.holder == role,
                    deadline=turn.deadline,
                    side=role,
                    link=f"/disputes/{claim.id}",
                    claim_id=claim.id,
                    case_number=case_of(claim),
                    title=None if hidden else claim.title,
                )
            )
        for item in await self._order_deadlines(user, start):
            put(item)
        for b in buckets:
            b.items.sort(key=lambda i: i.deadline)
        return Deadlines(start, end, buckets)

    async def _order_deadlines(self, user: User, today: date) -> list[DeadlineItem]:
        """My orders' deadlines, on the Marché timers (services/order_jobs.py, same settings):
        - `order_confirm`: a placed order the store confirms before it cancels itself (the
          store's to do; the buyer waits);
        - `order_pickup`: a confirmed pickup order the buyer collects before it counts as not
          picked up (the buyer's own);
        - `order_received`: a delivered order the buyer says arrived (or not) before it counts as
          received by itself (the buyer's to do; the store waits);
        - `order_how_it_went`: after "received", each side says how it went before the silent
          side counts as "went well" and both answers show (an order with a claim has no timer);
        - `orders_to_hand_over`: the store's confirmed orders not shipped yet (the order book's
          too), counted per store for today: a count, never a list of buyers."""
        confirm_hours, auto_days, outcome_days, hold_days = [
            int(await get_setting(self.s, key))
            for key in (
                "order_confirm_hours",
                "order_auto_received_days",
                "order_outcome_days",
                "pickup_hold_days",
            )
        ]
        as_buyer = or_(
            Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id
        )
        as_store = Order.seller_user_id == user.id
        delivered = and_(Order.status == "delivered", Order.delivered_at.is_not(None))
        timed = or_(
            Order.status == "pending_confirmation",
            and_(
                Order.status == "confirmed",
                Order.delivery_mode_code == "pickup",
                Order.confirmed_at.is_not(None),
            ),
            and_(
                delivered,
                Order.buyer_received_at.is_(None),
                Order.buyer_not_received_at.is_(None),
            ),
            and_(
                delivered,
                Order.buyer_received_at.is_not(None),
                Order.outcome_shown_at.is_(None),
                ~exists().where(Claim.order_id == Order.id),
            ),
        )
        orders = list(
            await self.s.scalars(
                select(Order)
                .where(Order.source == "market", or_(as_buyer, as_store), timed)
                .order_by(Order.created_at, Order.id)
            )
        )
        parcels = (
            await self.s.execute(
                select(Order.store_profile_id, func.count())
                .where(as_store, Order.status == "confirmed")
                .group_by(Order.store_profile_id)
            )
        ).all()
        refs = await store_refs(
            self.s, [*(o.store_profile_id for o in orders), *(p for p, _ in parcels)]
        )
        out: list[DeadlineItem] = []
        for o in orders:
            sides = [
                side
                for side, on in (
                    (
                        "buyer",
                        o.buyer_user_id == user.id
                        or o.buyer_identifier_id == user.phone_identifier_id,
                    ),
                    ("store", o.seller_user_id == user.id),
                )
                if on
            ]
            first = o.items[0] if o.items else {}
            for side in sides:
                if o.status == "pending_confirmation":
                    kind, due = "order_confirm", o.created_at + timedelta(hours=confirm_hours)
                    mine = side == "store"
                elif o.status == "confirmed":  # a pickup: the store counts it in its parcels
                    if side != "buyer":
                        continue
                    kind, due, mine = (
                        "order_pickup",
                        o.confirmed_at + timedelta(days=hold_days),
                        True,
                    )
                elif o.buyer_received_at is None:
                    kind, due = "order_received", o.delivered_at + timedelta(days=auto_days)
                    mine = side == "buyer"
                else:
                    answer = o.as_pictured if side == "buyer" else o.store_went_well
                    kind = "order_how_it_went"
                    due = o.buyer_received_at + timedelta(days=outcome_days)
                    mine = answer is None
                out.append(
                    DeadlineItem(
                        kind=kind,
                        mine=mine,
                        deadline=due,
                        side=side,
                        link=f"/orders/{o.id}",
                        title=str(first.get("name")) if first.get("name") else None,
                        order_id=o.id,
                        order_reference=o.reference,
                        store=refs.get(o.store_profile_id),
                    )
                )
        end_of_today = datetime.combine(today, time(23, 59), tzinfo=TUNIS)
        for profile_id, n in parcels:
            out.append(
                DeadlineItem(
                    kind="orders_to_hand_over",
                    mine=True,
                    deadline=end_of_today,
                    side="store",
                    link="/dashboard/orders",
                    store=refs.get(profile_id),
                    count=n,
                    all_day=True,
                )
            )
        return out


def _uuid(raw) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(raw))
    except (ValueError, TypeError):
        return None
