"""A store's state: pause / resume, close with an SMS code / reopen (build map ACC-8).

- **Pause** (`open` -> `paused`): the store and its products stay on the Marché and its page, but
  nobody can add them to a basket or place a new order (`409 store_paused`, `common.py`); the
  orders already placed go on. **Resume** puts it back to `open`. A pause records its source
  (`owner` here; `holiday` for planned holidays, `holidays.py`); resuming a store its holidays
  paused ends those holidays.
- **Close** (`open` or `paused` -> `closed`): the owner types the store's name (case and spaces
  ignored) and the 6-digit code texted to HER OWN number (OTP purpose `store_close`, bound to the
  account and the store in Redis like the phone change). Its products leave the Marché, no new
  order (`409 store_closed`), the orders in progress go on to the end, and the store's page stays
  public with its facts, reviews and disputes (state "closed"). Nothing of the facts record, the
  reviews or the disputes is touched: they never disappear. Its products stay in the baskets as
  "plus en vente" (`available: false`, reason `store_closed`, market_orders/basket.py): they cannot
  be ordered, the buyer takes them out, and they come back if the store reopens.
- **Reopen** (`closed` -> `open`) within `store_reopen_days` of the closing.

Every change writes a `store_detail_changes` row (field `status`) and, for a closing or a reopening,
an audit row.
"""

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

PURPOSE = "store_close"  # OTP purpose: a code of another purpose never works here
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
    """A name for comparing: case and spaces ignored ("Chic  Store" = "chicstore")."""
    return "".join(unicodedata.normalize("NFKC", text).split()).casefold()


def _key(challenge_id: uuid.UUID) -> str:
    return f"store_close:{challenge_id}"


class StoreLifecycleService:
    def __init__(self, auth: AuthService):
        self.auth = auth
        self.s = auth.s
        self.redis = auth.redis
        self.crypto = auth.crypto

    # ---------- pause / resume ----------

    async def pause(self, user: User) -> StoreSettingsOut:
        """`open` -> `paused`. `409 store_not_open` for any other state."""
        ref, details = await self._locked(user)
        if details is None or details.status != OPEN:
            raise StoreNotOpenError("only an open store can be paused")
        details.status, details.paused_at = PAUSED, datetime.now(UTC)
        details.pause_source = "owner"  # her own pause: the end of planned holidays keeps it
        log_change(self.s, ref.profile.id, user, "status", OPEN, PAUSED)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)

    async def resume(self, user: User) -> StoreSettingsOut:
        """`paused` -> `open`. `409 store_not_paused` for any other state."""
        ref, details = await self._locked(user)
        if details is None or details.status != PAUSED:
            raise StoreNotPausedError("the store is not paused")
        if details.pause_source == "holiday" and details.holiday_from is not None:
            # back before the end of her planned holidays: they end now (else they pause it again)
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

    # ---------- close ----------

    async def close_start(self, user: User, ip: str | None) -> tuple[uuid.UUID, datetime]:
        """Texts a code to the owner's own number (the account's phone, never the store's business
        number). Returns (challenge id, when the code expires). `409 store_not_open` /
        `409 store_closed`, `429 rate_limited` (the sign-up's code limits)."""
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
        """The name and the code close the store. The name is checked first: a typo does not burn
        the code. `409 store_not_open` / `409 store_closed`, `422 name_mismatch`, `401 otp_invalid`
        (wrong code, expired, replaced by a newer one, or not this account's), `401 otp_locked`."""
        ref, details = await self._locked(user)
        self._can_close(details)
        assert details is not None
        shown = details.name or ref.profile.current_handle or ref.profile.url or ""
        if not squash(name) or squash(name) != squash(shown):
            raise NameMismatchError("type the store's name as it is written")
        await self._check_code(user, ref, challenge_id, code)

        # the check may have committed the attempt: take the row again, locked
        details = await details_for_update(self.s, ref.profile.id, user)
        assert details is not None
        self._can_close(details)
        old, now = details.status, datetime.now(UTC)
        details.status, details.closed_at, details.paused_at = CLOSED, now, None
        details.pause_source = None
        if details.holiday_from is not None:  # a closed store plans no holidays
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

    # ---------- reopen ----------

    async def reopen(self, user: User) -> StoreSettingsOut:
        """`closed` -> `open` within `store_reopen_days` of the closing. `409 store_not_closed`,
        `409 reopen_window_over`."""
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

    # ---------- internals ----------

    async def _locked(self, user: User) -> tuple[MyStoreRef, StoreDetails | None]:
        """The verified store (`404 no_store`, `403 store_not_verified`) and its details row,
        locked: two clicks never change the state twice."""
        ref = await require_my_verified_store(self.s, user)
        return ref, await details_for_update(self.s, ref.profile.id, user)

    @staticmethod
    def _can_close(details: StoreDetails | None) -> None:
        if details is not None and details.status == CLOSED:
            raise StoreClosedError
        if details is None or details.status not in (OPEN, PAUSED):
            raise StoreNotOpenError("only an open or paused store can be closed")

    async def _newest(self, phone: str) -> OtpChallenge | None:
        """The newest live code of this purpose for the number (the one a code may open)."""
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
        await self.auth.check_phone_code(phone, code, PURPOSE)  # consumes it; wrong: otp_invalid
        await self.redis.delete(_key(challenge_id))
