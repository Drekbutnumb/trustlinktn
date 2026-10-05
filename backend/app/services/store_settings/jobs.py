"""Worker functions of a store's settings (added to WorkerSettings): the morning summary."""

from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def store_daily_summary(ctx: dict) -> int:
    """Every hour at :05: at `store_daily_summary_hour` (Tunis time, 8 by default) each open or
    paused store that kept the summary on tells its owner `store.daily_summary` when something
    waits (orders to confirm, questions without an answer, products nearly out of stock). The
    other hours do nothing; the same day twice tells nobody again."""
    from app.services.store_settings.summary import run_daily_summary

    async with ctx["session_factory"]() as session:
        told = await run_daily_summary(session)
        await session.commit()
        return told


CRONS.append(cron(store_daily_summary, minute={5}, run_at_startup=False))
