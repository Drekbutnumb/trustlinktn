import uuid
from decimal import Decimal, InvalidOperation

from app.services import outbox

FUNCTIONS: list = []
CRONS: list = []


@outbox.track_failures
async def market_close_check_job(ctx: dict, product_id: str, before: str | None = None) -> int:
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
    from app.services.store_market.close_alert import notify_close_cheaper

    async with ctx["session_factory"]() as session:
        told = await notify_close_cheaper(
            session, uuid.UUID(user_id), uuid.UUID(product_id), uuid.UUID(close_product_id)
        )
        await session.commit()
        return told


FUNCTIONS += [market_close_check_job, market_close_cheaper_job]
