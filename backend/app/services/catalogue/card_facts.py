"""Facts a Marché card and a product's window take from orders, reviews and photos (website holes
2026-10-16, package "marche-and-checkout"), in batch for a whole page.

- `as_pictured`: "Reçu comme sur la photo", per product: the shown answers of the buyers who
  received it (both sides answered, or the 7-day timer counted it: `outcome_shown_at`), from
  `market_as_pictured_min_answers` answers; the store can neither change it nor take one back.
- `first words`: the earliest visible comment under a product by someone who ordered it and
  received it (a finished order), with the day she received it ("a commandé · reçue le 21/09").
- `received_on`: the same fact for any commenter, read by the thread under a product.
- `originals`: every photo of a card is the same file or the same photo as an original the store
  registered (the original photo registry): "Photos enregistrées comme originales par la
  boutique". A fact about photos, never a verdict.
- `buyer_photos`: "Les acheteurs" in the window, the photos of buyers' reviews of an order with
  this product, only those a moderator checked (masking) and did not hide.

Hard rules: facts only, never a label or a rank; a buyer's photo is public only once checked; a
comment hidden from the reader (an account she hides) is never quoted on a card.
"""

import uuid
from collections.abc import Sequence
from datetime import date, datetime

from sqlalchemy import distinct, exists, func, select, text
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_card_schemas import MarketAsPicturedOut, MarketFirstWordsOut
from app.api.v1.market_schemas import MarketBuyerPhotoOut
from app.core.tz import TUNIS
from app.models.catalogue import Product, ProductComment
from app.models.commerce import Order, OrderLine, StoreRating
from app.models.community import Media
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.community.present import Presenter, member_name
from app.services.reviews.shape import has_shown_photo_sql, photo_ids
from app.services.settings import get_setting
from app.services.store_page.facts import finished_sql  # a finished order: the facts record's rule


def tunis_day(at: datetime | None) -> date | None:
    return at.astimezone(TUNIS).date() if at is not None else None


def bought_by_author_sql():
    """SQL on a product comment: its author (a member, not the store) has a finished order with a
    line of this product."""
    return exists().where(
        OrderLine.product_id == ProductComment.product_id,
        Order.id == OrderLine.order_id,
        Order.buyer_user_id == ProductComment.author_user_id,
        finished_sql(),
    )


# ---------- "reçu comme sur la photo" ----------


async def as_pictured_minimum(session: AsyncSession) -> int:
    return max(1, int(await get_setting(session, "market_as_pictured_min_answers")))


async def as_pictured_counts(
    session: AsyncSession, product_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, int]]:
    """(yes, answered) per product: the shown answers of the orders with a line of it."""
    if not product_ids:
        return {}
    rows = await session.execute(
        select(
            OrderLine.product_id,
            func.count(distinct(Order.id)).filter(Order.as_pictured.is_(True)),
            func.count(distinct(Order.id)),
        )
        .join(Order, Order.id == OrderLine.order_id)
        .where(
            OrderLine.product_id.in_(list(product_ids)),
            Order.outcome_shown_at.is_not(None),
            Order.as_pictured.is_not(None),
        )
        .group_by(OrderLine.product_id)
    )
    return {pid: (int(yes), int(answered)) for pid, yes, answered in rows}


def as_pictured_out(counts: tuple[int, int] | None, minimum: int) -> MarketAsPicturedOut:
    yes, answered = counts or (0, 0)
    if answered < minimum:
        return MarketAsPicturedOut(available=False, minimum=minimum)
    return MarketAsPicturedOut(available=True, yes=yes, answered=answered, minimum=minimum)


# ---------- who ordered it ----------


async def received_on(
    session: AsyncSession, product_id: uuid.UUID, user_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, date | None]:
    """For each of these members who ordered this product and received it: the Tunis day of her
    latest received order of it. Members without one are left out."""
    if not user_ids:
        return {}
    rows = await session.execute(
        select(Order.buyer_user_id, func.max(Order.buyer_received_at))
        .join(OrderLine, OrderLine.order_id == Order.id)
        .where(
            OrderLine.product_id == product_id,
            Order.buyer_user_id.in_(list(set(user_ids))),
            finished_sql(),
        )
        .group_by(Order.buyer_user_id)
    )
    return {uid: tunis_day(at) for uid, at in rows}


