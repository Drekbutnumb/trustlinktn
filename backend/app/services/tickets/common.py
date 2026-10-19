import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ticket_schemas import NamesOut
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.messaging import Ticket, TicketStatus
from app.services.community.filters import (
    ACCUSATION_BLOCKED,
    ContentBlockedError,
    TextCheck,
    find_label_words,
)
from app.services.settings import get_setting

AUDIT_STATUS = "ticket.status"
AUDIT_ANSWERED = "ticket.answered"
AUDIT_ASSIGNED = "ticket.assigned"
AUDIT_CONVERSATION_READ = "ticket.conversation_read"
AUDIT_MESSAGE_REMOVED = "message.removed"

KIND_ANSWERED = "ticket.answered"
KIND_STATUS = "ticket.status"

RECEIVED = "received"
IN_PROGRESS = "in_progress"

NOTE_FIRST_ANSWER = "first_answer"
SYSTEM_NOTES = {NOTE_FIRST_ANSWER: "first answer"}


class TicketNotFoundError(NotFoundError):
    def __init__(self) -> None:
        super().__init__("ticket not found")


class TicketHandledError(AppError):
    status_code = 409
    code = "ticket_handled"


def step_note(detail: dict[str, Any] | None) -> tuple[str | None, str | None]:
    d = detail or {}
    note, code = d.get("note"), d.get("code")
    if code is None:
        code = next((c for c, words in SYSTEM_NOTES.items() if words == note), None)
    return (SYSTEM_NOTES.get(code, note) if code else note), code


def names(row: Any) -> NamesOut:
    return NamesOut(fr=row.name_fr, ar=row.name_ar, en=row.name_en)


async def status_rows(session: AsyncSession) -> dict[str, TicketStatus]:
    return {s.code: s for s in await session.scalars(select(TicketStatus))}


async def get_ticket(session: AsyncSession, ticket_id: uuid.UUID, *, lock: bool = False) -> Ticket:
    stmt = select(Ticket).where(Ticket.id == ticket_id)
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    ticket = await session.scalar(stmt)
    if ticket is None:
        raise TicketNotFoundError()
    return ticket


def clean(text: str) -> str:
    return text.replace(chr(0), "").strip()


async def refuse_label_words(session: AsyncSession, text: str, field: str) -> None:
    words = [str(w) for w in await get_setting(session, "label_words")]
    found = find_label_words(text, words)
    if not found:
        return
    check = TextCheck(
        blocked_code=ACCUSATION_BLOCKED,
        message=(
            f"Describe what happened (facts, dates, what you received) instead of labels like "
            f'"{found[0][0]}". If you were wronged, file a claim with evidence: the other side '
            "gets a fair chance to answer."
        ),
        label_words=list(dict.fromkeys(w for w, _, _ in found)),
        spans=[(s, e) for _, s, e in found],
        suggest="file_claim",
    )
    raise ContentBlockedError(check, field)


async def guard_text(
    session: AsyncSession, text: str, *, field: str = "body", min_key: str | None = None
) -> str:
    body = clean(text)
    minimum = int(await get_setting(session, min_key)) if min_key else 1
    maximum = int(await get_setting(session, "ticket_body_max_chars"))
    if len(body) < minimum:
        exc = ValidationFailedError(f"write at least {minimum} characters", code="body_too_short")
        exc.extra = {"field": field, "min": minimum}
        raise exc
    if len(body) > maximum:
        exc = ValidationFailedError(f"at most {maximum} characters", code="body_too_long")
        exc.extra = {"field": field, "max": maximum}
        raise exc
    await refuse_label_words(session, body, field)
    return body


_EXTENSIONS = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "application/pdf": "pdf",
}


def proof_name(kind: str, mime: str, position: int) -> str:
    return f"{kind}-{position}.{_EXTENSIONS.get(mime, 'bin')}"
