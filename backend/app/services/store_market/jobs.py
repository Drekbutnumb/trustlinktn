"""Worker functions of a store's market tab (added to WorkerSettings)."""

import uuid
from decimal import Decimal, InvalidOperation

from app.services import outbox

FUNCTIONS: list = []
CRONS: list = []


@outbox.track_failures
async def market_close_check_job(ctx: dict, product_id: str, before: str | None = None) -> int:
    """A price moved on a product: write the rows of the owners whose product it just went under
    (`market.close_cheaper`), once per pair and day."""
    from app.services.store_market.close_alert import queue_close_cheaper

    try:
        was = Decimal(before) if before else None
    except InvalidOperation:
        was = None
    async with ctx["session_factory"]() as session:
        written = await queue_close_cheaper(session, uuid.UUID(product_id), was)
        await session.commit()
        return written


@outbox.track_failures
async def market_close_cheaper_job(
    ctx: dict, user_id: str, product_id: str, close_product_id: str
) -> bool:
    """A close product went under one of mine: tell the owner (`market.close_cheaper`) if it still
    holds. The job can run twice: the row is written once, the owner is told once."""
    from app.services.store_market.close_alert import notify_close_cheaper

    async with ctx["session_factory"]() as session:
        told = await notify_close_cheaper(
            session, uuid.UUID(user_id), uuid.UUID(product_id), uuid.UUID(close_product_id)
        )
        await session.commit()
        return told


FUNCTIONS += [market_close_check_job, market_close_cheaper_job]