async def first_words(
    session: AsyncSession,
    product_ids: Sequence[uuid.UUID],
    viewer: User | None,
    chars: int,
) -> dict[uuid.UUID, MarketFirstWordsOut]:
    """Per product, the earliest visible top-level comment by someone who ordered it and received
    it (never what an account the reader hides wrote), its first `chars` characters cut at a
    word."""
    from app.services.catalogue.cards import excerpt_of  # cards imports this module

    if not product_ids or chars <= 0:
        return {}
    comments = list(
        await session.scalars(
            select(ProductComment)
            .where(
                ProductComment.product_id.in_(list(product_ids)),
                ProductComment.parent_id.is_(None),
                ProductComment.status == "visible",
                ProductComment.store_profile_id.is_(None),
                not_hidden(ProductComment.author_user_id, viewer),
                bought_by_author_sql(),
            )
            .ext(distinct_on(ProductComment.product_id))
            .order_by(ProductComment.product_id, ProductComment.created_at, ProductComment.id)
        )
    )
    if not comments:
        return {}
    users = {
        u.id: u
        for u in await session.scalars(
            select(User).where(User.id.in_({c.author_user_id for c in comments}))
        )
    }
    words = [str(w) for w in await get_setting(session, "label_words")]
    received = await session.execute(
        select(OrderLine.product_id, Order.buyer_user_id, func.max(Order.buyer_received_at))
        .join(Order, Order.id == OrderLine.order_id)
        .where(
            OrderLine.product_id.in_({c.product_id for c in comments}),
            Order.buyer_user_id.in_({c.author_user_id for c in comments}),
            finished_sql(),
        )
        .group_by(OrderLine.product_id, Order.buyer_user_id)
    )
    days = {(pid, uid): tunis_day(at) for pid, uid, at in received}
    return {
        c.product_id: MarketFirstWordsOut(
            comment_id=c.id,
            author=member_name(users.get(c.author_user_id), words),
            received_on=days.get((c.product_id, c.author_user_id)),
            text=excerpt_of(c.body, chars),
        )
        for c in comments
    }


# ---------- the store's registered originals ----------


async def originals_of(
    session: AsyncSession,
    products: Sequence[Product],
    media: dict[uuid.UUID, list[Media]],
) -> set[uuid.UUID]:
    """The products whose photos (those given, at least one) are all registered originals of their
    store: an original the store's profile (or its owner) registered with the same file, or the
    same photo resized or recompressed (perceptual hash within `image_phash_max_distance`)."""
    pairs: list[tuple[uuid.UUID, uuid.UUID, uuid.UUID | None]] = []
    for p in products:
        for m in media.get(p.id, []):
            if m.image_id is not None:
                pairs.append((m.image_id, p.profile_id, p.owner_user_id))
    if not pairs:
        return set()
    max_bits = int(await get_setting(session, "image_phash_max_distance"))
    rows = await session.execute(
        text(
            "SELECT t.image_id, t.profile_id FROM unnest(CAST(:images AS uuid[]), "
            "CAST(:profiles AS uuid[]), CAST(:owners AS uuid[])) "
            "AS t(image_id, profile_id, owner_id) JOIN images p ON p.id = t.image_id "
            "WHERE EXISTS (SELECT 1 FROM images o WHERE o.source = 'original' AND o.id <> p.id "
            "AND (o.profile_id = t.profile_id OR o.owner_user_id = t.owner_id) "
            "AND ((p.sha256 IS NOT NULL AND o.sha256 = p.sha256) OR (p.phash IS NOT NULL "
            "AND o.phash IS NOT NULL AND bit_count((o.phash # p.phash)::bit(64)) <= :max)))"
        ).bindparams(
            images=[a for a, _, _ in pairs],
            profiles=[b for _, b, _ in pairs],
            owners=[c for _, _, c in pairs],
            max=max_bits,
        ),
    )
    registered = {(image_id, profile_id) for image_id, profile_id in rows}
    out = set()
    for p in products:
        photos = media.get(p.id, [])
        if photos and all(
            m.image_id is not None and (m.image_id, p.profile_id) in registered for m in photos
        ):
            out.add(p.id)
    return out


# ---------- "Les acheteurs" ----------


async def buyer_photos(
    session: AsyncSession, product_id: uuid.UUID, presenter: Presenter
) -> list[MarketBuyerPhotoOut]:
    """The checked photos of published reviews of finished orders with this product, newest review
    first, at most `market_buyer_photos_max` photos."""
    limit = int(await get_setting(session, "market_buyer_photos_max"))
    if limit <= 0:
        return []
    rows = (
        await session.execute(
            select(StoreRating, Order.buyer_received_at)
            .join(Order, Order.id == StoreRating.order_id)
            .where(
                StoreRating.status == "published",
                has_shown_photo_sql(),
                exists().where(OrderLine.order_id == Order.id, OrderLine.product_id == product_id),
            )
            .order_by(StoreRating.created_at.desc(), StoreRating.id.desc())
            .limit(limit)
        )
    ).all()
    if not rows:
        return []
    wanted = [(r, at, m) for r, at in rows for m in photo_ids(r, "shown")][:limit]
    media = {
        m.id: m
        for m in await session.scalars(
            select(Media).where(Media.id.in_([m for _, _, m in wanted]), Media.status == "ready")
        )
    }
    shown = [media[i] for _, _, i in wanted if i in media]
    links = {m.id: m for m in await presenter.media_public(shown)}
    users = {
        u.id: u
        for u in await session.scalars(
            select(User).where(User.id.in_({r.rater_user_id for r, _, _ in wanted}))
        )
    }
    words = await presenter.label_words()
    out: list[MarketBuyerPhotoOut] = []
    for rating, at, media_id in wanted:
        link = links.get(media_id)
        if link is None or not link.url:
            continue
        user = users.get(rating.rater_user_id)
        out.append(
            MarketBuyerPhotoOut(
                url=link.url,
                thumb_url=link.thumb_url,
                author=member_name(user, words) if user is not None else None,
                received_on=tunis_day(at),
                as_described=rating.as_described,
            )
        )
    return out
