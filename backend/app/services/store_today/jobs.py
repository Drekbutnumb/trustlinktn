"""Worker functions of a store's "Aujourd'hui" (added to WorkerSettings): the Monday summary."""

from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def store_weekly_summary(ctx: dict) -> int:
    """Every hour at :35: on Monday at `store_weekly_summary_hour` (Tunis time, 9 by default) each
    open or paused store that kept the summary on tells its owner `store.weekly_summary` about the
    week that just ended. Other hours and days do nothing; the same week twice tells nobody
    again."""
    from app.services.store_today.weekly import run_weekly_summary

    async with ctx["session_factory"]() as session:
        told = await run_weekly_summary(session)
        await session.commit()
        return told


CRONS.append(cron(store_weekly_summary, minute={35}, run_at_startup=False))
