"""The lists the ticket window is built from: subjects (with their reasons and whether proof is
needed) and statuses. Active rows, in their order; a new reason is a row, never code."""

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ticket_schemas import (
    TicketReasonRef,
    TicketReferenceOut,
    TicketStatusRef,
    TicketSubjectRef,
)
from app.models.messaging import TicketReason, TicketStatus, TicketSubject
from app.services.tickets.common import names


async def ticket_reference(session: AsyncSession) -> TicketReferenceOut:
    reasons: dict[str, list[TicketReasonRef]] = defaultdict(list)
    for r in await session.scalars(
        select(TicketReason)
        .where(TicketReason.active)
        .order_by(TicketReason.sort, TicketReason.code)
    ):
        reasons[r.subject_code].append(TicketReasonRef(code=r.code, name=names(r)))
    subjects = await session.scalars(
        select(TicketSubject)
        .where(TicketSubject.active)
        .order_by(TicketSubject.sort, TicketSubject.code)
    )
    statuses = await session.scalars(
        select(TicketStatus)
        .where(TicketStatus.active)
        .order_by(TicketStatus.sort, TicketStatus.code)
    )
    return TicketReferenceOut(
        subjects=[
            TicketSubjectRef(
                code=s.code,
                name=names(s),
                target_type=s.target_type,
                proof_required=s.proof_required,
                reasons=reasons.get(s.code, []),
            )
            for s in subjects
        ],
        statuses=[TicketStatusRef(code=s.code, name=names(s), open=s.open) for s in statuses],
    )
