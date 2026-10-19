import logging
import uuid

from arq import cron

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.services import outbox

logger = logging.getLogger(__name__)

FUNCTIONS: list = []
CRONS: list = []


@outbox.track_failures
async def build_data_export_job(ctx: dict, export_id: str) -> str:
    from app.services.account_data.export import ExportService

    export_uuid = uuid.UUID(export_id)
    async with ctx["session_factory"]() as session:
        service = ExportService(session, get_crypto())
        try:
            result = await service.build(export_uuid, ctx["s3"], ctx["bucket"])
            await session.commit()
            return result
        except Exception as exc:
            logger.exception("data export %s failed", export_id)
            await session.rollback()
            await service.mark_failed(export_uuid, repr(exc))
            await session.commit()
            return "failed"


FUNCTIONS.append(build_data_export_job)


async def expire_data_exports(ctx: dict) -> int:
    from app.services.account_data.export import ExportService

    async with ctx["session_factory"]() as session:
        done = await ExportService(session, get_crypto()).expire_old(ctx["s3"], ctx["bucket"])
        await session.commit()
        return done


async def finish_account_deletions(ctx: dict) -> int:
    from app.services.account_data.deletion import DeletionService

    async with ctx["session_factory"]() as session:
        deleted = await DeletionService(
            session, ctx.get("redis"), get_crypto(), get_settings()
        ).finish_due(ctx["s3"], ctx["bucket"])
        await session.commit()
        return deleted


CRONS += [
    cron(expire_data_exports, minute={20}),
    cron(finish_account_deletions, hour={3}, minute={30}),
]
