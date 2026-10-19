import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product, ProductVariant
from app.services.inbox import notify_user
from app.services.settings import get_setting
from app.services.store_notices.common import verified_owner

KIND = "product.low_stock"
CHECK_JOB = "product.low_stock_check"


def crossed(old: int, new: int, low: int) -> bool:
    return old > low >= new > 0


async def notify_low_stock(
    session: AsyncSession,
    product_id: uuid.UUID,
    options: dict[str, Any] | None,
    old: int,
    new: int,
    *,
    now: datetime | None = None,
) -> bool:
    low = int(await get_setting(session, "product_low_stock"))
    if not crossed(old, new, low):
        return False
    product = await session.get(Product, product_id)
    if product is None or product.status != "published" or product.removed_at is not None:
        return False
    wanted = {str(k): str(v) for k, v in (options or {}).items()}
    cells = await session.scalars(
        select(ProductVariant).where(
            ProductVariant.product_id == product_id, ProductVariant.removed_at.is_(None)
        )
    )
    cell = next((c for c in cells if dict(c.options or {}) == wanted), None)
    if cell is None or not 0 < cell.stock <= low:
        return False
    owner = await verified_owner(session, product.profile_id, now or datetime.now(UTC))
    if owner is None:
        return False
    await notify_user(
        session,
        owner,
        KIND,
        {"product_id": str(product_id), "options": wanted, "left": int(cell.stock)},
    )
    return True
