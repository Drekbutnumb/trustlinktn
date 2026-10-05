"""What every part of "Mes données" shares: the context a part reads from, the row cap, the JSON
form of a value and the store lines (a store's public name).

A part is a function `async def files(ctx) -> dict[str, Any]` that returns file names (without the
folder) and what goes in each JSON file. Hard rules for every part: only what she gave or what
happened to her; never another person's phone or address, never the reporter of a claim against
her, never another person's original evidence; secrets (tokens, hashes, keys) never.
"""

import json
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.users import User
from app.services.market_orders.common import StoreLine, store_lines

FORMAT_VERSION = 1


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


@dataclass
class ExportContext:
    s: AsyncSession
    crypto: IdentifierCrypto
    user: User
    rows_max: int
    cut: list[str] = field(default_factory=list)  # files that were cut at `rows_max` rows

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
