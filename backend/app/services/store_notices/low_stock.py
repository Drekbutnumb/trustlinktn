"""The notice "a product is nearly out of stock" (`product.low_stock`, the switch "Stock bas").

The rule is the morning summary's (store_settings/summary.py): a cell of a published product with
`product_low_stock` or fewer left, but not none ("plus que 2"). The owner is told when a cell
**crosses** into that band: it had more, it now has that much or less, and still some. A cell that
reaches 0 is a "sold out" event instead (catalogue/common.log_stock_crossing); a cell already in
the band that loses one more tells nobody again; a refill above the band followed by a new drop is
a new crossing.

Whoever changes a cell's stock (the store's grid, the stock tab, an order, an order given back)
calls `catalogue.common.log_stock_crossing`, which writes the outbox row `product.low_stock_check`
for every drop that keeps some stock; this handler decides with the setting of the moment, and
checks the cell again (an order cancelled meanwhile, a refill: nobody is told).
"""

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
    """Did a cell go from above the band into it, keeping some stock?"""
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
    """The check's handler: tells the store's owner when the cell crossed into the band and is
    still in it. True when told."""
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
