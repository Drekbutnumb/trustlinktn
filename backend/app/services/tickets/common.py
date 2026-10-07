"""What the ticket services share: errors, the lookup names, the text guard, the proof names."""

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

# Audit entries written here (target_type "ticket", target_id the ticket's id):
#   ticket.status          the status moved (detail: from, to, note: a moderator's words, or code: a
#                          note the platform wrote itself, see SYSTEM_NOTES)
#   ticket.answered        the platform wrote in the thread
#   ticket.assigned        a moderator took the ticket, or gave it away (detail: assignee)
#   ticket.conversation_read  staff read a conversation through a ticket about one of its messages
# and, on the message itself (target_type "conversation_message"): `message.removed` (the reason).
AUDIT_STATUS = "ticket.status"
AUDIT_ANSWERED = "ticket.answered"
AUDIT_ASSIGNED = "ticket.assigned"
AUDIT_CONVERSATION_READ = "ticket.conversation_read"
AUDIT_MESSAGE_REMOVED = "message.removed"

# Inbox kinds written here (payloads: ids and codes only):
#   ticket.answered   the platform answered your ticket (ticket_id)
#   ticket.status     the status of your ticket moved (ticket_id, status)
KIND_ANSWERED = "ticket.answered"
KIND_STATUS = "ticket.status"

RECEIVED = "received"
IN_PROGRESS = "in_progress"

# Notes the platform writes itself on a status step: a code in the audit entry (`code`), worded by
# the screens; the API also sends this English default as the step's `note` (older clients read
# it). An older entry kept the English words in `note`: they read back as the code.
NOTE_FIRST_ANSWER = "first_answer"  # the first answer moved "received" to "in progress"
SYSTEM_NOTES = {NOTE_FIRST_ANSWER: "first answer"}


class TicketNotFoundError(NotFoundError):
    """404: not yours (or not there): the same answer, so ticket ids reveal nothing."""

    def __init__(self) -> None:
        super().__init__("ticket not found")


class TicketHandledError(AppError):
    """409 ticket_handled: the platform handled it, the author can no longer write in it."""

    status_code = 409
    code = "ticket_handled"


def step_note(detail: dict[str, Any] | None) -> tuple[str | None, str | None]:
    """(note, code) of a status step's audit entry: a moderator's words (no code), or the code of
    a note the platform wrote itself with its English default."""
    d = detail or {}
    note, code = d.get("note"), d.get("code")
    if code is None:  # an older entry: the English words only
        code = next((c for c, words in SYSTEM_NOTES.items() if words == note), None)
    return (SYSTEM_NOTES.get(code, note) if code else note), code


def names(row: Any) -> NamesOut:
    """A lookup row (`name_fr`, `name_ar`, `name_en`) in the three languages."""
    return NamesOut(fr=row.name_fr, ar=row.name_ar, en=row.name_en)


async def status_rows(session: AsyncSession) -> dict[str, TicketStatus]:
    """Every status by code (a handful of rows), active or not: a ticket may hold an old one."""
    return {s.code: s for s in await session.scalars(select(TicketStatus))}


async def get_ticket(session: AsyncSession, ticket_id: uuid.UUID, *, lock: bool = False) -> Ticket:
    stmt = select(Ticket).where(Ticket.id == ticket_id)
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    ticket = await session.scalar(stmt)
    if ticket is None:
        raise TicketNotFoundError()
    return ticket


# ---------- the text guard ----------


def clean(text: str) -> str:
    """Trimmed, without NUL bytes (they break the database)."""
    return text.replace(chr(0), "").strip()


async def refuse_label_words(session: AsyncSession, text: str, field: str) -> None:
    """The community's label rule (hard rule: facts, never labels): 422 with the same envelope as a
    post (`accusation_not_allowed`, `suggest: file_claim`). A phone number is allowed here: only
    staff reads a ticket."""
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
    """The text of a ticket or of a follow-up, cleaned: not empty, not too short (`min_key`: the
    setting holding the minimum), not too long, without label words."""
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


# ---------- proofs ----------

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
    """A name for a proof file (the upload keeps none): "chat_screenshot-1.jpg"."""
    return f"{kind}-{position}.{_EXTENSIONS.get(mime, 'bin')}"
