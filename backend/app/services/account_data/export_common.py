import json
import mimetypes
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Evidence
from app.models.users import User
from app.services.market_orders.common import StoreLine, store_lines

FORMAT_VERSION = 1
FILES_DIR = "files"
EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "application/pdf": ".pdf",
}


def json_default(value: Any) -> Any:
    if isinstance(value, datetime | date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, set | frozenset):
        return sorted(value, key=str)
    raise TypeError(f"not JSON: {type(value).__name__}")


def dump_json(data: Any) -> bytes:
    return json.dumps(data, ensure_ascii=False, indent=2, default=json_default).encode()


def file_name(evidence_id: uuid.UUID, mime: str) -> str:
    ext = EXTENSIONS.get(mime) or mimetypes.guess_extension(mime or "") or ".bin"
    return f"{FILES_DIR}/{evidence_id}{ext}"


@dataclass
class AttachedFile:
    storage_key: str
    size_bytes: int
    name: str
    entry: dict[str, Any]


@dataclass
class ExportContext:
    s: AsyncSession
    crypto: IdentifierCrypto
    user: User
    rows_max: int
    cut: list[str] = field(default_factory=list)
    attached: dict[uuid.UUID, AttachedFile] = field(default_factory=dict)

    def own_file(self, ev: Evidence) -> dict[str, Any]:
        line: dict[str, Any] = {
            "id": ev.id,
            "kind": ev.kind_code,
            "mime": ev.mime,
            "size_bytes": ev.size_bytes,
            "uploaded_at": ev.uploaded_at or ev.created_at,
            "file": None,
        }
        if ev.uploader_user_id == self.user.id and ev.status == "uploaded":
            name = file_name(ev.id, ev.mime)
            line["file"] = name
            self.attached[ev.id] = AttachedFile(ev.storage_key, ev.size_bytes, name, line)
        return line

    async def rows(self, name: str, stmt: Select) -> list[Any]:
        found = list((await self.s.execute(stmt.limit(self.rows_max + 1))).all())
        if len(found) > self.rows_max:
            self.cut.append(name)
            found = found[: self.rows_max]
        return found

    async def entities(self, name: str, stmt: Select) -> list[Any]:
        return [row[0] for row in await self.rows(name, stmt)]

    async def stores(self, profile_ids: list[uuid.UUID]) -> dict[uuid.UUID, StoreLine]:
        return await store_lines(self.s, profile_ids)


def store_out(line: StoreLine | None) -> dict[str, Any] | None:
    return None if line is None else {"name": line.name, "slug": line.slug}
