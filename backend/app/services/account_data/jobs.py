"""Worker functions of "Mes données" and the account deletion (added to WorkerSettings).

- `build_data_export_job` (outbox "account.data_export"): builds one copy of her data.
- `expire_data_exports` (hourly, minute 20): deletes the files of the copies past their date.
- `finish_account_deletions` (daily, 03:30): deletes the accounts whose date has come.
"""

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
    """Builds the zip of one export and tells her. A copy that cannot be built is marked
    "failed" (she may ask again at once) and logged: it is not retried blindly."""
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
    """Hourly: the copies past `data_export_ttl_hours` lose their file (status "expired")."""
    from app.services.account_data.export import ExportService

    async with ctx["session_factory"]() as session:
        done = await ExportService(session, get_crypto()).expire_old(ctx["s3"], ctx["bucket"])
        await session.commit()
        return done


async def finish_account_deletions(ctx: dict) -> int:
    """Every night: the accounts whose 14 days are over are deleted (account_data/deletion.py)."""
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
