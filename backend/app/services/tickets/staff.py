"""The staff side of tickets: the queue, one ticket in full, the platform's answers, the status, who
has the ticket, and removing a message of an order conversation.

- The queue is open tickets first, oldest first (`due_at` = created + `ticket_answer_hours`).
- A ticket in full shows the author (nickname, never a phone number), the thing it is about with a
  link, the proofs (the originals as short-lived links, each opening audited), the community report
  filed with it, and for a ticket about a message that conversation: the only way staff reads one
  (audited). Staff who wrote the ticket, or who are a side of that conversation, are a party and
  cannot act on it (`403 conflict_of_interest`).
- An answer tells the author (`ticket.answered`); a first answer moves "received" to "in progress"
  (the answer is the notice). A status change tells the author (`ticket.status`); "handled" sets
  `handled_at`. Everything is in the audit log, which is also where the status history comes from.
- A message is removed (soft: `removed_at`) only through a ticket about it, with a written reason;
  both sides then read "retiré par un modérateur". The text stays for staff.
"""

import base64
import binascii
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, case, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ticket_schemas import (
    MessageRemoveOut,
    StaffAssignOut,
    StaffConversationMessageOut,
    StaffConversationOut,
    StaffHistoryOut,
    StaffPersonOut,
    StaffPhotoOut,
    StaffProofOut,
    StaffReportOut,
    StaffStatusOut,
    StaffTargetOut,
    StaffTicketCounts,
    StaffTicketOut,
    StaffTicketPage,
    StaffTicketRowOut,
    TicketMessageOut,
)
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.catalogue import Product
from app.models.commerce import Order
from app.models.community import ContentReport, Media
from app.models.messaging import (
    Conversation,
    ConversationMessage,
    Ticket,
    TicketMessage,
    TicketStatus,
)
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.community.present import Presenter, member_name
from app.services.inbox import notify_user
from app.services.market_orders.common import store_lines
from app.services.permissions import is_staff
from app.services.redaction import VIEW_URL_TTL, RedactionService
from app.services.settings import get_setting
from app.services.tickets.common import (
    AUDIT_ANSWERED,
    AUDIT_ASSIGNED,
    AUDIT_CONVERSATION_READ,
    AUDIT_MESSAGE_REMOVED,
    AUDIT_STATUS,
    IN_PROGRESS,
    KIND_ANSWERED,
    KIND_STATUS,
    NOTE_FIRST_ANSWER,
    RECEIVED,
    clean,
    get_ticket,
    names,
    proof_name,
    status_rows,
    step_note,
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
_REASON_MIN = 3


class AlreadyRemovedError(AppError):
    """409 already_removed."""

    status_code = 409
    code = "already_removed"


def _conflict() -> ForbiddenError:
    return ForbiddenError(
        "you are a party to this ticket: another moderator handles it", code="conflict_of_interest"
    )


def _person(user: User | None, *, full: bool = True) -> StaffPersonOut | None:
    if user is None:
        return None
    return StaffPersonOut(
        user_id=user.id,
        nickname=member_name(user),
        status=user.status if full else None,
        joined_at=user.created_at if full else None,
    )


# ---------- the queue's cursor: (open rank, created_at, id) ----------


def _encode(rank: int, at: datetime, row_id: uuid.UUID) -> str:
    return (
        base64.urlsafe_b64encode(f"{rank}|{at.isoformat()}|{row_id}".encode()).decode().rstrip("=")
    )


def _decode(cursor: str | None) -> tuple[int, datetime, uuid.UUID] | None:
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        rank, at, row_id = raw.split("|")
        when = datetime.fromisoformat(at)
        if when.tzinfo is None or int(rank) not in (0, 1):
            raise ValueError("bad cursor")
        return int(rank), when, uuid.UUID(row_id)
    except (ValueError, UnicodeDecodeError, binascii.Error) as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc


class TicketStaff:
    def __init__(
        self,
        session: AsyncSession,
        redaction: RedactionService | None = None,
        presenter: Presenter | None = None,
    ):
        self.s = session
        self.redaction = redaction
        self.presenter = presenter

    # ---------- the queue ----------

    async def _hours(self) -> int:
        return int(await get_setting(self.s, "ticket_answer_hours"))

    async def _rows(self, tickets: list[Ticket]) -> list[StaffTicketRowOut]:
        if not tickets:
            return []
        ids = [t.id for t in tickets]
        hours = await self._hours()
        now = datetime.now(UTC)
        statuses = await status_rows(self.s)
        subjects, reasons = await subjects_and_reasons(self.s)
        described = await describe_many(self.s, [(t.target_type, t.target_id) for t in tickets])
        answers = await answer_times(self.s, ids)
        user_ids = {t.author_user_id for t in tickets} | {
            t.assigned_to for t in tickets if t.assigned_to
        }
        users = {u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(user_ids)))}
        proofs = await proofs_of(self.s, ids)
        threads = {
            tid: (n, last)
            for tid, n, last in (
                await self.s.execute(
                    select(
                        TicketMessage.ticket_id,
                        func.count(),
                        func.max(TicketMessage.created_at),
                    )
                    .where(TicketMessage.ticket_id.in_(ids))
                    .group_by(TicketMessage.ticket_id)
                )
            ).all()
        }
        out = []
        for t in tickets:
            found = described.get((t.target_type or "", t.target_id)) if t.target_id else None
            due = t.created_at + timedelta(hours=hours)
            first = answers[t.id][0] if t.id in answers else None
            out.append(
                StaffTicketRowOut(
                    id=t.id,
                    number=t.number,
                    subject=t.subject_code,
                    subject_name=names(subjects[t.subject_code]),
                    reason=t.reason_code,
                    reason_name=names(reasons[t.reason_code]),
                    status=t.status_code,
                    status_name=names(statuses[t.status_code]),
                    target_label=(found.label if found else None) or t.target_url,
                    author=_person(users.get(t.author_user_id)),  # type: ignore[arg-type]
                    assigned_to=_person(users.get(t.assigned_to), full=False)
                    if t.assigned_to
                    else None,
                    created_at=t.created_at,
                    due_at=due,
                    overdue=statuses[t.status_code].open and first is None and now > due,
                    first_answer_at=first,
                    last_message_at=threads[t.id][1] if t.id in threads else None,
                    messages_count=threads[t.id][0] if t.id in threads else 0,
                    proofs_count=len(proofs.get(t.id, [])),
                )
            )
        return out

    async def _counts(self) -> StaffTicketCounts:
        statuses = await status_rows(self.s)
        by_code = dict(
            (
                await self.s.execute(
                    select(Ticket.status_code, func.count()).group_by(Ticket.status_code)
                )
            ).all()
        )
        hours = await self._hours()
        overdue = await self.s.scalar(
            select(func.count())
            .select_from(Ticket)
            .join(TicketStatus, TicketStatus.code == Ticket.status_code)
            .where(
                TicketStatus.open.is_(True),
                Ticket.created_at < datetime.now(UTC) - timedelta(hours=hours),
                ~exists().where(
                    TicketMessage.ticket_id == Ticket.id, TicketMessage.from_staff.is_(True)
                ),
            )
        )
        return StaffTicketCounts(
            open=sum(n for code, n in by_code.items() if statuses[code].open),
            received=by_code.get(RECEIVED, 0),
            in_progress=by_code.get(IN_PROGRESS, 0),
            handled=by_code.get("handled", 0),
            overdue=overdue or 0,
        )

    async def queue(
        self,
        staff: User,
        *,
        status: str | None,
        subject: str | None,
        assigned: str | None,
        cursor: str | None,
        limit: int,
    ) -> StaffTicketPage:
        """Open tickets first, oldest first; then the handled ones, oldest first."""
        limit = min(max(limit, 1), PAGE_MAX)
        rank = case((TicketStatus.open.is_(True), 0), else_=1)
        stmt = select(Ticket).join(TicketStatus, TicketStatus.code == Ticket.status_code)
        if status == "open":
            stmt = stmt.where(TicketStatus.open.is_(True))
        elif status:
            if status not in await status_rows(self.s):
                raise ValidationFailedError("unknown status", code="invalid_status")
            stmt = stmt.where(Ticket.status_code == status)
        if subject:
            stmt = stmt.where(Ticket.subject_code == subject)
        if assigned == "me":
            stmt = stmt.where(Ticket.assigned_to == staff.id)
        elif assigned == "none":
            stmt = stmt.where(Ticket.assigned_to.is_(None))
        after = _decode(cursor)
        if after is not None:
            r, at, row_id = after
            stmt = stmt.where(
                or_(
                    rank > r,
                    and_(
                        rank == r,
                        or_(
                            Ticket.created_at > at,
                            and_(Ticket.created_at == at, Ticket.id > row_id),
                        ),
                    ),
                )
            )
        rows = list(
            await self.s.scalars(stmt.order_by(rank, Ticket.created_at, Ticket.id).limit(limit + 1))
        )
        page = rows[:limit]
        next_cursor = None
        if len(rows) > limit and page:
            statuses = await status_rows(self.s)
            last = page[-1]
            next_cursor = _encode(
                0 if statuses[last.status_code].open else 1, last.created_at, last.id
            )
        return StaffTicketPage(
            items=await self._rows(page), next_cursor=next_cursor, counts=await self._counts()
        )

    # ---------- one ticket ----------

    def _no_conflict(self, staff: User, ticket: Ticket) -> None:
        if ticket.author_user_id == staff.id:
            raise _conflict()

    async def _target(self, ticket: Ticket) -> StaffTargetOut | None:
        if ticket.target_type is None and ticket.target_url is None:
            return None
        found = None
        if ticket.target_type and ticket.target_id:
            found = (await describe_many(self.s, [(ticket.target_type, ticket.target_id)])).get(
                (ticket.target_type, ticket.target_id)
            )
        return StaffTargetOut(
            type=ticket.target_type,
            id=ticket.target_id,
            label=found.label if found else None,
            link=found.link if found else None,
            exists=found is not None,
        )

    async def _proofs(self, staff: User, ticket: Ticket) -> list[StaffProofOut]:
        out = []
        for n, e in enumerate((await proofs_of(self.s, [ticket.id]))[ticket.id], start=1):
            url = None
            if self.redaction is not None:
                try:  # each opening of an original by staff is audited by the viewing service
                    url = await self.redaction.view_url(staff, e.id, None)
                except NotFoundError:
                    url = None
            out.append(
                StaffProofOut(
                    id=e.id,
                    kind=e.kind_code,
                    name=proof_name(e.kind_code, e.mime, n),
                    mime=e.mime,
                    url=url,
                    expires_in=VIEW_URL_TTL,
                )
            )
        return out

    async def _conversation(self, staff: User, ticket: Ticket) -> StaffConversationOut | None:
        """The conversation of the message a ticket is about: the only way staff reads one."""
        if ticket.target_type != "message" or ticket.target_id is None:
            return None
        message = await self.s.get(ConversationMessage, ticket.target_id)
        conversation = await self.s.get(Conversation, message.conversation_id) if message else None
        if conversation is None:
            return None
        if staff.id in (conversation.buyer_user_id, conversation.store_user_id):
            raise _conflict()
        cap = int(await get_setting(self.s, "ticket_conversation_messages_max"))
        rows = list(
            await self.s.scalars(
                select(ConversationMessage)
                .where(ConversationMessage.conversation_id == conversation.id)
                .order_by(ConversationMessage.created_at.desc(), ConversationMessage.id.desc())
                .limit(cap)
            )
        )[::-1]
        medias = {}
        media_ids = [m.media_id for m in rows if m.media_id]
        if media_ids and self.presenter is not None:
            found = list(await self.s.scalars(select(Media).where(Media.id.in_(media_ids))))
            for media, out in zip(found, await self.presenter.media_public(found), strict=True):
                medias[media.id] = StaffPhotoOut(url=out.url, thumb_url=out.thumb_url)
        order = await self.s.get(Order, conversation.order_id) if conversation.order_id else None
        product = (
            await self.s.get(Product, conversation.product_id) if conversation.product_id else None
        )
        lines = await store_lines(self.s, [conversation.store_profile_id])
        buyer = await self.s.get(User, conversation.buyer_user_id)
        audit(
            self.s,
            staff.id,
            AUDIT_CONVERSATION_READ,
            "ticket",
            ticket.id,
            {"conversation_id": str(conversation.id), "message_id": str(ticket.target_id)},
        )
        return StaffConversationOut(
            id=conversation.id,
            kind=conversation.kind_code,
            order_reference=order.reference if order else None,
            product_name=product.name if product else None,
            store_name=lines[conversation.store_profile_id].name
            if conversation.store_profile_id in lines
            else "",
            buyer=_person(buyer),  # type: ignore[arg-type]
            flagged_message_id=ticket.target_id,
            messages=[
                StaffConversationMessageOut(
                    id=m.id,
                    side=m.side,  # type: ignore[arg-type]
                    body=m.body,
                    at=m.created_at,
                    masked=m.masked,
                    pay_first=m.pay_first,
                    removed=m.removed_at is not None,
                    photo=medias.get(m.media_id) if m.media_id else None,
                    flagged=m.id == ticket.target_id,
                )
                for m in rows
            ],
        )

    async def detail(self, staff: User, ticket_id: uuid.UUID) -> StaffTicketOut:
        ticket = await get_ticket(self.s, ticket_id)
        self._no_conflict(staff, ticket)
        [row] = await self._rows([ticket])
        report = None
        if ticket.content_report_id:
            r = await self.s.get(ContentReport, ticket.content_report_id)
            if r is not None:
                report = StaffReportOut(
                    id=r.id,
                    status=r.status,
                    reason_code=r.reason_code,
                    target_type=r.target_type,
                    target_id=r.target_id,
                )
        changes = await status_changes(self.s, ticket)
        actors = {
            u.id: u
            for u in await self.s.scalars(
                select(User).where(User.id.in_({a.actor_id for a in changes if a.actor_id}))
            )
        }
        history = [StaffHistoryOut(status=RECEIVED, at=ticket.created_at)]
        for a in changes:
            note, note_code = step_note(a.detail)
            history.append(
                StaffHistoryOut(
                    status=(a.detail or {}).get("to", ""),
                    at=a.created_at,
                    by=_person(actors.get(a.actor_id), full=False) if a.actor_id else None,
                    note=note,
                    code=note_code,
                )
            )
        out = StaffTicketOut(
            **row.model_dump(),
            body=ticket.body,
            target_type=ticket.target_type,
            target_url=ticket.target_url,
            target=await self._target(ticket),
            proofs=await self._proofs(staff, ticket),
            content_report=report,
            conversation=await self._conversation(staff, ticket),
            messages=[
                TicketMessageOut(id=m.id, from_staff=m.from_staff, body=m.body, at=m.created_at)
                for m in await thread_of(self.s, ticket.id)
            ],
            history=history,
            handled_at=ticket.handled_at,
        )
        await self.s.flush()  # the audit entries of this reading
        return out

    # ---------- acting ----------

    async def answer(self, staff: User, ticket_id: uuid.UUID, text: str) -> TicketMessageOut:
        ticket = await get_ticket(self.s, ticket_id, lock=True)
        self._no_conflict(staff, ticket)
        body = clean(text)
        maximum = int(await get_setting(self.s, "ticket_body_max_chars"))
        if not body or len(body) > maximum:
            raise ValidationFailedError(
                f"write between 1 and {maximum} characters", code="body_invalid"
            )
        now = datetime.now(UTC)
        message = TicketMessage(
            ticket_id=ticket.id, author_user_id=staff.id, from_staff=True, body=body, created_at=now
        )
        self.s.add(message)
        if ticket.status_code == RECEIVED:  # the answer is the notice: no separate status notice
            ticket.status_code = IN_PROGRESS
            audit(
                self.s, staff.id, AUDIT_STATUS, "ticket", ticket.id,
                {"from": RECEIVED, "to": IN_PROGRESS, "code": NOTE_FIRST_ANSWER},
            )  # fmt: skip
        audit(
            self.s, staff.id, AUDIT_ANSWERED, "ticket", ticket.id, {"message_id": str(message.id)}
        )
        await notify_user(
            self.s, ticket.author_user_id, KIND_ANSWERED, {"ticket_id": str(ticket.id)}
        )
        await self.s.flush()
        return TicketMessageOut(id=message.id, from_staff=True, body=body, at=now)

    async def set_status(
        self, staff: User, ticket_id: uuid.UUID, status: str, note: str | None
    ) -> StaffStatusOut:
        ticket = await get_ticket(self.s, ticket_id, lock=True)
        self._no_conflict(staff, ticket)
        statuses = await status_rows(self.s)
        row = statuses.get(status)
        if row is None or not row.active:
            raise ValidationFailedError("unknown status", code="invalid_status")
        if ticket.status_code == status:
            return StaffStatusOut(
                id=ticket.id,
                status=status,
                status_name=names(row),
                handled_at=ticket.handled_at,
                changed=False,
            )
        before = ticket.status_code
        ticket.status_code = status
        ticket.handled_at = None if row.open else (ticket.handled_at or datetime.now(UTC))
        audit(
            self.s, staff.id, AUDIT_STATUS, "ticket", ticket.id,
            {"from": before, "to": status, "note": clean(note or "") or None},
        )  # fmt: skip
        await notify_user(
            self.s, ticket.author_user_id, KIND_STATUS,
            {"ticket_id": str(ticket.id), "status": status},
        )  # fmt: skip
        await self.s.flush()
        return StaffStatusOut(
            id=ticket.id,
            status=status,
            status_name=names(row),
            handled_at=ticket.handled_at,
            changed=True,
        )

    async def assign(
        self, staff: User, ticket_id: uuid.UUID, assignee_id: uuid.UUID | None, release: bool
    ) -> StaffAssignOut:
        """You take the ticket, give it to another moderator, or let it go (`release`)."""
        ticket = await get_ticket(self.s, ticket_id, lock=True)
        self._no_conflict(staff, ticket)
        who: User | None = None
        if not release:
            who = staff
            if assignee_id is not None and assignee_id != staff.id:
                who = await self.s.get(User, assignee_id)
                if who is None or not is_staff(who) or who.status != "active":
                    raise ValidationFailedError(
                        "pick an active moderator or admin", code="invalid_assignee"
                    )
            if who.id == ticket.author_user_id:
                raise ValidationFailedError(
                    "this moderator wrote the ticket", code="invalid_assignee"
                )
        ticket.assigned_to = who.id if who else None
        audit(
            self.s, staff.id, AUDIT_ASSIGNED, "ticket", ticket.id,
            {"assignee": str(who.id) if who else None},
        )  # fmt: skip
        await self.s.flush()
        return StaffAssignOut(id=ticket.id, assigned_to=_person(who, full=False))

    async def remove_message(
        self, staff: User, message_id: uuid.UUID, reason: str
    ) -> MessageRemoveOut:
        """Soft-removes a message of an order conversation. Only through a ticket about it (that is
        the only way staff reads a conversation); a written reason is required, kept in the audit
        log; both sides then read "retiré par un modérateur"."""
        message = await self.s.scalar(
            select(ConversationMessage)
            .where(ConversationMessage.id == message_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        about = None
        if message is not None:
            about = await self.s.scalar(
                select(Ticket.id)
                .where(Ticket.target_type == "message", Ticket.target_id == message.id)
                .order_by(Ticket.created_at)
                .limit(1)
            )
        if message is None or about is None:
            raise NotFoundError("message not found")
        conversation = await self.s.get(Conversation, message.conversation_id)
        if conversation is not None and staff.id in (
            conversation.buyer_user_id,
            conversation.store_user_id,
        ):
            raise _conflict()
        words = clean(reason)
        if len(words) < _REASON_MIN:
            raise ValidationFailedError("a removal needs a written reason", code="reason_required")
        if message.removed_at is not None:
            raise AlreadyRemovedError("this message is already removed")
        now = datetime.now(UTC)
        message.removed_at, message.removed_by = now, staff.id
        audit(
            self.s, staff.id, AUDIT_MESSAGE_REMOVED, "conversation_message", message.id,
            {
                "reason": words,
                "conversation_id": str(message.conversation_id),
                "ticket_id": str(about),
            },
        )  # fmt: skip
        await self.s.flush()
        return MessageRemoveOut(
            id=message.id, conversation_id=message.conversation_id, removed_at=now
        )
