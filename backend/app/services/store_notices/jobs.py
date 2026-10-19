import uuid
from typing import Any

from arq import cron

from app.services import outbox

FUNCTIONS: list = []
CRONS: list = []


@outbox.track_failures
async def product_low_stock_check_job(
    ctx: dict, product_id: str, old: int, new: int, options: dict[str, Any] | None = None
) -> bool:
    from app.services.store_notices.low_stock import notify_low_stock

    async with ctx["session_factory"]() as session:
        told = await notify_low_stock(session, uuid.UUID(product_id), options, int(old), int(new))
        await session.commit()
        return told


@outbox.track_failures
async def store_cash_waiting_job(
    ctx: dict, user_id: str, profile_id: str, order_ids: list[str]
) -> bool:
    from app.services.store_notices.cash import notify_cash_waiting

    async with ctx["session_factory"]() as session:
        told = await notify_cash_waiting(
            session, uuid.UUID(user_id), uuid.UUID(profile_id), list(order_ids)
        )
        await session.commit()
        return told


@outbox.track_failures
async def store_verification_notice_job(
    ctx: dict, period_id: str, stage: str, valid_until: str
) -> bool:
    from app.services.store_notices.verification import notify_verification

    async with ctx["session_factory"]() as session:
        told = await notify_verification(session, uuid.UUID(period_id), stage, valid_until)
        await session.commit()
        return told


FUNCTIONS += [product_low_stock_check_job, store_cash_waiting_job, store_verification_notice_job]


async def store_notices_check(ctx: dict) -> int:
    from app.services.store_notices.cash import queue_cash_waiting
    from app.services.store_notices.verification import queue_verification_notices

    async with ctx["session_factory"]() as session:
        written = await queue_cash_waiting(session)
        written += await queue_verification_notices(session)
        await session.commit()
        return written


CRONS.append(cron(store_notices_check, minute={25}, run_at_startup=False))
