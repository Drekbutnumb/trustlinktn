"""Changing the sign-in phone (ACC-3): an SMS code to the NEW number, then the account moves.

`start` refuses a number that is not Tunisian, is already hers, or belongs to another account, then
texts a 6-digit code (OTP purpose `change_phone`, the sign-up's limits) to the NEW number and gives
back the challenge. `verify` takes the challenge and the code back, signed in as the same account:
the account then points at the new number's identifier (HMAC + encrypted like every phone), the OLD
number gets a notice SMS, and an audit row records the move (identifier ids, never the numbers).

The challenge is bound to the account in Redis (`phone_change:<challenge id>`: the account and the
new number, encrypted) because an OTP challenge row holds only the number's HMAC. Only the newest
code of a number works, so only the newest challenge does.

The old number's identifier stays in the identity graph (claims about that number are about the
number, not about her); the links that say "this phone and this store are one person"
(`owner_linked`) move to the new number.
"""

import base64
import json
import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import or_, select

from app.core.errors import ValidationFailedError
from app.core.rate_limit import hit
from app.models.identity import Identifier, IdentifierEdge
from app.models.users import OtpChallenge, User
from app.services.account.profile import own_phone
from app.services.audit import audit
from app.services.auth import AuthError, AuthService
from app.services.claims import ConflictError
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.settings import get_setting
from app.services.signup import find_user_by_phone

logger = logging.getLogger(__name__)

PURPOSE = "change_phone"  # OTP purpose: a code of another purpose never works here
OWNER_EDGE = "owner_linked"

# The notice to the OLD number: neutral, no code, only the end of the new number.
NOTICES: dict[str, str] = {
    "fr": (
        "TrustLinkTN : le numéro de connexion de votre compte vient d'être remplacé par {new}. "
        "Si ce n'est pas vous, contactez TrustLinkTN."
    ),
    "en": (
        "TrustLinkTN: the sign-in number of your account was just replaced by {new}. "
        "If this was not you, contact TrustLinkTN."
    ),
    "ar": (
        "TrustLinkTN: تم استبدال رقم دخول حسابك بالرقم {new} للتو. "
        "إذا لم تكن أنت، تواصل مع TrustLinkTN."
    ),
}


class PhoneTakenError(ConflictError):
    code = "phone_taken"


class PhoneUnchangedError(ConflictError):
    code = "phone_unchanged"


def _key(challenge_id: uuid.UUID) -> str:
    return f"phone_change:{challenge_id}"


