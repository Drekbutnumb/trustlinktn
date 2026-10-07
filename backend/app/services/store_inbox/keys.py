"""The key of an inbox thread: its source and the id there (`conversation:<id>`, `comment:<id>`,
`review:<id>`). A key that is not one, or that points at nothing of this store, is the same `404
thread_not_found`."""

import uuid
from typing import Literal

from app.core.errors import NotFoundError

Source = Literal["conversation", "comment", "review"]
SOURCES: tuple[Source, ...] = ("conversation", "comment", "review")


def make(source: Source, ref_id: uuid.UUID) -> str:
    return f"{source}:{ref_id}"


def not_found() -> NotFoundError:
    return NotFoundError("thread not found", code="thread_not_found")


def parse(key: str) -> tuple[Source, uuid.UUID]:
    source, _, raw = key.partition(":")
    if source not in SOURCES:
        raise not_found()
    try:
        return source, uuid.UUID(raw)  # type: ignore[return-value]
    except ValueError:
        raise not_found() from None
