import hashlib
import re
import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError
from app.core.rate_limit import hit
from app.models.users import EmailToken, User
from app.services.email import EmailSender, decrypt_email
from app.services.native_store import NativeStoreService
from app.services.settings import get_setting

PURPOSE = "verify_email"
_LINK_TOKEN = re.compile(r"[A-Za-z0-9_-]+")

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "email.verify": ("send_email_verification_job", lambda p: {"user_id": p["user_id"]}),
}


class EmailTokenInvalidError(AppError):
    status_code = 400
    code = "email_token_invalid"


class NoEmailError(AppError):
    status_code = 400
    code = "no_email"


class EmailAlreadyVerifiedError(AppError):
    status_code = 409
    code = "email_already_verified"


class EmailCodeInvalidError(AppError):
    status_code = 400
    code = "email_code_invalid"


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


_CODE_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９", "0123456789" * 3)


def plain_code(code: str) -> str:
    return "".join(code.split()).translate(_CODE_DIGITS)


def code_hash(user_id: uuid.UUID, code: str) -> bytes:
    return hashlib.sha256(f"{user_id}:{code}".encode()).digest()


@dataclass
class EmailConfirmed:
    user: User
    native_store_verified: bool = False


MESSAGES: dict[str, tuple[str, str]] = {
    "fr": (
        "Confirmez votre adresse e-mail - TrustLinkTN",
        "Bonjour,\n\n"
        "Pour confirmer cette adresse e-mail sur TrustLinkTN, ouvrez ce lien :\n"
        "{link}\n\n"
        "Ou saisissez ce code dans l'application : {code}\n\n"
        "Le lien et le code sont valables {hours} heures. Si vous n'avez pas de compte "
        "TrustLinkTN, ignorez ce message.",
    ),
    "en": (
        "Confirm your email address - TrustLinkTN",
        "Hello,\n\n"
        "To confirm this email address on TrustLinkTN, open this link:\n"
        "{link}\n\n"
        "Or enter this code in the app: {code}\n\n"
        "The link and the code work for {hours} hours. If you don't have a TrustLinkTN "
        "account, ignore this message.",
    ),
    "ar": (
        "تأكيد بريدك الإلكتروني - TrustLinkTN",
        "مرحبا،\n\n"
        "لتأكيد هذا البريد الإلكتروني على TrustLinkTN، افتح هذا الرابط:\n"
        "{link}\n\n"
        "أو أدخل هذا الرمز في التطبيق: {code}\n\n"
        "الرابط والرمز صالحان لمدة {hours} ساعة. إذا لم يكن لديك حساب على TrustLinkTN، "
        "تجاهل هذه الرسالة.",
    ),
}