class PhoneChangeService:
    def __init__(self, auth: AuthService):
        self.auth = auth
        self.s = auth.s
        self.redis = auth.redis
        self.crypto = auth.crypto

    async def start(self, user: User, raw_phone: str, ip: str | None) -> tuple[uuid.UUID, datetime]:
        """Texts a code to the new number. Returns (challenge id, when the code expires).
        Errors: `422 invalid_identifier`, `422 phone_not_tunisian`, `409 phone_unchanged`, `409
        phone_taken` (another account has it), `429 rate_limited` (`phone_change_per_user_day`,
        and the code limits of the sign-up)."""
        phone = normalize_phone(raw_phone)
        if not phone.startswith("+216"):
            raise ValidationFailedError("only Tunisian numbers (+216)", code="phone_not_tunisian")
        # Every try counts, so asking about other people's numbers is limited too.
        limit = int(await get_setting(self.s, "phone_change_per_user_day"))
        await hit(self.redis, f"phone_change:user:{user.id}", limit, 86_400)
        if phone == await own_phone(self.s, self.crypto, user):
            raise PhoneUnchangedError("this is already the number of your account")
        other = await find_user_by_phone(self.s, self.crypto, phone)
        if other is not None and other.id != user.id:
            raise PhoneTakenError("this number already has an account")

        _, ttl = await self.auth.send_phone_code(phone, PURPOSE, ip, tunisian_only=True)
        challenge = await self._newest(phone)
        assert challenge is not None
        bound = {"user": str(user.id), "enc": self._seal(phone)}
        await self.redis.set(_key(challenge.id), json.dumps(bound), ex=ttl + 60)
        return challenge.id, challenge.expires_at

    async def verify(self, user: User, challenge_id: uuid.UUID, code: str) -> str:
        """The code proves the new number: the account moves to it. Returns the new number
        (E.164). Errors: `401 otp_invalid` (wrong code, expired, replaced by a newer one, or not
        this account's), `401 otp_locked`, `409 phone_taken` (taken meanwhile)."""
        gone = AuthError("code expired or not requested", code="otp_invalid")
        raw = await self.redis.get(_key(challenge_id))
        if raw is None:
            raise gone
        bound = json.loads(raw)
        if bound["user"] != str(user.id):
            raise gone
        phone = self._open(bound["enc"])
        newest = await self._newest(phone)
        if newest is None or newest.id != challenge_id:
            raise gone
        await self.auth.check_phone_code(phone, code, PURPOSE)  # consumes it; wrong: otp_invalid
        await self.redis.delete(_key(challenge_id))

        locked = await self.s.get(User, user.id, with_for_update=True, populate_existing=True)
        assert locked is not None
        old = await self.s.get_one(Identifier, locked.phone_identifier_id)
        old_phone = self.crypto.decrypt(old.value_encrypted, aad=old.type_code)
        if old_phone == phone:
            return phone
        other = await find_user_by_phone(self.s, self.crypto, phone)
        if other is not None and other.id != locked.id:
            raise PhoneTakenError("this number already has an account")

        identity = IdentityService(self.s, self.crypto)
        new, _ = await identity.add("phone", phone, source="phone_change")
        locked.phone_identifier_id = new.id
        await self.s.flush()
        await self._move_owner_links(identity, old.id, new.id)
        audit(
            self.s,
            locked.id,
            "account.phone_changed",
            "user",
            locked.id,
            {"old_identifier_id": str(old.id), "new_identifier_id": str(new.id)},
        )
        await self.s.flush()
        await self._tell_old_number(old_phone, phone, locked.language)
        return phone

    # ---------- internals ----------

    async def _newest(self, phone: str) -> OtpChallenge | None:
        """The newest live challenge of this purpose for the number (the one a code may open)."""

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

    def _seal(self, phone: str) -> str:
        return base64.b64encode(self.crypto.encrypt(phone, aad="phone")).decode()

    def _open(self, sealed: str) -> str:
        return self.crypto.decrypt(base64.b64decode(sealed), aad="phone")

    async def _move_owner_links(
        self, identity: IdentityService, old_id: uuid.UUID, new_id: uuid.UUID
    ) -> None:
        """ "This phone and this store are one person" now says it of the new number."""
        edges = list(
            await self.s.scalars(
                select(IdentifierEdge).where(
                    IdentifierEdge.reason_code == OWNER_EDGE,
                    IdentifierEdge.status != "removed",
                    or_(
                        IdentifierEdge.identifier_a_id == old_id,
                        IdentifierEdge.identifier_b_id == old_id,
                    ),
                )
            )
        )
        for edge in edges:
            other = edge.identifier_b_id if edge.identifier_a_id == old_id else edge.identifier_a_id
            await identity.add_edge(
                new_id,
                other,
                OWNER_EDGE,
                source_type=edge.source_type,
                source_id=edge.source_id,
                respect_removed=False,  # her own decision, taken with a code
            )
            await identity.remove_edge(edge.id, reason="the owner changed phone")

    async def _tell_old_number(self, old_phone: str, new_phone: str, language: str) -> None:
        """Best effort: a failed notice never undoes the change."""
        text = NOTICES.get(language, NOTICES["fr"]).format(new=mask_phone(new_phone))
        try:
            await self.auth.sms.send(old_phone, text)
        except Exception as exc:
            logger.warning("phone change: notice not sent: %r", exc)
