"""Sending a ticket (TKT-1).

The checks come first, in this order, and nothing is written until they all pass: the subject and
the reason (the reason must belong to the subject), the thing it is about (a known one that
exists, or a pasted link; nothing for "my account" and "a bug or an idea"), the text (long enough,
no label words), the proof (a store, a buyer or a delivery company needs at least one file: the
author's own, uploaded, attached to nothing else), then the daily limit. A ticket about a post, a
comment or a product's comment also files a content report with the existing report service, so the
community queues and rules keep working, and keeps its id. The author is never shown to the
reported side: the report is the ordinary one of a member.
"""

import re
import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import BigInteger, cast, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ticket_schemas import TicketCreatedOut, TicketIn
from app.core.errors import ValidationFailedError
from app.core.rate_limit import hit
from app.models.claims import Evidence
from app.models.commerce import StoreRating
from app.models.community import ContentReport
from app.models.messaging import (
    Ticket,
    TicketAttachment,
    TicketReason,
    TicketSubject,
)
from app.models.ownership import OwnershipChallenge
from app.models.users import User
from app.services.community.moderation import ConflictError, ContentModerationService
from app.services.settings import get_setting
from app.services.tickets.common import RECEIVED, clean, guard_text
from app.services.tickets.targets import (
    accepted_types,
    check_target,
    describe_many,
    resolve_target_url,
)

_URL = re.compile(r"^https?://\S+$", re.IGNORECASE)
_URL_MAX = 500
# What a ticket about a post or a comment says to the community moderators (a code of
# `content_report_reasons`), by the ticket's own reason.
CONTENT_REPORT_REASONS = {
    "post_insult": "offensive",
    "post_contact": "personal_info",
    "post_accusation": "accusation",
    "post_spam": "spam",
    "post_other": "other",
}
_NUMBER_TRIES = 8
# Ticket numbers are one sequence: each new ticket takes one more than the highest number given so
# far ("T-2056" after the demo's seeded "T-2055"); the very first one is this.
FIRST_NUMBER = 1001
_NUMBERED = r"^T-[0-9]{1,12}$"  # numbers of that shape (any other row is not counted)


async def next_number(session: AsyncSession) -> str:
    """The number the next ticket takes: one more than the highest given, else FIRST_NUMBER."""
    top = await session.scalar(
        select(func.max(cast(func.substring(Ticket.number, 3), BigInteger))).where(
            Ticket.number.op("~")(_NUMBERED)
        )
    )
    return f"T-{max(int(top or 0) + 1, FIRST_NUMBER)}"


