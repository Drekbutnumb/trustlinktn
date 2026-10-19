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
    product = await session.get(Product, product_id)
    if product is None:
        return 0
    found = await load_candidates(session, {product.category_code}, product_ids=[product_id])
    if not found:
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
            continue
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
