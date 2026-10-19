from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def lookalike_weekly_notices(ctx: dict) -> int:
    from app.services.lookalike.notices import run_lookalike_notices

    async with ctx["session_factory"]() as session:
        told = await run_lookalike_notices(session)
        await session.commit()
        return told


CRONS.append(cron(lookalike_weekly_notices, minute={45}, run_at_startup=False))
