"""Positive history as facts, kept separate from claims and the score.

Only orders the *buyer confirmed* (signed in with the number) count, so a store
can't inflate its history with self-recorded orders.
"""

import uuid
from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.models.identity import IdentifierLink
from app.services.image_match import cluster_profile_ids
from app.services.ratings import RatingService, RatingSummary


@dataclass
class StoreCommerce:
    orders_delivered_confirmed: int = 0  # delivered, confirmed by the buyer
    distinct_buyers: int = 0
    ratings: RatingSummary = field(default_factory=RatingSummary)


@dataclass
class BuyerCommerce:
    orders_delivered_confirmed: int = 0  # delivered to this number, buyer confirmed
    stores: int = 0


async def store_commerce(
    session: AsyncSession, crypto, cluster_id: uuid.UUID | None
) -> StoreCommerce:
    facts = StoreCommerce()
    if cluster_id is None:
        return facts
    profiles = await cluster_profile_ids(session, cluster_id)
    if not profiles:
        return facts
    row = (
        await session.execute(
            select(func.count(), func.count(func.distinct(Order.buyer_identifier_id))).where(
                Order.store_profile_id.in_(profiles),
                Order.status == "delivered",
                Order.buyer_confirmed_at.is_not(None),
            )
        )
    ).one()
    facts.orders_delivered_confirmed, facts.distinct_buyers = row[0], row[1]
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
            .where(
                IdentifierLink.cluster_id == cluster_id,
                Order.status == "delivered",
                Order.buyer_confirmed_at.is_not(None),
            )
        )
    ).one()
    facts.orders_delivered_confirmed, facts.stores = row[0], row[1]
    return facts
