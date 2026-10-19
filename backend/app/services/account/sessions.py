import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import NotFoundError
from app.models.users import Device, Session, User
from app.services.account.devices import DeviceInfo, describe_device
from app.services.auth import revoked_key
from app.services.claims import ConflictError
from app.services.push.devices import revoke_push_devices

REVOKED_BY_USER = "revoked_by_user"
REVOKED_OTHERS = "revoked_others"
_SLACK = timedelta(seconds=60)


class SessionNotFoundError(NotFoundError):
    code = "session_not_found"


class CurrentSessionError(ConflictError):
    code = "current_session"


@dataclass
class SessionView:
    id: uuid.UUID
    device: DeviceInfo
    first_seen: datetime
    last_used_at: datetime
    current: bool


class SessionService:
    def __init__(self, session: AsyncSession, redis: Redis, settings: Settings):
        self.s = session
        self.redis = redis
        self.settings = settings

    async def current_family(self, user_id: uuid.UUID, session_id: uuid.UUID) -> uuid.UUID | None:
        return await self.s.scalar(
            select(Session.family_id).where(Session.id == session_id, Session.user_id == user_id)
        )

    async def list_devices(
        self, user: User, current_session_id: uuid.UUID, request_user_agent: str | None = None
    ) -> list[SessionView]:
        now = datetime.now(UTC)
        current = await self.current_family(user.id, current_session_id)
        live = list(
            await self.s.execute(
                select(Session, Device)
                .outerjoin(Device, Device.id == Session.device_id)
                .where(
                    Session.user_id == user.id,
                    Session.revoked_at.is_(None),
                    Session.expires_at > now,
                )
            )
        )
        if not live:
            return []
        spans = {
            family: (first, last)
            for family, first, last in await self.s.execute(
                select(
                    Session.family_id,
                    func.min(Session.created_at),
                    func.max(func.coalesce(Session.last_used_at, Session.created_at)),
                )
                .where(
                    Session.user_id == user.id,
                    Session.family_id.in_({x.family_id for x, _ in live}),
                )
                .group_by(Session.family_id)
            )
        }
        views: dict[uuid.UUID, SessionView] = {}
        for row, device in live:
            first, last = spans[row.family_id]
            is_current = row.family_id == current
            if device is not None:
                info = describe_device(device.platform, device.user_agent)
                first = min(first, device.first_seen)
            elif is_current:
                info = describe_device("web", request_user_agent)
            else:
                info = describe_device("other", None)
            seen = views.get(row.family_id)
            if seen is None or last > seen.last_used_at:
                views[row.family_id] = SessionView(row.family_id, info, first, last, is_current)
        return sorted(views.values(), key=lambda v: (not v.current, -v.last_used_at.timestamp()))

    async def revoke(self, user: User, family_id: uuid.UUID, current_session_id: uuid.UUID) -> None:
        if family_id == await self.current_family(user.id, current_session_id):
            raise CurrentSessionError("this is the device you are using: sign out instead")
        live = await self.s.scalar(
            select(Session.id).where(
                Session.user_id == user.id,
                Session.family_id == family_id,
                Session.revoked_at.is_(None),
                Session.expires_at > datetime.now(UTC),
            )
        )
        if live is None:
            raise SessionNotFoundError("no such signed-in device")
        await self._revoke_families(user.id, [family_id], REVOKED_BY_USER)

    async def revoke_others(
        self, user: User, current_session_id: uuid.UUID, reason: str = REVOKED_OTHERS
    ) -> int:
        current = await self.current_family(user.id, current_session_id)
        stmt = select(Session.family_id).where(
            Session.user_id == user.id, Session.revoked_at.is_(None)
        )
        if current is not None:
            stmt = stmt.where(Session.family_id != current)
        families = list(dict.fromkeys(await self.s.scalars(stmt)))
        await self._revoke_families(user.id, families, reason)
        return len(families)

    async def revoke_all(self, user: User, reason: str) -> int:
        families = list(
            dict.fromkeys(
                await self.s.scalars(
                    select(Session.family_id).where(
                        Session.user_id == user.id, Session.revoked_at.is_(None)
                    )
                )
            )
        )
        await self._revoke_families(user.id, families, reason)
        return len(families)

    async def _revoke_families(
        self, user_id: uuid.UUID, family_ids: list[uuid.UUID], reason: str
    ) -> None:
        if not family_ids:
            return
        now = datetime.now(UTC)
        ttl = self.settings.access_token_ttl_minutes * 60
        recent = now - timedelta(seconds=ttl) - _SLACK
        rows = await self.s.scalars(
            select(Session).where(
                Session.user_id == user_id,
                Session.family_id.in_(family_ids),
                or_(Session.revoked_at.is_(None), Session.created_at > recent),
            )
        )
        for row in rows:
            if row.revoked_at is None:
                row.revoked_at = now
                row.revoked_reason = reason
            await self.redis.set(revoked_key(row.id), "1", ex=ttl + int(_SLACK.total_seconds()))
        await revoke_push_devices(self.s, user_id, reason, family_ids, now=now)
        await self.s.flush()
