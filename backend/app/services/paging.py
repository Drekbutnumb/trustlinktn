"""Keyset paging for growing lists shown newest first (notifications, store ratings).

The cursor is opaque to the app: the (created_at, id) of the last item of a page.
Pass `next_cursor` back as `?cursor=`; null = no more items. A damaged cursor is a
422 `invalid_cursor`. Stable when new items arrive (no skipped or repeated items).
"""

import base64
import binascii
import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Any, Protocol

from sqlalchemy import tuple_
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import ValidationFailedError


class _Row(Protocol):
    id: uuid.UUID
    created_at: datetime


def encode_cursor(created_at: datetime, row_id: uuid.UUID) -> str:
    raw = f"{created_at.isoformat()}|{row_id}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> tuple[datetime, uuid.UUID] | None:
    """(created_at, id) of the last item already shown; None without a cursor."""
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        when, _, row_id = raw.partition("|")
        at = datetime.fromisoformat(when)
        if at.tzinfo is None:
            raise ValueError("naive time")
        return at, uuid.UUID(row_id)
    except (ValueError, UnicodeDecodeError, binascii.Error) as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc


def older_than(
    created_col: Any, id_col: Any, cursor: tuple[datetime, uuid.UUID]
) -> ColumnElement[bool]:
    """Rows after the cursor in (created_at desc, id desc) order."""
    return tuple_(created_col, id_col) < tuple_(*cursor)


def cut[T: _Row](rows: Sequence[T], limit: int) -> tuple[list[T], str | None]:
    """rows were fetched with limit + 1: the page and the cursor of the next one."""
    page = list(rows[:limit])
    if len(rows) <= limit or not page:
        return page, None
    last = page[-1]
    return page, encode_cursor(last.created_at, last.id)
