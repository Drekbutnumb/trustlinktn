"""What every part of "Mes données" shares: the context a part reads from, the row cap, the JSON
form of a value and the store lines (a store's public name).

A part is a function `async def files(ctx) -> dict[str, Any]` that returns file names (without the
folder) and what goes in each JSON file. Hard rules for every part: only what she gave or what
happened to her; never another person's phone or address, never the reporter of a claim against
her, never another person's original evidence; secrets (tokens, hashes, keys) never.
"""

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
FILES_DIR = "files"  # the original files of her own evidence, in the zip
EXTENSIONS = {  # the common types; anything else goes by `mimetypes`, else `.bin`
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "application/pdf": ".pdf",
}


def json_default(value: Any) -> Any:
    """The JSON form of the values the tables hold."""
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
    """Where a file of her own evidence sits in the zip: `files/<evidence id><extension>`."""
    ext = EXTENSIONS.get(mime) or mimetypes.guess_extension(mime or "") or ".bin"
    return f"{FILES_DIR}/{evidence_id}{ext}"


@dataclass
class AttachedFile:
    """An original file of hers that goes in the zip, and the JSON line that lists it (the zip
    builder sets the line's `file` back to null when the file cannot be read)."""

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
    cut: list[str] = field(default_factory=list)  # files that were cut at `rows_max` rows
    # The evidence she uploaded herself that the parts listed: the files that go in the zip.
    attached: dict[uuid.UUID, AttachedFile] = field(default_factory=dict)

    def own_file(self, ev: Evidence) -> dict[str, Any]:
        """The JSON line of one file of evidence (id, kind, type, size, date, and `file`: where its
        original sits in the zip). Only what she uploaded herself is given back: another person's
        file is listed without a `file` and never goes in the zip; a masked copy never does."""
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
        """The rows of a query, at most `rows_max` (the manifest says when a file was cut).
        Returns `Row`s (`.scalars()` is the caller's choice: pass a select of entities and use
        `rows_of`)."""
        found = list((await self.s.execute(stmt.limit(self.rows_max + 1))).all())
        if len(found) > self.rows_max:
            self.cut.append(name)
            found = found[: self.rows_max]
        return found

    async def entities(self, name: str, stmt: Select) -> list[Any]:
        """Like `rows`, for a select of one entity: the entities themselves."""
        return [row[0] for row in await self.rows(name, stmt)]

    async def stores(self, profile_ids: list[uuid.UUID]) -> dict[uuid.UUID, StoreLine]:
        """The stores' public lines (name, page)."""
        return await store_lines(self.s, profile_ids)


def store_out(line: StoreLine | None) -> dict[str, Any] | None:
    """A store as it is shown to everyone: its public name and page, nothing more."""
    return None if line is None else {"name": line.name, "slug": line.slug}
