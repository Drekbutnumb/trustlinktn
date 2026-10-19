import base64
import hmac
import json
import logging
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.core.rate_limit import hit
from app.core.tz import TUNIS
from app.models.users import User
from app.services.audit import audit
from app.services.claims import ConflictError
from app.services.email import EmailSender, decrypt_email, email_hmac, encrypt_email
from app.services.email_verification import (
    EmailCodeInvalidError,
    EmailTokenInvalidError,
    code_hash,
    plain_code,
    token_hash,
)
from app.services.native_store import NativeStoreService
from app.services.settings import get_setting
from app.services.signup import EmailTakenError, validate_email

logger = logging.getLogger(__name__)

LINK_PATH = "/settings/account?email_token={token}"

MESSAGES: dict[str, tuple[str, str]] = {
    "fr": (
        "Confirmez votre nouvelle adresse e-mail - TrustLinkTN",
        "Bonjour,\n\n"
        "Pour utiliser cette adresse e-mail sur TrustLinkTN, ouvrez ce lien :\n"
        "{link}\n\n"
        "Ou saisissez ce code dans l'application : {code}\n\n"
        "Le lien et le code sont valables {hours} heures. L'adresse du compte ne change "
        "qu'après cette confirmation. Si vous n'avez rien demandé, ignorez ce message.",
    ),
    "en": (
        "Confirm your new email address - TrustLinkTN",
        "Hello,\n\n"
        "To use this email address on TrustLinkTN, open this link:\n"
        "{link}\n\n"
        "Or enter this code in the app: {code}\n\n"
        "The link and the code work for {hours} hours. The account's address only changes "
        "after this confirmation. If you did not ask for it, ignore this message.",
    ),
    "ar": (
        "تأكيد عنوان بريدك الإلكتروني الجديد - TrustLinkTN",
        "مرحبا،\n\n"
        "لاستعمال هذا البريد الإلكتروني على TrustLinkTN، افتح هذا الرابط:\n"
        "{link}\n\n"
        "أو أدخل هذا الرمز في التطبيق: {code}\n\n"
        "الرابط والرمز صالحان لمدة {hours} ساعة. لا يتغير بريد الحساب إلا بعد هذا التأكيد. "
        "إذا لم تطلب ذلك، تجاهل هذه الرسالة.",
    ),
}


OLD_ADDRESS_NOTICES: dict[str, tuple[str, str]] = {
    "fr": (
        "L'adresse e-mail de votre compte a changé - TrustLinkTN",
        "Bonjour,\n\n"
        "L'adresse e-mail de votre compte TrustLinkTN a été changée le {when}. Cette adresse "
        "n'est plus celle du compte.\n\n"
        "Si ce n'est pas vous, contactez un modérateur de TrustLinkTN.",
    ),
    "en": (
        "The email address of your account changed - TrustLinkTN",
        "Hello,\n\n"
        "The email address of your TrustLinkTN account was changed on {when}. This address is "
        "no longer the account's.\n\n"
        "If this was not you, contact a TrustLinkTN moderator.",
    ),
    "ar": (
        "تم تغيير عنوان البريد الإلكتروني لحسابك - TrustLinkTN",
        "مرحبا،\n\n"
        "تم تغيير عنوان البريد الإلكتروني لحسابك على TrustLinkTN بتاريخ {when}. "
        "لم يعد هذا العنوان عنوان الحساب.\n\n"
        "إذا لم تكن أنت، تواصل مع أحد مشرفي TrustLinkTN.",
    ),
}


class EmailUnchangedError(ConflictError):
    code = "email_unchanged"


@dataclass
class EmailChanged:
    email: str
    native_store_verified: bool


def _key(user_id: uuid.UUID) -> str:
    return f"email_change:{user_id}"


