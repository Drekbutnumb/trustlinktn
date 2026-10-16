"""User sanctions: restrict filing, lookups, or the whole account.

Who can do what:
- moderators: filing / lookup suspensions and buyer-report revocations on regular users
- admin: everything, including account suspension and sanctioning staff
- nobody sanctions themselves
Account suspension also signs the user out everywhere.
The user is notified (sanction.imposed) and sees their sanctions in GET /me/sanctions
(never who imposed them), with what can still be appealed.
Replying to claims against you is never blocked by a filing suspension (right of reply).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, NotFoundError
from app.models.credibility import Appeal
from app.models.users import Session, User, UserSanction
from app.services.audit import audit
from app.services.auth import ForbiddenError, revoked_key
from app.services.inbox import notify_user
from app.services.permissions import is_staff
from app.services.push.devices import revoke_push_devices

# buyer_checks_revoked: a store loses the buyer reports (a leaked report, services/buyer_reports);
# its other lookups stay.
MODERATOR_KINDS = {"filing_suspended", "lookups_suspended", "buyer_checks_revoked"}


def _active_clause(now: datetime):
    return (
        UserSanction.lifted_at.is_(None),
        UserSanction.starts_at <= now,
        or_(UserSanction.ends_at.is_(None), UserSanction.ends_at > now),
    )


def is_active(sanction: UserSanction, now: datetime | None = None) -> bool:
    now = now or datetime.now(UTC)
    return (
        sanction.lifted_at is None
        and sanction.starts_at <= now
        and (sanction.ends_at is None or sanction.ends_at > now)
    )


@dataclass
class OwnSanction:
    """A sanction as its user sees it (GET /me/sanctions): never who imposed it."""

    sanction: UserSanction
    active: bool
    appeal: Appeal | None  # the user's appeal of it (one per sanction)

    @property
    def appealable(self) -> bool:
        """Same rule as AppealService: an active sanction, not appealed yet."""
        return self.active and self.appeal is None


async def active_kinds(session: AsyncSession, user_id: uuid.UUID) -> set[str]:
    now = datetime.now(UTC)
    rows = await session.scalars(
        select(UserSanction.kind).where(UserSanction.user_id == user_id, *_active_clause(now))
    )
    return set(rows)


async def revoke_all_sessions(
    session: AsyncSession, redis: Redis, user_id: uuid.UUID, reason: str
) -> int:
    now = datetime.now(UTC)
    ttl = get_settings().access_token_ttl_minutes * 60
    rows = list(
        await session.scalars(
            select(Session).where(Session.user_id == user_id, Session.revoked_at.is_(None))
        )
    )
    for s in rows:
        s.revoked_at, s.revoked_reason = now, reason
        await redis.set(revoked_key(s.id), "1", ex=ttl)
    await revoke_push_devices(session, user_id, reason, now=now)  # every phone of hers stops
    await session.flush()
    return len(rows)


class SanctionService:
    def __init__(self, session: AsyncSession, redis: Redis):
        self.s = session
        self.redis = redis

    async def impose(
        self,
        actor: User | None,
        target_id: uuid.UUID,
        kind: str,
        reason: str,
        days: int | None,
        source: str = "staff",
    ) -> UserSanction:
        target = await self.s.get(User, target_id, with_for_update=True)
        if target is None:
            raise NotFoundError("user not found")
        if actor is not None:
            self._check_actor(actor, target, kind)
        now = datetime.now(UTC)
        sanction = UserSanction(
            user_id=target.id,
            kind=kind,
            source=source,
            reason=reason.strip(),
            starts_at=now,
            ends_at=now + timedelta(days=days) if days else None,
            created_by=actor.id if actor else None,
        )
        self.s.add(sanction)
        if kind == "account_suspended":
            target.status = "suspended"
            await revoke_all_sessions(self.s, self.redis, target.id, "suspended")
        await self.s.flush()
        # The user finds it (and can appeal it) in GET /me/sanctions.
        await notify_user(
            self.s, target.id, "sanction.imposed", {"sanction_id": str(sanction.id), "kind": kind}
        )
        audit(
            self.s,
            actor.id if actor else None,
            f"sanction.impose.{kind}",
            "user",
            target.id,
            {"reason": reason, "days": days, "source": source, "sanction_id": str(sanction.id)},
        )
        await self.s.flush()
        return sanction

    @staticmethod
    def _check_actor(actor: User, target: User, kind: str) -> None:
        if not is_staff(actor):
            raise ForbiddenError("not allowed")
        if actor.id == target.id:
            raise ForbiddenError("you can't sanction yourself", code="self_sanction")
        if actor.role_code != "admin" and (kind not in MODERATOR_KINDS or is_staff(target)):
            raise ForbiddenError("only an admin can do this", code="admin_only")

    async def lift(self, actor: User, sanction_id: uuid.UUID, reason: str) -> UserSanction:
        sanction = await self.s.get(UserSanction, sanction_id, with_for_update=True)
        if sanction is None:
            raise NotFoundError("sanction not found")
        if sanction.lifted_at is not None:
            raise AppError("already lifted", code="already_lifted")
        target = await self.s.get_one(User, sanction.user_id)
        self._check_actor(actor, target, sanction.kind)
        now = datetime.now(UTC)
        sanction.lifted_at, sanction.lifted_by, sanction.lift_reason = now, actor.id, reason
        await self.s.flush()
        if sanction.kind == "account_suspended" and "account_suspended" not in await active_kinds(
            self.s, target.id
        ):
            target.status = "active"
        audit(
            self.s,
            actor.id,
            f"sanction.lift.{sanction.kind}",
            "user",
            target.id,
            {"reason": reason, "sanction_id": str(sanction.id)},
        )
        await self.s.flush()
        return sanction

    async def for_user(self, user_id: uuid.UUID) -> list[UserSanction]:
        return list(
            await self.s.scalars(
                select(UserSanction)
                .where(UserSanction.user_id == user_id)
                .order_by(UserSanction.created_at.desc())
            )
        )

    async def own(self, user_id: uuid.UUID) -> list[OwnSanction]:
        """The user's own sanctions, active and past, newest first, with their appeal."""
        sanctions = await self.for_user(user_id)
        appeals = {
            a.target_id: a
            for a in await self.s.scalars(
                select(Appeal)
                .where(
                    Appeal.appellant_id == user_id,
                    Appeal.target_type == "sanction",
                    Appeal.target_id.in_([x.id for x in sanctions]),
                )
                .order_by(Appeal.created_at)
            )
        }
        now = datetime.now(UTC)
        return [OwnSanction(x, is_active(x, now), appeals.get(x.id)) for x in sanctions]


async def end_expired_account_suspensions(session: AsyncSession) -> int:
    """Cron: a timed account suspension that ran out gives the account back."""
    users = list(
        await session.scalars(select(User).where(User.status == "suspended").with_for_update())
    )
    restored = 0
    for user in users:
        if "account_suspended" not in await active_kinds(session, user.id):
            user.status = "active"
            restored += 1
            audit(session, None, "sanction.expired.account_suspended", "user", user.id)
    await session.flush()
    return restored
