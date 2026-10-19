import json
import unicodedata
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.api.v1.store_settings_schemas import StoreSettingsOut
from app.core.errors import ValidationFailedError
from app.models.stores import StoreDetails
from app.models.users import OtpChallenge, User
from app.services.account.profile import own_phone
from app.services.audit import audit
from app.services.auth import AuthError, AuthService
from app.services.claims import ConflictError
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.settings import get_setting
from app.services.store_settings.common import CLOSED, PAUSED, StoreClosedError
from app.services.store_settings.view import details_for_update, log_change, present
from app.services.store_setup import StoreNotOpenError

PURPOSE = "store_close"
OPEN = "open"


class StoreNotPausedError(ConflictError):
    code = "store_not_paused"


class StoreNotClosedError(ConflictError):
    code = "store_not_closed"


class ReopenWindowOverError(ConflictError):
    code = "reopen_window_over"


class NameMismatchError(ValidationFailedError):
    code = "name_mismatch"


def squash(text: str) -> str:
    return "".join(unicodedata.normalize("NFKC", text).split()).casefold()


def _key(challenge_id: uuid.UUID) -> str:
    return f"store_close:{challenge_id}"


class StoreLifecycleService:
    def __init__(self, auth: AuthService):
        self.auth = auth
        self.s = auth.s
        self.redis = auth.redis
        self.crypto = auth.crypto

    async def pause(self, user: User) -> StoreSettingsOut:
        ref, details = await self._locked(user)
        if details is None or details.status != OPEN:
            raise StoreNotOpenError("only an open store can be paused")
        details.status, details.paused_at = PAUSED, datetime.now(UTC)
        details.pause_source = "owner"
        log_change(self.s, ref.profile.id, user, "status", OPEN, PAUSED)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)

    async def resume(self, user: User) -> StoreSettingsOut:
        ref, details = await self._locked(user)
        if details is None or details.status != PAUSED:
            raise StoreNotPausedError("the store is not paused")
        if details.pause_source == "holiday" and details.holiday_from is not None:
            old = {
                "first_day": details.holiday_from.isoformat(),
                "last_day": details.holiday_until.isoformat() if details.holiday_until else None,
            }
            log_change(self.s, ref.profile.id, user, "holidays", old, None)
            details.holiday_from = details.holiday_until = None
        details.status, details.paused_at, details.pause_source = OPEN, None, None
        log_change(self.s, ref.profile.id, user, "status", PAUSED, OPEN)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)

    async def close_start(self, user: User, ip: str | None) -> tuple[uuid.UUID, datetime]:
        ref, details = await self._locked(user)
        self._can_close(details)
        phone = await own_phone(self.s, self.crypto, user)
        _, ttl = await self.auth.send_phone_code(phone, PURPOSE, ip, tunisian_only=True)
        challenge = await self._newest(phone)
        assert challenge is not None
        bound = {"user": str(user.id), "profile": str(ref.profile.id)}
        await self.redis.set(_key(challenge.id), json.dumps(bound), ex=ttl + 60)
        return challenge.id, challenge.expires_at

    async def close(
        self, user: User, challenge_id: uuid.UUID, code: str, name: str
    ) -> StoreSettingsOut:
        ref, details = await self._locked(user)
        self._can_close(details)
        assert details is not None
        shown = details.name or ref.profile.current_handle or ref.profile.url or ""
        if not squash(name) or squash(name) != squash(shown):
            raise NameMismatchError("type the store's name as it is written")
        await self._check_code(user, ref, challenge_id, code)

        details = await details_for_update(self.s, ref.profile.id, user)
        assert details is not None
        self._can_close(details)
        old, now = details.status, datetime.now(UTC)
        details.status, details.closed_at, details.paused_at = CLOSED, now, None
        details.pause_source = None
        if details.holiday_from is not None:
            log_change(
                self.s,
                ref.profile.id,
                user,
                "holidays",
                {
                    "first_day": details.holiday_from.isoformat(),
                    "last_day": details.holiday_until.isoformat()
                    if details.holiday_until
                    else None,
                },
                None,
            )
            details.holiday_from = details.holiday_until = None
        log_change(self.s, ref.profile.id, user, "status", old, CLOSED)
        audit(self.s, user.id, "store.closed", "store", ref.profile.id)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)

    async def reopen(self, user: User) -> StoreSettingsOut:
        ref, details = await self._locked(user)
        if details is None or details.status != CLOSED:
            raise StoreNotClosedError("the store is not closed")
        days = int(await get_setting(self.s, "store_reopen_days"))
        if details.closed_at is None or details.closed_at + timedelta(days=days) < datetime.now(
            UTC
        ):
            raise ReopenWindowOverError(f"a store can be reopened for {days} days after it closed")
        details.status, details.closed_at = OPEN, None
        log_change(self.s, ref.profile.id, user, "status", CLOSED, OPEN)
        audit(self.s, user.id, "store.reopened", "store", ref.profile.id)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)

    async def _locked(self, user: User) -> tuple[MyStoreRef, StoreDetails | None]:
        ref = await require_my_verified_store(self.s, user)
        return ref, await details_for_update(self.s, ref.profile.id, user)

    @staticmethod
    def _can_close(details: StoreDetails | None) -> None:
        if details is not None and details.status == CLOSED:
            raise StoreClosedError
        if details is None or details.status not in (OPEN, PAUSED):
            raise StoreNotOpenError("only an open or paused store can be closed")

    async def _newest(self, phone: str) -> OtpChallenge | None:
        return await self.s.scalar(
            select(OtpChallenge)
            .where(
                OtpChallenge.phone_hmac == self.crypto.hmac("phone", phone),
                OtpChallenge.purpose == PURPOSE,
                OtpChallenge.consumed_at.is_(None),
                OtpChallenge.expires_at > datetime.now(UTC),
            )
            .order_by(OtpChallenge.created_at.desc())
            .limit(1)
        )

    async def _check_code(
        self, user: User, ref: MyStoreRef, challenge_id: uuid.UUID, code: str
    ) -> None:
        gone = AuthError("code expired or not requested", code="otp_invalid")
        raw = await self.redis.get(_key(challenge_id))
        if raw is None:
            raise gone
        bound = json.loads(raw)
        if bound["user"] != str(user.id) or bound["profile"] != str(ref.profile.id):
            raise gone
        phone = await own_phone(self.s, self.crypto, user)
        newest = await self._newest(phone)
        if newest is None or newest.id != challenge_id:
            raise gone
        await self.auth.check_phone_code(phone, code, PURPOSE)
        await self.redis.delete(_key(challenge_id))
