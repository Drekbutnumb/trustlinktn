from arq import cron
from sqlalchemy import select

from app.core.tz import tunis_today
from app.models.system import OutboxJob
from app.services import outbox

FUNCTIONS: list = []
CRONS: list = []

JOB_TYPE = "buyer_checks.scan"


async def queue_daily_scan(session) -> bool:
    day = tunis_today().isoformat()
    exists = await session.scalar(
        select(OutboxJob.id).where(
            OutboxJob.job_type == JOB_TYPE, OutboxJob.payload["day"].astext == day
        )
    )
    if exists is not None:
        return False
    session.add(OutboxJob(job_type=JOB_TYPE, payload={"day": day}))
    await session.flush()
    return True


@outbox.track_failures
async def buyer_checks_scan_job(ctx: dict, day: str) -> int:
    from app.services.buyer_reports.flags import scan

    async with ctx["session_factory"]() as session:
        created = await scan(session)
        await session.commit()
        return created


FUNCTIONS.append(buyer_checks_scan_job)


async def buyer_checks_nightly(ctx: dict) -> bool:
    async with ctx["session_factory"]() as session:
        queued = await queue_daily_scan(session)
        await session.commit()
        return queued


CRONS.append(cron(buyer_checks_nightly, hour={3}, minute={50}, run_at_startup=False))
