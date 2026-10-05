"""Worker functions of the saved page's alerts (added to WorkerSettings)."""

import uuid

from arq import cron

from app.services import outbox

FUNCTIONS: list = []
CRONS: list = []


@outbox.track_failures
async def saved_price_drop_job(
    ctx: dict, user_id: str, product_id: str, drop: str | None = None
) -> bool:
    """A saved product dropped under its saved price: tell her once (`saved.price_drop`)."""
    from app.services.saved_alerts.price_alerts import notify_price_drop

    async with ctx["session_factory"]() as session:
        told = await notify_price_drop(session, uuid.UUID(user_id), uuid.UUID(product_id), drop)
        await session.commit()
        return told


@outbox.track_failures
async def saved_search_new_job(ctx: dict, user_id: str, search_id: str, new_results: int) -> bool:
    """A saved search has new results: tell her (`saved.search_new`)."""
    from app.services.saved_alerts.search_alerts import notify_search_new

    async with ctx["session_factory"]() as session:
        told = await notify_search_new(
            session, uuid.UUID(user_id), uuid.UUID(search_id), new_results
        )
        await session.commit()
        return told


@outbox.track_failures
async def saved_price_check_job(ctx: dict, product_id: str) -> int:
    """A price went down or a promotion started on a product: write the drops of the readers who
    saved it with a price alert, now (the daily run would find them too, only later)."""
    from app.services.saved_alerts.price_alerts import queue_price_drops

    async with ctx["session_factory"]() as session:
        written = await queue_price_drops(session, [uuid.UUID(product_id)])
        await session.commit()
        return written


FUNCTIONS += [saved_price_drop_job, saved_search_new_job, saved_price_check_job]


async def saved_alerts_daily(ctx: dict) -> int:
    """Every morning: the price drops and the new results nobody was told of yet."""
    from app.services.saved_alerts.daily import run_saved_alerts

    async with ctx["session_factory"]() as session:
        done = await run_saved_alerts(session)
        await session.commit()
        return sum(done.values())


CRONS.append(cron(saved_alerts_daily, hour={9}, minute={15}))
