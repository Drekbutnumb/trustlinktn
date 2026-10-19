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
    if status == PAUSED:
        raise StorePausedError
    if status == CLOSED:
        raise StoreClosedError


async def store_states(
    session: AsyncSession, profile_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, str]:
    ids = list(dict.fromkeys(profile_ids))
    if not ids:
        return {}
    rows = await session.execute(
        select(StoreDetails.profile_id, StoreDetails.status).where(StoreDetails.profile_id.in_(ids))
    )
    return {pid: status for pid, status in rows}


async def ensure_store_takes_orders(session: AsyncSession, profile_id: uuid.UUID) -> None:
    status = await session.scalar(
        select(StoreDetails.status).where(StoreDetails.profile_id == profile_id)
    )
    check_takes_orders(status)


async def ensure_product_store_takes_orders(session: AsyncSession, product_id: uuid.UUID) -> None:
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
    value = await session.scalar(
        select(StoreDetails.public_questions).where(StoreDetails.profile_id == profile_id)
    )
    return True if value is None else bool(value)