class EmailVerificationService:
    def __init__(
        self,
        session: AsyncSession,
        crypto: IdentifierCrypto,
        sender: EmailSender,
        settings: Settings,
    ):
        self.s = session
        self.crypto = crypto
        self.sender = sender
        self.settings = settings

    async def send_verification(self, user: User) -> None:
        if user.email_hmac is None or user.email_encrypted is None:
            raise NoEmailError("this account has no email address")
        if user.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        now = datetime.now(UTC)
        hours = int(await get_setting(self.s, "email_token_ttl_hours"))
        expires_at = now + timedelta(hours=hours)
        await self.s.execute(
            update(EmailToken)
            .where(
                EmailToken.user_id == user.id,
                EmailToken.purpose == PURPOSE,
                EmailToken.consumed_at.is_(None),
                EmailToken.expires_at > now,
            )
            .values(expires_at=now)
        )
        token = secrets.token_urlsafe(32)
        code = await self._new_code(user.id)
        for digest in (token_hash(token), code_hash(user.id, code)):
            self.s.add(
                EmailToken(
                    user_id=user.id,
                    email_hmac=user.email_hmac,
                    token_hash=digest,
                    purpose=PURPOSE,
                    expires_at=expires_at,
                )
            )
        await self.s.flush()
        await NativeStoreService(self.s, self.crypto).sync_email_challenge(user, expires_at)
        link = f"{self.settings.public_base_url.rstrip('/')}/verify-email?token={token}"
        subject, body = MESSAGES.get(user.language, MESSAGES["fr"])
        await self.sender.send(
            decrypt_email(self.crypto, user.email_encrypted),
            subject,
            body.format(link=link, code=code, hours=hours),
        )

    async def _new_code(self, user_id: uuid.UUID) -> str:
        while True:
            code = f"{secrets.randbelow(10**6):06d}"
            used = await self.s.scalar(
                select(EmailToken.id).where(EmailToken.token_hash == code_hash(user_id, code))
            )
            if used is None:
                return code

    async def resend(self, user: User, redis: Redis) -> None:
        if user.email_hmac is None or user.email_encrypted is None:
            raise NoEmailError("this account has no email address")
        if user.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        limit = int(await get_setting(self.s, "email_resend_per_user_hour"))
        await hit(redis, f"email_resend:user:{user.id}", limit, 3600)
        await self.send_verification(user)

    async def verify(self, token: str) -> User:
        return (await self.confirm_link(token)).user

    async def confirm_link(self, token: str) -> EmailConfirmed:
        if not _LINK_TOKEN.fullmatch(token):
            raise EmailTokenInvalidError("this link is not valid (or expired)")
        row = await self.s.scalar(
            select(EmailToken)
            .where(EmailToken.token_hash == token_hash(token), EmailToken.purpose == PURPOSE)
            .with_for_update()
        )
        if row is None:
            raise EmailTokenInvalidError("this link is not valid (or expired)")
        user = await self.s.get(User, row.user_id, with_for_update=True)
        if user is None or user.email_hmac is None or user.email_hmac != row.email_hmac:
            raise EmailTokenInvalidError("this link is not valid (or expired)")
        native = NativeStoreService(self.s, self.crypto)
        if user.email_verified_at is not None:
            return EmailConfirmed(user, await native.is_verified(user))
        now = datetime.now(UTC)
        if row.consumed_at is not None or row.expires_at <= now:
            raise EmailTokenInvalidError("this link is not valid (or expired)")
        return await self._confirm(user, row, now)

    async def confirm_code(self, user: User, code: str, redis: Redis) -> EmailConfirmed:
        if user.email_hmac is None or user.email_encrypted is None:
            raise NoEmailError("this account has no email address")
        if user.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        tries = int(await get_setting(self.s, "email_code_tries_per_hour"))
        await hit(redis, f"email_code:user:{user.id}", tries, 3600)
        code = plain_code(code)
        row = await self.s.scalar(
            select(EmailToken)
            .where(
                EmailToken.token_hash == code_hash(user.id, code),
                EmailToken.purpose == PURPOSE,
                EmailToken.user_id == user.id,
            )
            .with_for_update()
        )
        now = datetime.now(UTC)
        if (
            row is None
            or row.email_hmac != user.email_hmac
            or row.consumed_at is not None
            or row.expires_at <= now
        ):
            raise EmailCodeInvalidError("this code is not valid (or expired)")
        locked = await self.s.get(User, user.id, with_for_update=True, populate_existing=True)
        if locked is None or locked.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        return await self._confirm(locked, row, now)

    async def _confirm(self, user: User, row: EmailToken, now: datetime) -> EmailConfirmed:
        row.consumed_at = now
        user.email_verified_at = now
        await self.s.flush()
        verified = await NativeStoreService(self.s, self.crypto).verify_by_email(user)
        return EmailConfirmed(user, verified)

    async def run_job(self, user_id: uuid.UUID) -> str:
        user = await self.s.get(User, user_id)
        if user is None or user.status == "deleted":
            return "skipped"
        if user.email_hmac is None or user.email_encrypted is None:
            return "skipped"
        if user.email_verified_at is not None:
            return "skipped"
        await self.send_verification(user)
        return "sent"
