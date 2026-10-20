from arq import cron

from app.services.ops import client_errors

FUNCTIONS: list = []
CRONS: list = []


async def prune_client_errors(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        removed = await client_errors.prune(session)
        await session.commit()
        return removed


CRONS += [cron(prune_client_errors, hour={4}, minute={15})]
