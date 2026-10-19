import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.saved import SavedDetail


async def fresh(
    session: AsyncSession,
    user_id: uuid.UUID,
    type_: str,
    target_id: uuid.UUID,
    saved_at: datetime,
) -> SavedDetail:
    row = await session.scalar(
        select(SavedDetail).where(
            SavedDetail.user_id == user_id,
            SavedDetail.target_type == type_,
            SavedDetail.target_id == target_id,
        )
    )
    if row is None:
        row = SavedDetail(user_id=user_id, target_type=type_, target_id=target_id)
        session.add(row)
    elif row.created_at < saved_at:
        _reset(row)
    return row


def _reset(row: SavedDetail) -> None:
    row.list_id = row.note = row.price_at_save = row.seen_at = None
    row.alert_price = False
    row.created_at = func.now()  # type: ignore[assignment]  # a new save: the row starts again


async def record_price_at_save(
    session: AsyncSession, user_id: uuid.UUID, product_id: uuid.UUID, price: Decimal | None
) -> None:
    row = await session.scalar(
        select(SavedDetail).where(
            SavedDetail.user_id == user_id,
            SavedDetail.target_type == "product",
            SavedDetail.target_id == product_id,
        )
    )
    if row is None:
        session.add(
            SavedDetail(
                user_id=user_id, target_type="product", target_id=product_id, price_at_save=price
            )
        )
        return
    _reset(row)
    row.price_at_save = price
