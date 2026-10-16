"""The phones of the app that get push notifications (`push_devices`): register, stop, find.

A phone registers its Expo push token after the sign-in (`POST /me/push-devices`); the row belongs
to that sign-in (the family of refresh tokens of the access token that made the request, and its
device key when it sent one). Registering again is a no-op that says "still here" (`last_seen_at`).

One live row per token: the same token sent by another sign-in (the phone signed in to another
account, or again after a sign-out the app did not tell us about) stops the older row first, so a
phone only ever gets the pushes of the account signed in on it. A sign-in that sends a new token
(Google / Apple renewed it) stops its previous one. At most `push_devices_per_user_max` live rows
per account: one more stops the one seen longest ago.

A row stops (`revoked_at` + `revoked_reason`, the row stays) when the app says so (`DELETE
/me/push-devices/{token or id}`), when its sign-in ends (the sign-out, a device signed out from the
settings, the other devices signed out, a suspension, an account deletion asked for: the reason of
the session is kept), when Expo answers `DeviceNotRegistered`, or when its sign-in expired.
A push goes only to a live row whose sign-in is still live.
"""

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

# Why a row stopped (`revoked_reason`); a sign-in that ended gives its own reason ("logout"...).
UNREGISTERED = "unregistered"  # the app said this phone stops
REPLACED = "replaced"  # the token moved to another sign-in, or this sign-in got a new token
TOO_MANY = "too_many"  # over `push_devices_per_user_max`
DEVICE_NOT_REGISTERED = "device_not_registered"  # Expo: the app is gone from the phone
SESSION_ENDED = "session_ended"  # the sign-in expired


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
    """The sign-in of a push row is still live (a refresh token of its family not revoked and not
    expired): correlated with the `PushDevice` of the outer query."""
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
    """Registers (or refreshes) the token of the phone signed in with `session_id`. Returns (the
    live row, True when it was written now). The caller commits.

    Errors: `422 invalid_push_token` (not `ExponentPushToken[...]` / `ExpoPushToken[...]`),
    `422 invalid_input` (a platform other than android / ios)."""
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
    if live is not None:  # another sign-in had this phone: it stops getting pushes
        stop_device(live, REPLACED, now)
    # This sign-in's previous token (the phone got a new one) stops.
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
    await s.flush()  # the old live row of the token is stopped before the new one is written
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
        # The same phone registered in a parallel request a moment ago: that row is the one.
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
    """This phone stops getting pushes: `key` is the token, or the id `register` returned. Saying
    it again is fine (the row is already stopped). The caller commits.

    Errors: `404 push_device_not_found` (no row of hers), `422 invalid_push_token`."""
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
    """Stops the live rows of these sign-ins (`family_ids`), or of every sign-in of the account
    (None): the sign-ins ended. Returns how many. The caller commits."""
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
    """A push to this account can go somewhere: push is on (setting `push_enabled`) and one of her
    phones is registered with a live sign-in. Asked before a push job is written."""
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
    """Her phones a push goes to now. A live row whose sign-in expired is stopped on the way
    (`session_ended`)."""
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
