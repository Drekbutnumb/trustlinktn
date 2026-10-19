import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field

from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.models.identity import IdentifierLink
from app.services.image_match import cluster_profile_ids
from app.services.ratings import RatingService, RatingSummary


def finished_sql() -> ColumnElement[bool]:
    return and_(
        Order.status == "delivered",
        Order.buyer_received_at.is_not(None),
        Order.buyer_not_received_at.is_(None),
    )


async def finished_orders(
    session: AsyncSession, profile_ids: Sequence[uuid.UUID]
) -> tuple[int, int]:
    if not profile_ids:
        return 0, 0
    row = (
        await session.execute(
            select(func.count(), func.count(func.distinct(Order.buyer_identifier_id))).where(
                Order.store_profile_id.in_(list(profile_ids)), finished_sql()
            )
        )
    ).one()
    return int(row[0]), int(row[1])


@dataclass
class StoreCommerce:
    orders_delivered_confirmed: int = 0
    distinct_buyers: int = 0
    ratings: RatingSummary = field(default_factory=RatingSummary)


@dataclass
class BuyerCommerce:
    orders_delivered_confirmed: int = 0
    stores: int = 0


async def store_commerce(
    session: AsyncSession, crypto, cluster_id: uuid.UUID | None
) -> StoreCommerce:
    if cluster_id is None:
        return StoreCommerce()
    return await profiles_commerce(session, crypto, await cluster_profile_ids(session, cluster_id))


async def profiles_commerce(
    session: AsyncSession, crypto, profiles: list[uuid.UUID]
) -> StoreCommerce:
    facts = StoreCommerce()
    if not profiles:
        return facts
    facts.orders_delivered_confirmed, facts.distinct_buyers = await finished_orders(
        session, profiles
    )
    facts.ratings = await RatingService(session, crypto).summary(profiles)
    return facts


async def buyer_commerce(session: AsyncSession, cluster_id: uuid.UUID | None) -> BuyerCommerce:
    facts = BuyerCommerce()
    if cluster_id is None:
        return facts
    row = (
        await session.execute(
            select(func.count(), func.count(func.distinct(Order.store_profile_id)))
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Order.buyer_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(IdentifierLink.cluster_id == cluster_id, *_confirmed_delivery())
        )
    ).one()
    facts.orders_delivered_confirmed, facts.stores = row[0], row[1]
    return facts


async def numbers_buyer_commerce(
    session: AsyncSession, identifier_ids: list[uuid.UUID]
) -> BuyerCommerce:
    row = (
        await session.execute(
            select(func.count(), func.count(func.distinct(Order.store_profile_id))).where(
                Order.buyer_identifier_id.in_(identifier_ids), *_confirmed_delivery()
            )
        )
    ).one()
    return BuyerCommerce(orders_delivered_confirmed=row[0], stores=row[1])


def _confirmed_delivery() -> tuple[ColumnElement[bool], ...]:
    return Order.status == "delivered", Order.buyer_confirmed_at.is_not(None)
