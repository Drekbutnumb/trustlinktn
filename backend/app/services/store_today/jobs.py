from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def store_weekly_summary(ctx: dict) -> int:
    from app.services.store_today.weekly import run_weekly_summary

    async with ctx["session_factory"]() as session:
        told = await run_weekly_summary(session)
        await session.commit()
        return told


CRONS.append(cron(store_weekly_summary, minute={35}, run_at_startup=False))
