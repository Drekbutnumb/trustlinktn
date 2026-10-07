"""Settings > Confidentialité > "Mes données" (ACC-7): one copy of what TrustLinkTN keeps on her.

1. `POST /me/data-export` writes a `data_exports` row ("queued") and an outbox job in one
   transaction; one export per `data_export_every_hours`.
2. The worker (`build`) reads her account, her disputes, her orders, her words and her saved
   things (one module per family: `export_account`, `export_disputes`, `export_market`,
   `export_social`, `export_files`), puts them as JSON files in ONE zip in the evidence bucket
   (`exports/<user>/<export>.zip`), with the original files of the evidence she uploaded herself
   under `files/` (up to `data_export_files_max_mb` in all: above it, the lists only, and the
   manifest says so), and tells her (`account.data_export_ready`, a bell row).
3. `GET /me/data-export` gives the latest export and, while it is ready, a presigned link that
   lives `data_export_link_minutes`.
4. A job deletes the file `data_export_ttl_hours` after it was made (status "expired").

What is never in it: another person's phone or address, the reporter of a claim against her,
another person's evidence (her own uploads are hers), a masked copy, a token, a hash, a key. See
`export_common`.
"""

import asyncio
import io
import logging
import uuid
import zipfile
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto, get_crypto
from app.models.system import OutboxJob
from app.models.users import DataExport, User
from app.services.account_data import (
    export_account,
    export_disputes,
    export_files,
    export_market,
    export_social,
)
from app.services.account_data.events import JOB_TYPE
from app.services.account_data.export_common import (
    FILES_DIR,
    FORMAT_VERSION,
    AttachedFile,
    ExportContext,
    dump_json,
)
from app.services.audit import audit
from app.services.claims import ConflictError
from app.services.inbox import notify_user
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

# The parts of the zip, in order: adding a family of files is adding a module here.
# The files part comes last: it lists what the others did not.
PARTS = (export_account, export_disputes, export_market, export_social, export_files)
KIND_READY = "account.data_export_ready"  # bell: her copy is ready (payload export_id, expires_at)
COUNTED_STATUSES = ("queued", "ready", "expired")  # a failed one never blocks the next ask


class ExportTooSoonError(ConflictError):
    code = "export_too_soon"

    def __init__(self, next_at: datetime):
        super().__init__("you asked for a copy of your data recently: try again later")
        self.extra = {"next_at": next_at.isoformat()}


def object_key(user_id: uuid.UUID, export_id: uuid.UUID) -> str:
    return f"exports/{user_id}/{export_id}.zip"


def shown_status(row: DataExport, now: datetime | None = None) -> str:
    """The status as she reads it: a ready copy past its date is "expired" even before the
    cleanup job ran."""
    now = now or datetime.now(UTC)
    if row.status == "ready" and row.expires_at is not None and row.expires_at <= now:
        return "expired"
    return row.status


