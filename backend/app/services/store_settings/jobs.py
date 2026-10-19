from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def store_daily_summary(ctx: dict) -> int:
    from app.services.store_settings.summary import run_daily_summary

    async with ctx["session_factory"]() as session:
        told = await run_daily_summary(session)
        await session.commit()
        return told


CRONS.append(cron(store_daily_summary, minute={5}, run_at_startup=False))


async def store_holidays(ctx: dict) -> int:
    from app.services.store_settings.holidays import run_holidays

    async with ctx["session_factory"]() as session:
        paused, reopened = await run_holidays(session)
        await session.commit()
        return paused + reopened


CRONS.append(cron(store_holidays, minute={1, 16, 31, 46}, run_at_startup=False))
