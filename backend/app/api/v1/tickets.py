"""Tickets, the author's side (build map section 7b, TKT-1, the API of TKT-2): the lists the ticket
window is built from, "Lequel, exactement ?", sending a ticket, the author's list and thread, a
follow-up, "read". Shapes: `ticket_schemas.py`. Logic: `app/services/tickets/`.

A ticket is for the platform and the communities (anyone can report anyone or anything); a problem
with an order is a dispute. The reported side never learns who wrote a ticket: no route lists the
tickets about someone. A suspended account can still write to the moderators (to contest a
decision). The staff side is in `admin_tickets.py`.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import CurrentUserAllowSuspended, DbSession, RedisDep
from app.api.v1.ticket_schemas import (
    TicketCreatedOut,
    TicketIn,
    TicketMessageOut,
    TicketOut,
    TicketPage,
    TicketReferenceOut,
    TicketReplyIn,
    TicketTargetsOut,
)
from app.core.errors import ValidationFailedError
from app.models.messaging import TicketSubject
from app.services.tickets.filing import TicketFiling
from app.services.tickets.mine import PAGE_DEFAULT, PAGE_MAX, MyTickets
from app.services.tickets.reference import ticket_reference
from app.services.tickets.targets import suggest_targets

router = APIRouter(prefix="/api/v1", tags=["tickets"])


def get_my_tickets(session: DbSession, redis: RedisDep) -> MyTickets:
    return MyTickets(session, redis)


def get_filing(session: DbSession, redis: RedisDep) -> TicketFiling:
    return TicketFiling(session, redis)


Mine = Annotated[MyTickets, Depends(get_my_tickets)]
Filing = Annotated[TicketFiling, Depends(get_filing)]


@router.get(
    "/reference/tickets",
    response_model=TicketReferenceOut,
    tags=["reference"],
    summary="Subjects, reasons and statuses of tickets",
)
async def get_ticket_reference(session: DbSession) -> TicketReferenceOut:
    """Anyone, no sign-in. Active subjects in their order, each with the kind of thing it points at
    (`target_type`, null when nothing), whether a proof is required and its reasons; and the
    statuses (`open`: still waiting for the platform). A new reason is a row, never code."""
    return await ticket_reference(session)


@router.get(
    "/me/tickets/targets",
    response_model=TicketTargetsOut,
    summary="Lequel, exactement ? The things you met recently",
)
async def suggest_ticket_targets(
    user: CurrentUserAllowSuspended,
    session: DbSession,
    subject: Annotated[str, Query(max_length=32, description="a subject code")],
) -> TicketTargetsOut:
    """Signed in. At most `ticket_targets_max` (5) things the account met, newest first, for one
    subject: products of its orders, basket and comments; stores of its orders, follows and checks;
    buyers (a verified store's: nicknames of its orders; anyone's: accounts that commented under its
    posts); posts and comments around it; reviews on its store and its own; the last message of its
    order conversations; delivery companies of its orders; public disputes it filed or follows
    (`personal_info`, by case number). Empty for "account" and "idea". A pasted link stays
    possible (`target_url`): a public dispute's page names that dispute.

    Errors: `422 invalid_subject`."""
    row = await session.get(TicketSubject, subject)
    if row is None or not row.active:
        raise ValidationFailedError("unknown subject", code="invalid_subject")
    return TicketTargetsOut(items=await suggest_targets(session, user, row.code))


@router.post(
    "/me/tickets",
    response_model=TicketCreatedOut,
    status_code=status.HTTP_201_CREATED,
    summary="Send a ticket to the moderators",
)
async def send_ticket(
    body: TicketIn, user: CurrentUserAllowSuspended, svc: Filing, session: DbSession
) -> TicketCreatedOut:
    """Signed in. A subject, one of its reasons, which one it is about, what happened (at least
    `ticket_body_min_chars` = 20 characters, no label words: describe facts), and proof files
    (`evidence_ids`, uploaded with `POST /evidence/uploads`: yours, attached to nothing else).
    A ticket about a post, a comment or a product's comment also files a content report. Phone
    numbers are allowed in the text: only the moderators read a ticket. "Une info personnelle
    visible" (`personal_info`) names a public dispute by its id or by its public link
    (`target_url` = `.../disputes/TL-2026-0143`: no claim id is public).

    Errors: `422 invalid_subject`, `422 invalid_reason`, `422 reason_mismatch` (the reason is of
    another subject), `422 target_required` (which one? pick it or paste its link),
    `422 invalid_target` (it does not exist, is yours, this subject points at nothing, or the
    dispute or its link is not a public dispute),
    `422 invalid_target_url`, `404 not_found` (a message you are not a side of),
    `403 own_content` (your own post or comment), `422 body_too_short`, `422 body_too_long`,
    `422 accusation_not_allowed` (a label word: `suggest: file_claim`), `422 proof_required`,
    `422 evidence_invalid`, `422 too_much_evidence`, `429 rate_limited` (`tickets_per_day`)."""
    out = await svc.create(user, body)
    await session.commit()
    return out


@router.get("/me/tickets", response_model=TicketPage, summary="My tickets")
async def list_my_tickets(
    user: CurrentUserAllowSuspended,
    svc: Mine,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=PAGE_MAX)] = PAGE_DEFAULT,
) -> TicketPage:
    """Signed in. Your tickets, newest first (`next_cursor` for the next page): number, subject,
    reason, status, what it is about, the platform's last answer and whether an answer is unread.

    Errors: `422 invalid_cursor`."""
    return await svc.page(user, cursor, limit)


@router.get("/me/tickets/{ticket_id}", response_model=TicketOut, summary="One of my tickets")
async def get_my_ticket(
    ticket_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Mine
) -> TicketOut:
    """The author only: what you wrote, the proof files by name, the thread with the platform
    (follow-ups, oldest first) and the status history.

    Errors: `404 not_found` (unknown, or not yours)."""
    return await svc.get(user, ticket_id)


@router.post(
    "/me/tickets/{ticket_id}/messages",
    response_model=TicketMessageOut,
    status_code=status.HTTP_201_CREATED,
    summary="Write in my ticket",
)
async def reply_to_my_ticket(
    ticket_id: uuid.UUID,
    body: TicketReplyIn,
    user: CurrentUserAllowSuspended,
    svc: Mine,
    session: DbSession,
) -> TicketMessageOut:
    """The author only, while the ticket is not handled.

    Errors: `404 not_found`, `409 ticket_handled`, `422 body_too_short`, `422 body_too_long`,
    `422 accusation_not_allowed`, `429 rate_limited` (`ticket_messages_per_day`)."""
    out = await svc.reply(user, ticket_id, body.body)
    await session.commit()
    return out


@router.post(
    "/me/tickets/{ticket_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="I read the answer",
)
async def mark_my_ticket_read(
    ticket_id: uuid.UUID, user: CurrentUserAllowSuspended, svc: Mine, session: DbSession
) -> Response:
    """The author opened the ticket: its answer and status notices are read (`unread_answer`
    becomes false).

    Errors: `404 not_found`."""
    await svc.mark_read(user, ticket_id)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