class ExportService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto | None = None):
        self.s = session
        self.crypto = crypto or get_crypto()
        # The originals `collect` decided to put in the zip (empty above the size cap).
        self.originals: list[AttachedFile] = []

    # ---------- asking and reading ----------

    async def latest(self, user: User) -> DataExport | None:
        return await self.s.scalar(
            select(DataExport)
            .where(DataExport.user_id == user.id)
            .order_by(DataExport.created_at.desc(), DataExport.id.desc())
            .limit(1)
        )

    async def request(self, user: User) -> DataExport:
        """Queues a copy (the caller commits). `409 export_too_soon {next_at}` when she asked for
        one less than `data_export_every_hours` ago."""
        await self.s.execute(select(User.id).where(User.id == user.id).with_for_update())
        hours = int(await get_setting(self.s, "data_export_every_hours"))
        last = await self.s.scalar(
            select(DataExport.created_at)
            .where(DataExport.user_id == user.id, DataExport.status.in_(COUNTED_STATUSES))
            .order_by(DataExport.created_at.desc())
            .limit(1)
        )
        if last is not None and last + timedelta(hours=hours) > datetime.now(UTC):
            raise ExportTooSoonError(last + timedelta(hours=hours))
        row = DataExport(user_id=user.id, status="queued")
        self.s.add(row)
        await self.s.flush()
        await self.s.refresh(row)
        self.s.add(OutboxJob(job_type=JOB_TYPE, payload={"export_id": str(row.id)}))
        await self.s.flush()
        return row

    # ---------- the job ----------

    async def collect(self, user: User) -> tuple[dict[str, Any], dict[str, Any]]:
        """(the files, the manifest) of one account. The originals of her own evidence that go in
        the zip are kept in `self.originals` (none when they are over the size cap)."""
        ctx = ExportContext(
            s=self.s,
            crypto=self.crypto,
            user=user,
            rows_max=int(await get_setting(self.s, "data_export_rows_max")),
        )
        files: dict[str, Any] = {}
        for part in PARTS:
            files.update(await part.files(ctx))
        cap_mb = int(await get_setting(self.s, "data_export_files_max_mb"))
        total = sum(a.size_bytes for a in ctx.attached.values())
        over = total > cap_mb * 1024 * 1024
        if over:  # the lists only: no line promises a file that is not there
            for a in ctx.attached.values():
                a.entry["file"] = None
        self.originals = [] if over else list(ctx.attached.values())
        manifest = {
            "format_version": FORMAT_VERSION,
            "generated_at": datetime.now(UTC),
            "nickname": user.nickname,
            "about": "A copy of what TrustLinkTN keeps on this account. Facts only. It holds "
            "nobody else's phone number or address, nobody who reported you, and no one else's "
            "evidence: the files in files/ are the ones you uploaded yourself.",
            "rows_max_per_file": ctx.rows_max,
            "cut_at_rows_max": sorted(set(ctx.cut)),
            "files": [
                {"name": name, "rows": len(data) if isinstance(data, list) else None}
                for name, data in sorted(files.items())
            ],
            # The originals of the evidence she uploaded herself. `omitted_over_cap`: the total
            # is over `max_mb`, so the zip holds the lists only (every `file` is null).
            "evidence_files": {
                "folder": FILES_DIR + "/",
                "count": len(ctx.attached),
                "bytes": total,
                "max_mb": cap_mb,
                "omitted_over_cap": over,
            },
        }
        return files, manifest

    @staticmethod
    def zip_bytes(
        files: dict[str, Any],
        manifest: dict[str, Any],
        originals: list[AttachedFile] | None = None,
        fetch: Callable[[str], bytes] | None = None,
    ) -> bytes:
        """The zip. `originals` are read one at a time with `fetch(storage key)` and stored as they
        are (pictures do not compress); one that cannot be read is left out and its line in the
        JSON says `file: null`, `unavailable: true`."""
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for item in originals or []:
                try:
                    data = fetch(item.storage_key) if fetch else b""
                except Exception:
                    logger.warning("data export: original %s could not be read", item.name)
                    item.entry["file"], item.entry["unavailable"] = None, True
                    continue
                zf.writestr(item.name, data, compress_type=zipfile.ZIP_STORED)
            zf.writestr("manifest.json", dump_json(manifest))
            for name, data in sorted(files.items()):
                zf.writestr(name, dump_json(data))
        return buf.getvalue()

    async def build(self, export_id: uuid.UUID, s3, bucket: str) -> str:
        """Builds one queued export (the worker job; the caller commits). `ready`, or `skipped`
        when it is not queued any more. A copy that cannot be built is the caller's to mark
        `failed` (`mark_failed`)."""
        row = await self.s.get(DataExport, export_id, with_for_update=True)
        if row is None or row.status != "queued":
            return "skipped"
        user = await self.s.get(User, row.user_id)
        if user is None or user.status == "deleted":
            row.status, row.error = "failed", "account_deleted"
            return "failed"
        files, manifest = await self.collect(user)

        def fetch(key: str) -> bytes:
            return s3.get_object(Bucket=bucket, Key=key)["Body"].read()

        # Reading the originals and zipping them is blocking work: off the event loop.
        data = await asyncio.to_thread(self.zip_bytes, files, manifest, self.originals, fetch)
        key = object_key(user.id, row.id)
        await asyncio.to_thread(
            s3.put_object, Bucket=bucket, Key=key, Body=data, ContentType="application/zip"
        )
        now = datetime.now(UTC)
        ttl = int(await get_setting(self.s, "data_export_ttl_hours"))
        row.status, row.ready_at, row.expires_at = "ready", now, now + timedelta(hours=ttl)
        row.object_key, row.size_bytes, row.error = key, len(data), None
        await notify_user(
            self.s,
            user.id,
            KIND_READY,
            {"export_id": str(row.id), "expires_at": row.expires_at.isoformat()},
        )
        audit(self.s, user.id, "account.data_export", "data_export", row.id, {"bytes": len(data)})
        await self.s.flush()
        return "ready"

    async def mark_failed(self, export_id: uuid.UUID, error: str) -> None:
        """After a rollback: the copy could not be built; she may ask again at once."""
        row = await self.s.get(DataExport, export_id, populate_existing=True)
        if row is not None and row.status == "queued":
            row.status, row.error = "failed", error[:200]
            await self.s.flush()

    # ---------- the cleanup ----------

    async def expire_old(self, s3, bucket: str, now: datetime | None = None) -> int:
        """Deletes the files of the copies past their date and marks them "expired" (the caller
        commits). A file that cannot be deleted now stays "ready" and is tried again next time."""
        now = now or datetime.now(UTC)
        rows = list(
            await self.s.scalars(
                select(DataExport)
                .where(DataExport.status == "ready", DataExport.expires_at <= now)
                .with_for_update(skip_locked=True)
            )
        )
        done = 0
        for row in rows:
            if await self._delete_file(s3, bucket, row):
                row.status = "expired"
                done += 1
        await self.s.flush()
        return done

    async def drop_files_of(self, user_id: uuid.UUID, s3, bucket: str) -> int:
        """The account is deleted: her copies go too (the caller commits)."""
        rows = list(
            await self.s.scalars(
                select(DataExport).where(
                    DataExport.user_id == user_id, DataExport.status.in_(("queued", "ready"))
                )
            )
        )
        for row in rows:
            if await self._delete_file(s3, bucket, row):
                row.status = "expired"
        await self.s.flush()
        return len(rows)

    @staticmethod
    async def _delete_file(s3, bucket: str, row: DataExport) -> bool:
        if row.object_key:
            try:
                await asyncio.to_thread(s3.delete_object, Bucket=bucket, Key=row.object_key)
            except Exception:
                logger.exception("could not delete the data export file %s", row.object_key)
                return False
            row.object_key = None
        return True
