"""The facts record of a store (SPG-2): a card kept by TrustLinkTN, with a serial number.

One function, `facts(session, profile_id)`, read by the store page and, later, by Vérifier and the
dashboard. The store can neither edit nor hide any of it, and nothing here is the trust score:

- the evidence state is the public tier (what the evidence says, never a mark);
- orders, "comme sur la photo", ratings, the delivery time and the reply time come from what buyers
  and the platform recorded;
- the disputes are the public ones (section 2's listed disputes), counted;
- "finished" means delivered and the buyer said she received it (or the timer counted it);
- "comme sur la photo" counts the answers that are shown (both sides answered, or the 7-day timer):
  an answer is never public before the other side's.

What the record is read over (the store's cluster, the profiles linked to it, its identifiers) is
resolved once (`store_keys`) and handed to every part; a caller that already has the keys (the
store page, Réputation) passes them in, so nothing is looked up twice.
"""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from statistics import median

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import (
    AsDescribedOut,
    FactsRecordOut,
    OrdersMonthOut,
    PageAsPicturedOut,
    PageRecordOrdersOut,
    RecordDisputesOut,
    RecordRatingsOut,
)
from app.core.crypto import get_crypto
from app.core.errors import NotFoundError
from app.core.tz import TUNIS
from app.models.catalogue import Product
from app.models.claims import Claim
from app.models.commerce import Order, StoreRating
from app.models.community import Post
from app.models.identity import Profile
from app.models.messaging import Conversation, ConversationMessage
from app.services.commerce_facts import finished_sql
from app.services.conversations.reply_time import reply_hours
from app.services.image_match import photo_facts
from app.services.lookup import LookupService
from app.services.public_disputes import PublicDisputes, answered_sql, listed_sql
from app.services.reviews.shape import mark_sql
from app.services.settings import get_setting
from app.services.store_page.common import (
    cluster_and_profile_ids,
    first_verified_at,
    tunis_month,
)

# Alphabet of the record number: no 0/O/1/I (read aloud, copied by hand).
_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
MEDIAN_ROWS = 5000  # the orders the delivery median reads, newest first


@dataclass(frozen=True)
class StoreKeys:
    """What a store's facts are read over: its profile, its cluster in the identity graph (None
    without one), the profiles linked to it (the store's first) and its identifiers (its earlier
    names' too: a renamed store keeps its disputes)."""

    profile: Profile
    cluster_id: uuid.UUID | None
    profile_ids: list[uuid.UUID]
    identifiers: list[uuid.UUID]


async def store_keys(session: AsyncSession, profile: Profile) -> StoreKeys:
    cluster_id, ids = await cluster_and_profile_ids(session, profile)
    identifiers = await PublicDisputes(session, get_crypto()).store_identifiers(profile)
    return StoreKeys(profile, cluster_id, ids, identifiers)


def record_number(profile_id: uuid.UUID) -> str:
    """The record's serial number: "TL-" and six characters made from the profile id. The same
    number for ever (nothing in it changes), different for each store."""
    digest = hashlib.sha256(f"store-record:{profile_id}".encode()).digest()
    return "TL-" + "".join(_ALPHABET[b % len(_ALPHABET)] for b in digest[:6])


def month_keys(today: date, months: int) -> list[str]:
    """The last `months` months up to today's, oldest first, as "YYYY-MM"."""
    out = []
    year, month = today.year, today.month
    for _ in range(months):
        out.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return out[::-1]


async def orders_record(session: AsyncSession, profile_ids: list[uuid.UUID]) -> PageRecordOrdersOut:
    """The finished orders, in all and month by month (the month the buyer received the parcel,
    Tunis time): one read, counted by month, the total being the sum of every month (a finished
    order always has its month), so it is `commerce_facts.finished_orders` over the same profiles:
    the one count every screen shows."""
    months = int(await get_setting(session, "store_facts_months"))
    keys = month_keys(datetime.now(TUNIS).date(), months)
    month = tunis_month(Order.buyer_received_at)
    per_month = dict(
        (
            await session.execute(
                select(month, func.count())
                .where(Order.store_profile_id.in_(profile_ids), finished_sql())
                .group_by(month)
            )
        ).all()
    )
    return PageRecordOrdersOut(
        finished_total=sum(per_month.values()),
        by_month=[OrdersMonthOut(month=k, n=per_month.get(k, 0)) for k in keys],
    )


async def as_pictured_record(
    session: AsyncSession, profile_ids: list[uuid.UUID]
) -> PageAsPicturedOut:
    """The shown answers to "comme sur la photo ?": both sides answered or the timer counted.
    `min_answers` (setting `store_facts_as_pictured_min_answers`): below it, the pages show the
    two counts ("1 sur 2"), never a score out of ten made of a handful of answers."""
    row = (
        await session.execute(
            select(
                func.count().filter(Order.as_pictured.is_(True)),
                func.count(),
            ).where(
                Order.store_profile_id.in_(profile_ids),
                Order.outcome_shown_at.is_not(None),
                Order.as_pictured.is_not(None),
            )
        )
    ).one()
    return PageAsPicturedOut(
        yes=row[0],
        answered=row[1],
        min_answers=int(await get_setting(session, "store_facts_as_pictured_min_answers")),
    )


