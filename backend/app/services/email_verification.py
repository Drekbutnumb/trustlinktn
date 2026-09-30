"""Optional email confirmation: the account works before; confirming only marks the
address as confirmed (email_verified_at).

A link holds a random token; only its sha256 is stored. A link works once, until it
expires (setting email_token_ttl_hours), only while the account still has the address
it was sent to, and only the newest link of an account works.

Outbox job "email.verify" {"user_id"} (written at sign-up, same transaction as the
account) sends the first link from the worker.
"""

import hashlib
import secrets
import uuid
from collections.abc import Callable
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
from app.services.settings import get_setting

PURPOSE = "verify_email"

# job_type -> (worker function, payload -> kwargs). Registered by the worker.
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


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


# Neutral, short, in the account's language. {link}, {hours}.
MESSAGES: dict[str, tuple[str, str]] = {
    "fr": (
        "Confirmez votre adresse e-mail - TrustLinkTN",
        "Bonjour,\n\n"
        "Pour confirmer cette adresse e-mail sur TrustLinkTN, ouvrez ce lien :\n"
        "{link}\n\n"
        "Le lien est valable {hours} heures. Si vous n'avez pas de compte TrustLinkTN, "
        "ignorez ce message.",
    ),
    "en": (
        "Confirm your email address - TrustLinkTN",
        "Hello,\n\n"
        "To confirm this email address on TrustLinkTN, open this link:\n"
        "{link}\n\n"
        "The link works for {hours} hours. If you don't have a TrustLinkTN account, "
        "ignore this message.",
    ),
    "ar": (
        "تأكيد بريدك الإلكتروني - TrustLinkTN",
        "مرحبا،\n\n"
        "لتأكيد هذا البريد الإلكتروني على TrustLinkTN، افتح هذا الرابط:\n"
        "{link}\n\n"
        "الرابط صالح لمدة {hours} ساعة. إذا لم يكن لديك حساب على TrustLinkTN، "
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
        """New link (older unused ones stop working), emailed to the user's address.
        Errors: `no_email`, `email_already_verified`, `email_unavailable` (SMTP down)."""
        if user.email_hmac is None or user.email_encrypted is None:
            raise NoEmailError("this account has no email address")
        if user.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        now = datetime.now(UTC)
        hours = int(await get_setting(self.s, "email_token_ttl_hours"))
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
        self.s.add(
            EmailToken(
                user_id=user.id,
                email_hmac=user.email_hmac,
                token_hash=token_hash(token),
                purpose=PURPOSE,
                expires_at=now + timedelta(hours=hours),
            )
        )
        await self.s.flush()
        link = f"{self.settings.public_base_url.rstrip('/')}/verify-email?token={token}"
        subject, body = MESSAGES.get(user.language, MESSAGES["fr"])
        await self.sender.send(
            decrypt_email(self.crypto, user.email_encrypted),
            subject,
            body.format(link=link, hours=hours),
        )

    async def resend(self, user: User, redis: Redis) -> None:
        """Signed-in user asks for a new link. Errors: `no_email`,
        `email_already_verified`, `rate_limited` (setting email_resend_per_user_hour)."""
        if user.email_hmac is None or user.email_encrypted is None:
            raise NoEmailError("this account has no email address")
        if user.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        limit = int(await get_setting(self.s, "email_resend_per_user_hour"))
        await hit(redis, f"email_resend:user:{user.id}", limit, 3600)
        await self.send_verification(user)

    async def verify(self, token: str) -> User:
        """Confirm the address the link was sent to. A link for the account's current,
        already confirmed address answers success again (second click). Otherwise the
        link must be the newest, unused and not expired.
        Errors: `email_token_invalid`."""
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
        if user.email_verified_at is not None:
            return user  # idempotent: nothing changes
        now = datetime.now(UTC)
        if row.consumed_at is not None or row.expires_at <= now:
            raise EmailTokenInvalidError("this link is not valid (or expired)")
        row.consumed_at = now
        user.email_verified_at = now
        await self.s.flush()
        return user

    async def run_job(self, user_id: uuid.UUID) -> str:
        """Outbox "email.verify": send the first link. Skips silently when there is
        nothing to confirm (no account, no email, already confirmed, closed account)."""
        user = await self.s.get(User, user_id)
        if user is None or user.status == "deleted":
            return "skipped"
        if user.email_hmac is None or user.email_encrypted is None:
            return "skipped"
        if user.email_verified_at is not None:
            return "skipped"
        await self.send_verification(user)
        return "sent"
