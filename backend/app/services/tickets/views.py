"""What the author's page and the staff page both read about tickets: the proof files, the thread,
the status history (from the audit log: every status change is an entry), the answers."""

import uuid
from collections import defaultdict
from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Evidence
from app.models.messaging import (
    Ticket,
    TicketAttachment,
    TicketMessage,
    TicketReason,
    TicketSubject,
)
from app.models.system import AuditLog
from app.services.tickets.common import AUDIT_STATUS


async def subjects_and_reasons(
    s: AsyncSession,
) -> tuple[dict[str, TicketSubject], dict[str, TicketReason]]:
    """Every subject and reason by code (small lookups), active or not: an old ticket may hold
    one that was switched off."""
    subjects = {x.code: x for x in await s.scalars(select(TicketSubject))}
    reasons = {x.code: x for x in await s.scalars(select(TicketReason))}
    return subjects, reasons


async def proofs_of(
    s: AsyncSession, ticket_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[Evidence]]:
    """The proof files of each ticket, in the order they were attached."""
    ids = list(ticket_ids)
    out: dict[uuid.UUID, list[Evidence]] = defaultdict(list)
    if not ids:
        return out
    rows = await s.execute(
        select(TicketAttachment.ticket_id, Evidence)
        .join(Evidence, Evidence.id == TicketAttachment.evidence_id)
        .where(TicketAttachment.ticket_id.in_(ids))
        .order_by(TicketAttachment.created_at, TicketAttachment.id)
    )
    for ticket_id, evidence in rows.all():
        out[ticket_id].append(evidence)
    return out


async def thread_of(s: AsyncSession, ticket_id: uuid.UUID) -> list[TicketMessage]:
    """The follow-ups of a ticket (the author's and the platform's), oldest first."""
    return list(
        await s.scalars(
            select(TicketMessage)
            .where(TicketMessage.ticket_id == ticket_id)
            .order_by(TicketMessage.created_at, TicketMessage.id)
        )
    )


async def answer_times(
    s: AsyncSession, ticket_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, tuple[datetime, datetime]]:
    """(first, last) message of the platform on each ticket that has one."""
    ids = list(ticket_ids)
    if not ids:
        return {}
    rows = await s.execute(
        select(
            TicketMessage.ticket_id,
            func.min(TicketMessage.created_at),
            func.max(TicketMessage.created_at),
        )
        .where(TicketMessage.ticket_id.in_(ids), TicketMessage.from_staff.is_(True))
        .group_by(TicketMessage.ticket_id)
    )
    return {tid: (first, last) for tid, first, last in rows.all()}


async def status_changes(s: AsyncSession, ticket: Ticket) -> list[AuditLog]:
    """The status changes of a ticket (audit entries), oldest first. The first status, "received",
    is the ticket's own creation and is not an entry."""
    return list(
        await s.scalars(
            select(AuditLog)
            .where(
                AuditLog.action == AUDIT_STATUS,
                AuditLog.target_type == "ticket",
                AuditLog.target_id == str(ticket.id),
            )
            .order_by(AuditLog.created_at, AuditLog.id)
        )
    )
