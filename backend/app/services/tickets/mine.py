"""The author's side of tickets (the API of TKT-2): the list, one ticket with its thread, a
follow-up, "read". Only the author sees a ticket here; nothing lists the tickets about someone."""

import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ticket_schemas import (
    TicketHistoryOut,
    TicketMessageOut,
    TicketOut,
    TicketPage,
    TicketProofOut,
    TicketRowOut,
)
from app.core.rate_limit import hit
from app.models.images import Notification
from app.models.messaging import Ticket, TicketMessage
from app.models.users import User
from app.services.paging import cut, decode_cursor, older_than
from app.services.settings import get_setting
from app.services.tickets.common import (
    KIND_ANSWERED,
    KIND_STATUS,
    RECEIVED,
    TicketHandledError,
    TicketNotFoundError,
    get_ticket,
    guard_text,
    names,
    proof_name,
    status_rows,
)
from app.services.tickets.targets import describe_many
from app.services.tickets.views import (
    answer_times,
    proofs_of,
    status_changes,
    subjects_and_reasons,
    thread_of,
)

PAGE_DEFAULT = 30
PAGE_MAX = 100


class MyTickets:
    def __init__(self, session: AsyncSession, redis: Redis):
        self.s = session
        self.redis = redis

    # ---------- reading ----------

    async def _mine(self, user: User, ticket_id: uuid.UUID, *, lock: bool = False) -> Ticket:
        ticket = await get_ticket(self.s, ticket_id, lock=lock)
        if ticket.author_user_id != user.id:
            raise TicketNotFoundError()  # not yours: the same answer as an unknown id
        return ticket

    async def _rows(self, user: User, tickets: list[Ticket]) -> list[TicketRowOut]:
        if not tickets:
            return []
        ids = [t.id for t in tickets]
        statuses = await status_rows(self.s)
        subjects, reasons = await subjects_and_reasons(self.s)
        described = await describe_many(self.s, [(t.target_type, t.target_id) for t in tickets])
        answers = await answer_times(self.s, ids)
        unread = set(
            await self.s.scalars(
                select(Notification.payload["ticket_id"].as_string()).where(
                    Notification.user_id == user.id,
                    Notification.kind == KIND_ANSWERED,
                    Notification.read_at.is_(None),
                )
            )
        )
        rows = []
        for t in tickets:
            found = described.get((t.target_type or "", t.target_id)) if t.target_id else None
            rows.append(
                TicketRowOut(
                    id=t.id,
                    number=t.number,
                    subject=t.subject_code,
                    reason=t.reason_code,
                    subject_name=names(subjects[t.subject_code]),
                    reason_name=names(reasons[t.reason_code]),
                    status=t.status_code,
                    status_name=names(statuses[t.status_code]),
                    target_label=(found.label if found else None) or t.target_url,
                    created_at=t.created_at,
                    last_answer_at=answers[t.id][1] if t.id in answers else None,
                    unread_answer=str(t.id) in unread,
                )
            )
        return rows

    async def page(self, user: User, cursor: str | None, limit: int) -> TicketPage:
        """Newest first."""
        limit = min(max(limit, 1), PAGE_MAX)
        stmt = select(Ticket).where(Ticket.author_user_id == user.id)
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(older_than(Ticket.created_at, Ticket.id, after))
        rows = list(
            await self.s.scalars(
                stmt.order_by(Ticket.created_at.desc(), Ticket.id.desc()).limit(limit + 1)
            )
        )
        tickets, next_cursor = cut(rows, limit)
        return TicketPage(items=await self._rows(user, tickets), next_cursor=next_cursor)

    async def get(self, user: User, ticket_id: uuid.UUID) -> TicketOut:
        ticket = await self._mine(user, ticket_id)
        [row] = await self._rows(user, [ticket])
        statuses = await status_rows(self.s)
        proofs = (await proofs_of(self.s, [ticket.id]))[ticket.id]
        history = [TicketHistoryOut(status=RECEIVED, at=ticket.created_at)]
        history += [
            TicketHistoryOut(status=(a.detail or {}).get("to", ""), at=a.created_at)
            for a in await status_changes(self.s, ticket)
        ]
        return TicketOut(
            **row.model_dump(),
            body=ticket.body,
            target_url=ticket.target_url,
            can_write=statuses[ticket.status_code].open,
            proofs=[
                TicketProofOut(id=e.id, kind=e.kind_code, name=proof_name(e.kind_code, e.mime, n))
                for n, e in enumerate(proofs, start=1)
            ],
            messages=[
                TicketMessageOut(id=m.id, from_staff=m.from_staff, body=m.body, at=m.created_at)
                for m in await thread_of(self.s, ticket.id)
            ],
            history=history,
        )

    # ---------- writing ----------

    async def reply(self, user: User, ticket_id: uuid.UUID, text: str) -> TicketMessageOut:
        """A follow-up in the thread. `409 ticket_handled` once the platform handled the ticket."""
        ticket = await self._mine(user, ticket_id, lock=True)
        if not (await status_rows(self.s))[ticket.status_code].open:
            raise TicketHandledError("this ticket is handled: send a new one")
        body = await guard_text(self.s, text)
        await hit(
            self.redis,
            f"ticket-messages:{user.id}",
            int(await get_setting(self.s, "ticket_messages_per_day")),
            86_400,
        )
        message = TicketMessage(
            ticket_id=ticket.id,
            author_user_id=user.id,
            from_staff=False,
            body=body,
            created_at=datetime.now(UTC),
        )
        self.s.add(message)
        await self.s.flush()
        return TicketMessageOut(id=message.id, from_staff=False, body=body, at=message.created_at)

    async def mark_read(self, user: User, ticket_id: uuid.UUID) -> None:
        """The author opened the ticket: its answer and status notices are read."""
        ticket = await self._mine(user, ticket_id)
        await self.s.execute(
            update(Notification)
            .where(
                Notification.user_id == user.id,
                Notification.kind.in_([KIND_ANSWERED, KIND_STATUS]),
                Notification.read_at.is_(None),
                Notification.payload["ticket_id"].as_string() == str(ticket.id),
            )
            .values(read_at=datetime.now(UTC))
        )
