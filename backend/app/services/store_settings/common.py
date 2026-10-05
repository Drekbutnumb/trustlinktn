"""A store's state, and the gates the basket and the checkout read it through.

`store_details.status`: `in_preparation` (nobody can order) / `open` / `paused` / `closed`.
- paused: the store and its products stay on the Marché and its page, nobody can add them to a
  basket or place a new order (`409 store_paused`); the orders already placed go on.
- closed: its products are off the Marché, no new order (`409 store_closed`); the orders in
  progress go on to the end; the page stays public with its facts, reviews and disputes.
"""

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product
from app.models.stores import StoreDetails
from app.services.claims import ConflictError

PAUSED = "paused"
CLOSED = "closed"


class StorePausedError(ConflictError):
    code = "store_paused"

    def __init__(self) -> None:
        super().__init__("this store is paused: it takes no new order for now")


class StoreClosedError(ConflictError):
    code = "store_closed"

    def __init__(self) -> None:
        super().__init__("this store is closed")


def check_takes_orders(status: str | None) -> None:
    """`409 store_paused` / `409 store_closed` for a store in that state; nothing otherwise (a
    store that is not open yet has no product on the Marché: the callers' own 404 says it)."""
    if status == PAUSED:
        raise StorePausedError
    if status == CLOSED:
        raise StoreClosedError


async def store_states(
    session: AsyncSession, profile_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, str]:
    """The `status` of each store (one query); a store without details is not in the answer."""
    ids = list(dict.fromkeys(profile_ids))
    if not ids:
        return {}
    rows = await session.execute(
        select(StoreDetails.profile_id, StoreDetails.status).where(StoreDetails.profile_id.in_(ids))
    )
    return {pid: status for pid, status in rows}


async def ensure_store_takes_orders(session: AsyncSession, profile_id: uuid.UUID) -> None:
    """`409 store_paused` / `409 store_closed` for this store (placing an order)."""
    status = await session.scalar(
        select(StoreDetails.status).where(StoreDetails.profile_id == profile_id)
    )
    check_takes_orders(status)


async def ensure_product_store_takes_orders(session: AsyncSession, product_id: uuid.UUID) -> None:
    """The same, from a product (adding it to the basket): only a published product counts, a
    draft or a removed one answers `404 product_not_found` in the caller as it always did."""
    status = await session.scalar(
        select(StoreDetails.status)
        .join(Product, Product.profile_id == StoreDetails.profile_id)
        .where(
            Product.id == product_id,
            Product.status == "published",
            Product.removed_at.is_(None),
        )
    )
    check_takes_orders(status)


async def takes_public_questions(session: AsyncSession, profile_id: uuid.UUID) -> bool:
    """Anyone may ask a question under this store's products (the owner's switch; on by default)."""
    value = await session.scalar(
        select(StoreDetails.public_questions).where(StoreDetails.profile_id == profile_id)
    )
    return True if value is None else bool(value)