class TicketFiling:
    def __init__(self, session: AsyncSession, redis: Redis):
        self.s = session
        self.redis = redis

    # ---------- the checks ----------

    async def _subject_and_reason(self, subject: str, reason: str) -> TicketSubject:
        row = await self.s.get(TicketSubject, subject)
        if row is None or not row.active:
            raise ValidationFailedError("unknown subject", code="invalid_subject")
        why = await self.s.get(TicketReason, reason)
        if why is None or not why.active:
            raise ValidationFailedError("unknown reason", code="invalid_reason")
        if why.subject_code != row.code:
            raise ValidationFailedError(
                "this reason does not belong to that subject", code="reason_mismatch"
            )
        return row

    async def _target(
        self, user: User, subject: TicketSubject, body: TicketIn
    ) -> tuple[str | None, uuid.UUID | None, str | None]:
        """(kind, id, link): what the ticket points at, checked."""
        types = accepted_types(subject.target_type)
        if not types:
            if body.target_type or body.target_id or body.target_url:
                raise ValidationFailedError("this subject points at nothing", code="invalid_target")
            return None, None, None
        if body.target_id is not None:
            kind = body.target_type or (types[0] if len(types) == 1 else None)
            if kind not in types:
                raise ValidationFailedError(
                    "say which kind of thing this is", code="invalid_target"
                )
            await check_target(self.s, user, kind, body.target_id)
            return kind, body.target_id, None
        url = (body.target_url or "").strip()
        if not url or subject.code == "message":  # a message can only be named, not linked
            raise ValidationFailedError(
                "say which one: pick it or paste its link", code="target_required"
            )
        if len(url) > _URL_MAX or not _URL.match(url):
            raise ValidationFailedError("this is not a link", code="invalid_target_url")
        kind = body.target_type if body.target_type in types else None
        kind = kind or (types[0] if len(types) == 1 else None)
        # a link that names a known thing (a public dispute's page) becomes that thing
        return kind, await resolve_target_url(self.s, kind, url), url

    async def _proofs(
        self, user: User, subject: TicketSubject, ids: list[uuid.UUID]
    ) -> list[Evidence]:
        ids = list(dict.fromkeys(ids))
        if subject.proof_required and not ids:
            raise ValidationFailedError(
                "this kind of ticket needs a proof: a screenshot or a photo",
                code="proof_required",
            )
        if len(ids) > int(await get_setting(self.s, "ticket_proofs_max")):
            raise ValidationFailedError("too many proof files", code="too_much_evidence")
        if not ids:
            return []
        rows = list(
            await self.s.scalars(select(Evidence).where(Evidence.id.in_(ids)).with_for_update())
        )
        in_ticket = set(
            await self.s.scalars(
                select(TicketAttachment.evidence_id).where(TicketAttachment.evidence_id.in_(ids))
            )
        )
        in_rating = set(
            await self.s.scalars(
                select(StoreRating.proof_evidence_id).where(StoreRating.proof_evidence_id.in_(ids))
            )
        )
        in_challenge = set(
            await self.s.scalars(
                select(OwnershipChallenge.evidence_id).where(
                    OwnershipChallenge.evidence_id.in_(ids)
                )
            )
        )
        usable = [
            e
            for e in rows
            if e.uploader_user_id == user.id
            and e.status == "uploaded"
            and e.entry_id is None
            and e.id not in in_ticket | in_rating | in_challenge
        ]
        if len(usable) != len(ids):
            raise ValidationFailedError(
                "some proof is missing, not uploaded, not yours or already used",
                code="evidence_invalid",
            )
        by_id = {e.id: e for e in usable}
        return [by_id[i] for i in ids]  # in the order the author gave them

    # ---------- sending ----------

    async def create(self, user: User, body: TicketIn) -> TicketCreatedOut:
        subject = await self._subject_and_reason(body.subject, body.reason)
        kind, target_id, url = await self._target(user, subject, body)
        text = await guard_text(self.s, body.body, min_key="ticket_body_min_chars")
        proofs = await self._proofs(user, subject, body.evidence_ids)
        await hit(
            self.redis,
            f"tickets:{user.id}",
            int(await get_setting(self.s, "tickets_per_day")),
            86_400,
        )
        report_id = await self._content_report(user, body.reason, kind, target_id, text)
        ticket = await self._insert(
            Ticket(
                author_user_id=user.id,
                subject_code=subject.code,
                reason_code=body.reason,
                target_type=kind,
                target_id=target_id,
                target_url=url,
                body=text,
                status_code=RECEIVED,
                content_report_id=report_id,
                created_at=datetime.now(UTC),
            )
        )
        for evidence in proofs:
            self.s.add(TicketAttachment(ticket_id=ticket.id, evidence_id=evidence.id))
        await self.s.flush()
        label = None
        if kind is not None and target_id is not None:
            described = await describe_many(self.s, [(kind, target_id)])
            found = described.get((kind, target_id))
            label = found.label if found else None
        return TicketCreatedOut(
            id=ticket.id,
            number=ticket.number,
            subject=ticket.subject_code,
            reason=ticket.reason_code,
            status=ticket.status_code,
            target_label=label or url,
            created_at=ticket.created_at,
        )

    async def _content_report(
        self, user: User, reason: str, kind: str | None, target_id: uuid.UUID | None, note: str
    ) -> uuid.UUID | None:
        """A ticket about a post, a comment or a product's comment is also a content report (the
        author's own, like any member's); an earlier report of the same thing is linked instead."""
        if kind not in ("post", "comment", "pcomment") or target_id is None:
            return None
        service = ContentModerationService(self.s, self.redis)
        try:
            result = await service.report(
                user, kind, target_id, CONTENT_REPORT_REASONS.get(reason, "other"), clean(note)
            )
        except ConflictError:  # already_reported: this member's earlier report stays the one
            return await self.s.scalar(
                select(ContentReport.id).where(
                    ContentReport.reporter_user_id == user.id,
                    ContentReport.target_type == kind,
                    ContentReport.target_id == target_id,
                )
            )
        return result.report.id

    async def _insert(self, ticket: Ticket) -> Ticket:
        """Gives the ticket the next number of the one sequence (`next_number`: "T-2056" after
        "T-2055"); a number another ticket took at the same moment is tried again with the next."""
        for _ in range(_NUMBER_TRIES):
            ticket.number = await next_number(self.s)
            try:
                async with self.s.begin_nested():
                    self.s.add(ticket)
                    await self.s.flush()
                return ticket
            except IntegrityError:
                # the savepoint's rollback already took the new row out of the session
                if ticket in self.s:
                    self.s.expunge(ticket)
        raise ValidationFailedError("try again in a moment", code="number_unavailable")