async def ratings_record(session: AsyncSession, profile_ids: list[uuid.UUID]) -> RecordRatingsOut:
    """Published ratings: the mean mark (a review's stars, the mean of the four criteria for an
    older rating), how the marks spread (each rating rounds half up to one mark), and the answers
    to "comme annoncé ?" the reviews as drawn gave."""
    mean = mark_sql()
    mark = func.floor(mean + 0.5)
    published = (StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")
    rows = (
        await session.execute(
            select(
                mark,
                func.count(),
                func.sum(mean),
                func.count().filter(StoreRating.as_described.is_(True)),
                func.count().filter(StoreRating.as_described.is_not(None)),
            )
            .where(*published)
            .group_by(mark)
        )
    ).all()
    spread = {str(i): 0 for i in range(1, 6)}
    count, total = 0, 0.0
    described = [0, 0]  # "comme annoncé": yes, answered (every mark's together)
    for m, n, s, yes, answered in rows:
        spread[str(int(m))] = n
        count += n
        total += float(s)
        described[0] += yes
        described[1] += answered
    return RecordRatingsOut(
        average=round(total / count, 1) if count else None,
        count=count,
        spread=spread,
        as_described=AsDescribedOut(yes=described[0], answered=described[1]),
    )


async def disputes_record(session: AsyncSession, identifiers: list[uuid.UUID]) -> RecordDisputesOut:
    """Public disputes about the store (its identifiers: also under its earlier names), counted by
    what they say: the same rule as the public feed (`listed_sql`)."""
    row = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(answered_sql()),
                func.count().filter(Claim.status == "resolved_by_agreement"),
            ).where(
                listed_sql(),
                Claim.direction == "buyer_to_seller",
                Claim.target_identifier_id.in_(identifiers),
            )
        )
    ).one()
    return RecordDisputesOut(public=row[0], answered=row[1], resolved=row[2])


async def delivery_days(session: AsyncSession, profile_ids: list[uuid.UUID]) -> float | None:
    """The median days between the store taking an order and the buyer receiving the parcel,
    over the finished orders of the last `store_facts_median_days` days."""
    days = int(await get_setting(session, "store_facts_median_days"))
    took = func.coalesce(Order.confirmed_at, Order.created_at)
    waits = (
        await session.scalars(
            select(
                func.extract(
                    "epoch", func.coalesce(Order.delivered_at, Order.buyer_received_at) - took
                )
            )
            .where(
                Order.store_profile_id.in_(profile_ids),
                finished_sql(),
                Order.buyer_received_at >= datetime.now(UTC) - timedelta(days=days),
            )
            .order_by(Order.buyer_received_at.desc())
            .limit(MEDIAN_ROWS)
        )
    ).all()
    seconds = [float(w) for w in waits if w is not None and w >= 0]
    if not seconds:
        return None
    return round(median(seconds) / 86400, 1)


async def last_active(
    session: AsyncSession, profile_id: uuid.UUID, profile_ids: list[uuid.UUID]
) -> datetime | None:
    """The latest thing the store did: a message to a buyer, a post, an order moved, a product put
    online. One statement: each latest date is a subquery of it."""
    messages = (
        select(func.max(ConversationMessage.created_at))
        .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
        .where(
            Conversation.store_profile_id == profile_id,
            ConversationMessage.side == "store",
            ConversationMessage.removed_at.is_(None),
        )
    )
    posts = select(func.max(Post.created_at)).where(
        Post.store_profile_id.in_(profile_ids), Post.status == "visible"
    )
    orders = Order.store_profile_id.in_(profile_ids)
    moved = [
        select(func.max(column)).where(orders)
        for column in (Order.confirmed_at, Order.shipped_at, Order.delivered_at)
    ]
    products = select(func.max(Product.published_at)).where(
        Product.profile_id.in_(profile_ids), Product.removed_at.is_(None)
    )
    row = (
        await session.execute(
            select(*(q.scalar_subquery() for q in (messages, posts, *moved, products)))
        )
    ).one()
    seen = [t for t in row if t is not None]
    return max(seen) if seen else None


async def facts(
    session: AsyncSession, profile_id: uuid.UUID, *, redis=None, keys: StoreKeys | None = None
) -> FactsRecordOut:
    """The store's facts record. `404 store_not_found` for a profile that is not a store of ours.
    Never the trust score, nothing the store can write. `keys`: the store's keys when the caller
    already read them (`store_keys` of this profile)."""
    if keys is None:
        profile = await session.get(Profile, profile_id)
        if profile is None:
            raise NotFoundError("store not found", code="store_not_found")
        keys = await store_keys(session, profile)
    elif keys.profile.id != profile_id:
        raise ValueError("the keys are another store's")
    ids, cluster_id = keys.profile_ids, keys.cluster_id

    evidence_state = "no_reports"
    elsewhere = 0
    if cluster_id is not None:
        side = await LookupService(session, redis, get_crypto()).side_facts_many(
            [cluster_id], "buyer_to_seller"
        )
        evidence_state = side[cluster_id].tier
        elsewhere = (await photo_facts(session, cluster_id)).also_on_other_stores

    return FactsRecordOut(
        record_number=record_number(profile_id),
        evidence_state=evidence_state,
        orders=await orders_record(session, ids),
        as_pictured=await as_pictured_record(session, ids),
        reply_hours=await reply_hours(session, profile_id),
        ratings=await ratings_record(session, ids),
        last_active_at=await last_active(session, profile_id, ids),
        delivery_days_median=await delivery_days(session, ids),
        photos_elsewhere=elsewhere,
        disputes=await disputes_record(session, keys.identifiers),
        since=await first_verified_at(session, ids),
    )
