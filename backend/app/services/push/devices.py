import re
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import exists, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.users import PushDevice, Session
from app.services.settings import get_setting

TOKEN_PATTERN = re.compile(r"^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,200}\]$")
PLATFORMS = ("android", "ios")

UNREGISTERED = "unregistered"
REPLACED = "replaced"
TOO_MANY = "too_many"
DEVICE_NOT_REGISTERED = "device_not_registered"
SESSION_ENDED = "session_ended"


class InvalidPushTokenError(ValidationFailedError):
    code = "invalid_push_token"


class PushDeviceNotFoundError(NotFoundError):
    code = "push_device_not_found"


class NotSignedInError(AppError):
    status_code = 401
    code = "unauthorized"


def valid_token(token: str) -> bool:
    return bool(TOKEN_PATTERN.match(token))


def _live_session(now: datetime):
    return exists().where(
        Session.family_id == PushDevice.session_family_id,
        Session.user_id == PushDevice.user_id,
        Session.revoked_at.is_(None),
        Session.expires_at > now,
    )


def stop_device(device: PushDevice, reason: str, now: datetime) -> None:
    device.revoked_at = now
    device.revoked_reason = reason[:32]


async def register(
    s: AsyncSession,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    token: str,
    platform: str,
    *,
    now: datetime | None = None,
) -> tuple[PushDevice, bool]:
    token = token.strip()
    if not valid_token(token):
        raise InvalidPushTokenError("not an Expo push token (ExponentPushToken[...])")
    if platform not in PLATFORMS:
        raise ValidationFailedError("the platform is android or ios")
    now = now or datetime.now(UTC)
    row = (
        await s.execute(
            select(Session.family_id, Session.device_id).where(
                Session.id == session_id, Session.user_id == user_id
            )
        )
    ).first()
    if row is None:
        raise NotSignedInError("not signed in")
    family_id, device_id = row
    live = await s.scalar(
        select(PushDevice)
        .where(PushDevice.token == token, PushDevice.revoked_at.is_(None))
        .with_for_update()
    )
    if live is not None and live.user_id == user_id and live.session_family_id == family_id:
        _touch(live, platform, device_id, now)
        await s.flush()
        return live, False
    if live is not None:
        stop_device(live, REPLACED, now)
    await s.execute(
        update(PushDevice)
        .where(
            PushDevice.user_id == user_id,
            PushDevice.session_family_id == family_id,
            PushDevice.revoked_at.is_(None),
            PushDevice.token != token,
        )
        .values(revoked_at=now, revoked_reason=REPLACED)
        .execution_options(synchronize_session="fetch")
    )
    await s.flush()
    device = PushDevice(
        user_id=user_id,
        token=token,
        platform=platform,
        device_id=device_id,
        session_family_id=family_id,
        created_at=now,
        last_seen_at=now,
    )
    try:
        async with s.begin_nested():
            s.add(device)
    except IntegrityError:
        same = await s.scalar(
            select(PushDevice).where(PushDevice.token == token, PushDevice.revoked_at.is_(None))
        )
        if same is None or same.user_id != user_id or same.session_family_id != family_id:
            raise
        _touch(same, platform, device_id, now)
        await s.flush()
        return same, False
    await _keep_at_most(s, user_id, now)
    return device, True


def _touch(device: PushDevice, platform: str, device_id: uuid.UUID | None, now: datetime) -> None:
    device.last_seen_at = now
    device.platform = platform
    if device_id is not None:
        device.device_id = device_id


async def _keep_at_most(s: AsyncSession, user_id: uuid.UUID, now: datetime) -> None:
    most = int(await get_setting(s, "push_devices_per_user_max"))
    live = list(
        await s.scalars(
            select(PushDevice)
            .where(PushDevice.user_id == user_id, PushDevice.revoked_at.is_(None))
            .order_by(PushDevice.last_seen_at.desc(), PushDevice.created_at.desc())
        )
    )
    for extra in live[max(most, 1) :]:
        stop_device(extra, TOO_MANY, now)
    await s.flush()


async def unregister(
    s: AsyncSession, user_id: uuid.UUID, key: str, *, now: datetime | None = None
) -> None:
    now = now or datetime.now(UTC)
    try:
        condition = PushDevice.id == uuid.UUID(key)
    except ValueError:
        if not valid_token(key.strip()):
            raise InvalidPushTokenError("not an Expo push token, nor a push device id") from None
        condition = PushDevice.token == key.strip()
    rows = list(await s.scalars(select(PushDevice).where(PushDevice.user_id == user_id, condition)))
    if not rows:
        raise PushDeviceNotFoundError("no such push device")
    for row in rows:
        if row.revoked_at is None:
            stop_device(row, UNREGISTERED, now)
    await s.flush()


async def revoke_push_devices(
    s: AsyncSession,
    user_id: uuid.UUID,
    reason: str,
    family_ids: Iterable[uuid.UUID] | None = None,
    *,
    now: datetime | None = None,
) -> int:
    stmt = update(PushDevice).where(PushDevice.user_id == user_id, PushDevice.revoked_at.is_(None))
    if family_ids is not None:
        families = list(dict.fromkeys(family_ids))
        if not families:
            return 0
        stmt = stmt.where(PushDevice.session_family_id.in_(families))
    result = await s.execute(
        stmt.values(
            revoked_at=now or datetime.now(UTC), revoked_reason=reason[:32]
        ).execution_options(synchronize_session="fetch")
    )
    return result.rowcount or 0


async def reachable(s: AsyncSession, user_id: uuid.UUID, *, now: datetime | None = None) -> bool:
    if not await get_setting(s, "push_enabled"):
        return False
    now = now or datetime.now(UTC)
    found = await s.scalar(
        select(
            exists().where(
                PushDevice.user_id == user_id,
                PushDevice.revoked_at.is_(None),
                _live_session(now),
            )
        )
    )
    return bool(found)


async def live_devices(
    s: AsyncSession, user_id: uuid.UUID, *, now: datetime | None = None
) -> list[PushDevice]:
    now = now or datetime.now(UTC)
    rows = (
        await s.execute(
            select(PushDevice, _live_session(now).label("signed_in"))
            .where(PushDevice.user_id == user_id, PushDevice.revoked_at.is_(None))
            .order_by(PushDevice.created_at)
        )
    ).all()
    out: list[PushDevice] = []
    for device, signed_in in rows:
        if signed_in:
            out.append(device)
        else:
            stop_device(device, SESSION_ENDED, now)
    return out
