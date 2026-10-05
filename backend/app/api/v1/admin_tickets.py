"""The moderators' side of tickets (build map section 7b, TKT-1): the queue, one ticket in full,
answers, status, who has it, and removing a message of an order conversation (only through a ticket
about it). Moderators and admins only. Shapes: `ticket_schemas.py`. Logic:
`app/services/tickets/staff.py`.

A ticket in full shows the author to staff (nickname, never a phone number) and is never shown to
the reported side. Staff read a conversation only through a ticket about one of its messages, and
every such reading is audited.
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import AppSettings, DbSession, require_role
from app.api.v1.community_schemas import get_presenter
from app.api.v1.ticket_schemas import (
    MessageRemoveIn,
    MessageRemoveOut,
    StaffAnswerIn,
    StaffAssignIn,
    StaffAssignOut,
    StaffStatusIn,
    StaffStatusOut,
    StaffTicketOut,
    StaffTicketPage,
    TicketMessageOut,
)
from app.models.users import User
from app.services.community.present import Presenter
from app.services.redaction import RedactionService
from app.services.tickets.staff import PAGE_DEFAULT, PAGE_MAX, TicketStaff

router = APIRouter(prefix="/api/v1/admin", tags=["moderation: tickets"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Pres = Annotated[Presenter, Depends(get_presenter)]


def get_staff_tickets(
    request: Request, session: DbSession, settings: AppSettings, presenter: Pres
) -> TicketStaff:
    redaction = RedactionService(
        session, request.app.state.s3, request.app.state.s3_public, settings.s3_bucket_evidence
    )
    return TicketStaff(session, redaction, presenter)


Tickets = Annotated[TicketStaff, Depends(get_staff_tickets)]


@router.get("/tickets", response_model=StaffTicketPage, summary="The tickets queue")
async def list_tickets_for_staff(
    staff: Staff,
    svc: Tickets,
    status: Annotated[
        str | None,
        Query(max_length=32, description="a status code, or `open` (every status still open)"),
    ] = None,
    subject: Annotated[str | None, Query(max_length=32)] = None,
    assigned: Annotated[Literal["me", "none"] | None, Query()] = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=PAGE_MAX)] = PAGE_DEFAULT,
) -> StaffTicketPage:
    """Open tickets first, oldest first, then the handled ones. `due_at` = created +
    `ticket_answer_hours` (48); `overdue` = still open, no answer yet, past it. `counts` cover the
    whole queue, whatever the filters.

    Errors: `422 invalid_status`, `422 invalid_cursor`."""
    return await svc.queue(
        staff, status=status, subject=subject, assigned=assigned, cursor=cursor, limit=limit
    )


@router.get("/tickets/{ticket_id}", response_model=StaffTicketOut, summary="One ticket in full")
async def get_ticket_for_staff(
    ticket_id: uuid.UUID, staff: Staff, svc: Tickets, session: DbSession
) -> StaffTicketOut:
    """The author (nickname), the thing it is about with an app link, the proofs (originals as
    short-lived links: each opening is audited), the community report filed with it, the thread
    and the status history. For a ticket about a message, that conversation's stream: the only way
    staff reads one (audited).

    Errors: `404 not_found`, `403 conflict_of_interest` (you wrote the ticket, or you are a side of
    that conversation)."""
    out = await svc.detail(staff, ticket_id)
    await session.commit()
    return out


@router.post(
    "/tickets/{ticket_id}/messages",
    response_model=TicketMessageOut,
    status_code=201,
    summary="Answer a ticket",
)
async def answer_ticket_as_staff(
    ticket_id: uuid.UUID, body: StaffAnswerIn, staff: Staff, svc: Tickets, session: DbSession
) -> TicketMessageOut:
    """Writes in the ticket's thread and tells the author (`ticket.answered {ticket_id}`). A first
    answer moves "received" to "in progress".

    Errors: `404 not_found`, `403 conflict_of_interest`, `422 body_invalid`."""
    out = await svc.answer(staff, ticket_id, body.body)
    await session.commit()
    return out


@router.post(
    "/tickets/{ticket_id}/status", response_model=StaffStatusOut, summary="Change the status"
)
async def set_ticket_status_as_staff(
    ticket_id: uuid.UUID, body: StaffStatusIn, staff: Staff, svc: Tickets, session: DbSession
) -> StaffStatusOut:
    """Moves the ticket to a status of `GET /reference/tickets` and tells the author
    (`ticket.status {ticket_id, status}`); a status that is not open sets `handled_at`, an open one
    clears it. The same status again changes nothing (`changed: false`, nobody is told). The
    optional `note` stays in the history staff see.

    Errors: `404 not_found`, `403 conflict_of_interest`, `422 invalid_status`."""
    out = await svc.set_status(staff, ticket_id, body.status, body.note)
    await session.commit()
    return out


@router.post(
    "/tickets/{ticket_id}/assign", response_model=StaffAssignOut, summary="Take or hand over"
)
async def assign_ticket_as_staff(
    ticket_id: uuid.UUID,
    staff: Staff,
    svc: Tickets,
    session: DbSession,
    body: StaffAssignIn | None = None,
) -> StaffAssignOut:
    """No body (or `{}`): you take the ticket. `assignee_id`: another active moderator or admin.
    `release: true`: nobody has it any more.

    Errors: `404 not_found`, `403 conflict_of_interest`, `422 invalid_assignee`."""
    body = body or StaffAssignIn()
    out = await svc.assign(staff, ticket_id, body.assignee_id, body.release)
    await session.commit()
    return out


@router.post(
    "/conversations/messages/{message_id}/remove",
    response_model=MessageRemoveOut,
    summary="Remove a message of an order conversation",
)
async def remove_conversation_message_as_staff(
    message_id: uuid.UUID, body: MessageRemoveIn, staff: Staff, svc: Tickets, session: DbSession
) -> MessageRemoveOut:
    """Soft removal (the text stays for staff): both sides then read "retiré par un modérateur".
    Only through a ticket about that message; a written reason is required and goes to the audit
    log.

    Errors: `404 not_found` (unknown, or no ticket is about it), `403 conflict_of_interest` (you
    are a side of that conversation), `409 already_removed`, `422 reason_required`."""
    out = await svc.remove_message(staff, message_id, body.reason)
    await session.commit()
    return out