class EmailChangeService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis,
        crypto: IdentifierCrypto,
        sender: EmailSender,
        settings: Settings,
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.sender = sender
        self.settings = settings

    async def start(self, user: User, raw_email: str) -> None:
        email = validate_email(raw_email)
        digest = email_hmac(self.crypto, email)
        limit = int(await get_setting(self.s, "email_change_per_user_hour"))
        await hit(self.redis, f"email_change:user:{user.id}", limit, 3600)
        if digest == user.email_hmac:
            raise EmailUnchangedError("this is already the address of your account")
        await self._ensure_free(digest, user.id)

        hours = int(await get_setting(self.s, "email_token_ttl_hours"))
        token = secrets.token_urlsafe(32)
        code = f"{secrets.randbelow(10**6):06d}"
        record = {
            "hmac": digest.hex(),
            "enc": base64.b64encode(encrypt_email(self.crypto, email)).decode(),
            "token": token_hash(token).hex(),
            "code": code_hash(user.id, code).hex(),
        }
        await self.redis.set(_key(user.id), json.dumps(record), ex=hours * 3600)
        link = self.settings.public_base_url.rstrip("/") + LINK_PATH.format(token=token)
        subject, body = MESSAGES.get(user.language, MESSAGES["fr"])
        try:
            await self.sender.send(email, subject, body.format(link=link, code=code, hours=hours))
        except Exception:
            await self.redis.delete(_key(user.id))
            raise

    async def confirm(
        self, user: User, *, token: str | None = None, code: str | None = None
    ) -> EmailChanged:
        by_code = code is not None
        invalid = EmailCodeInvalidError if by_code else EmailTokenInvalidError
        tries = int(await get_setting(self.s, "email_code_tries_per_hour"))
        await hit(self.redis, f"email_change_confirm:user:{user.id}", tries, 3600)
        raw = await self.redis.get(_key(user.id))
        if raw is None:
            raise invalid("this link or code is not valid (or expired)")
        record = json.loads(raw)
        if by_code:
            given = code_hash(user.id, plain_code(code or "")).hex()
            wanted = record["code"]
        else:
            given = token_hash(token or "").hex()
            wanted = record["token"]
        if not hmac.compare_digest(given, wanted):
            raise invalid("this link or code is not valid (or expired)")
        if not await self.redis.delete(_key(user.id)):
            raise invalid("this link or code is not valid (or expired)")

        digest = bytes.fromhex(record["hmac"])
        await self._ensure_free(digest, user.id)
        locked = await self.s.get(User, user.id, with_for_update=True, populate_existing=True)
        assert locked is not None
        old_blob = locked.email_encrypted
        now = datetime.now(UTC)
        locked.email_hmac = digest
        locked.email_encrypted = base64.b64decode(record["enc"])
        locked.email_verified_at = now
        audit(self.s, locked.id, "account.email_changed", "user", locked.id)
        await self.s.flush()
        verified = await NativeStoreService(self.s, self.crypto).verify_by_email(locked)
        await self._tell_old_address(old_blob, locked.language, now)
        return EmailChanged(decrypt_email(self.crypto, locked.email_encrypted), verified)

    async def _tell_old_address(
        self, old_blob: bytes | None, language: str, when: datetime
    ) -> None:
        if old_blob is None:
            return
        subject, body = OLD_ADDRESS_NOTICES.get(language, OLD_ADDRESS_NOTICES["fr"])
        try:
            old = decrypt_email(self.crypto, old_blob)
            await self.sender.send(
                old, subject, body.format(when=when.astimezone(TUNIS).strftime("%d/%m/%Y %H:%M"))
            )
        except Exception as exc:
            logger.warning("email change: notice to the old address not sent: %r", exc)

    async def _ensure_free(self, digest: bytes, user_id: uuid.UUID) -> None:
        taken = await self.s.scalar(
            select(User.id).where(User.email_hmac == digest, User.id != user_id)
        )
        if taken is not None:
            raise EmailTakenError("this email is already used by another account")
