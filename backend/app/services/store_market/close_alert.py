"""The alert "a close product went under mine" (DSH-6).

When a price moves on the Marché (a `price_changed` or a `promo_started` in the product's history,
which writes the outbox job `market.close_check`), the owner of every verified store with a close
product (`close.py`) that costs more than the one that just moved is told: `market.close_cheaper
{product_id (mine), close_product_id, price (its price now, three-decimal text)}`, in the group
`stock` of the store's notification choices.

- **Goes under**: the moved product costs less than mine now, and did not before (its price before
  the move is at or above mine). A product that was already cheaper tells nobody again.
- **Once per pair and day** (Tunis day). The outbox row `market.close_cheaper` the check writes is
  the memory, so a second check the same day finds the pair told, whatever the owner's
  notification choices are (an alert switched off in the app is not re-sent by WhatsApp later).
  Another day, another drop of the same pair, is told again.
- The row's handler (`notify_close_cheaper`) checks again that the pair still holds (my product is
  still published, the other one still shown, open and cheaper), so a price that went back up
  tells nobody. Facts only: ids and a price; nobody is called cheap or expensive.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import tunis_today
from app.models.catalogue import Product
from app.models.ownership import OwnershipPeriod
from app.models.system import OutboxJob
from app.models.users import User
from app.services.catalogue.cards import money
from app.services.catalogue.visibility import price_now
from app.services.inbox import notify_user
from app.services.settings import get_setting
from app.services.store_market.close import load_candidates
from app.services.store_market.common import name_words, similarity

KIND = "market.close_cheaper"


async def _mine_dearer(
    session: AsyncSession, category: str, other_profile: uuid.UUID, price: Decimal
) -> list[tuple[Product, Decimal, uuid.UUID]]:
    """Published products of verified stores other than `other_profile`, in the category, that
    cost more than `price` now: (product, its price now, its owner)."""
    now = price_now()
    stmt = (
        select(Product, now, OwnershipPeriod.user_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Product.profile_id)
        .where(
            Product.status == "published",
            Product.removed_at.is_(None),
            Product.category_code == category,
            Product.profile_id != other_profile,
            Product.price.is_not(None),
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
            now > price,
        )
        .order_by(Product.id)
    )
    return [(p, money(n), u) for p, n, u in (await session.execute(stmt)).all()]


async def _told_today(session: AsyncSession, close_product_id: uuid.UUID, day: str) -> set[str]:
    """The products of mine already told about this close product today (the rows are the
    memory)."""
    rows = await session.scalars(
        select(OutboxJob.payload["product_id"].astext).where(
            OutboxJob.job_type == KIND,
            OutboxJob.payload["close_product_id"].astext == str(close_product_id),
            OutboxJob.payload["day"].astext == day,
        )
    )
    return set(rows)


async def queue_close_cheaper(
    session: AsyncSession, product_id: uuid.UUID, before: Decimal | None = None
) -> int:
    """The job `market.close_check`: this product's price moved. Writes the outbox row of every
    pair (a product of mine, this one) that now holds and was not told today. `before`: the price
    before the move (None: not known, the drop is not checked). How many rows."""
    product = await session.get(Product, product_id)
    if product is None:
        return 0
    found = await load_candidates(session, {product.category_code}, product_ids=[product_id])
    if not found:  # not shown on the Marché now, or its store is not open
        return 0
    other = found[0]
    min_similarity = float(await get_setting(session, "close_products_min_similarity"))
    day = tunis_today().isoformat()
    told = await _told_today(session, product_id, day)
    written = 0
    for mine, mine_price, owner in await _mine_dearer(
        session, other.category_code, other.profile_id, other.price
    ):
        if before is not None and before < mine_price:
            continue  # it was already under mine: not a new drop under
        if str(mine.id) in told:
            continue
        if similarity(name_words(mine.name), other.words) < min_similarity:
            continue
        session.add(
            OutboxJob(
                job_type=KIND,
                payload={
                    "user_id": str(owner),
                    "product_id": str(mine.id),
                    "close_product_id": str(product_id),
                    "price": str(other.price),
                    "day": day,
                },
            )
        )
        told.add(str(mine.id))
        written += 1
    await session.flush()
    return written


async def notify_close_cheaper(
    session: AsyncSession,
    user_id: uuid.UUID,
    product_id: uuid.UUID,
    close_product_id: uuid.UUID,
) -> bool:
    """The row's handler: tells the owner if the pair still holds. True when told."""
    mine = await session.get(Product, product_id)
    if mine is None or mine.status != "published" or mine.removed_at is not None:
        return False
    owner = await session.scalar(
        select(OwnershipPeriod.user_id)
        .where(
            OwnershipPeriod.profile_id == mine.profile_id,
            OwnershipPeriod.user_id == user_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
        .limit(1)
    )
    user = await session.get(User, user_id) if owner is not None else None
    if user is None or user.status != "active":
        return False
    price_mine = await session.scalar(select(price_now()).where(Product.id == product_id))
    found = await load_candidates(session, {mine.category_code}, product_ids=[close_product_id])
    if not found or price_mine is None or found[0].price >= money(price_mine):
        return False
    await notify_user(
        session,
        user_id,
        KIND,
        {
            "product_id": str(product_id),
            "close_product_id": str(close_product_id),
            "price": str(found[0].price),
        },
    )
    return True
