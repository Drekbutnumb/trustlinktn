"""Optional email confirmation: the account works before; confirming marks the address
as confirmed (email_verified_at) and verifies the account's store born here, if it has
one (services/native_store.py: "Vérifiée sur TrustLinkTN").

Every e-mail carries a link and a 6-digit code (same expiry, setting
email_token_ttl_hours). Only hashes are stored, one EmailToken row each: the link's random
token -> sha256(token); the code -> sha256("<user_id>:<code>") (so a code only works for
its own account, and a link token, which never contains ":", can't be a code). A link or
code works once, until it expires, only while the account still has the address it was
sent to, and only the newest e-mail of an account works. Wrong codes: rate-limited per
account (setting `email_code_tries_per_hour`).

Outbox job "email.verify" {"user_id"} (written at sign-up, same transaction as the
account) sends the first e-mail from the worker.
"""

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
_LINK_TOKEN = re.compile(r"[A-Za-z0-9_-]+")  # secrets.token_urlsafe alphabet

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


class EmailCodeInvalidError(AppError):
    status_code = 400
    code = "email_code_invalid"


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


# A code typed on an Arabic keyboard (٤٨٢٩١٣, ۴۸۲۹۱۳) or full-width is the same code.
_CODE_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９", "0123456789" * 3)


def plain_code(code: str) -> str:
    """The code in ASCII digits, spaces removed."""
    return "".join(code.split()).translate(_CODE_DIGITS)


def code_hash(user_id: uuid.UUID, code: str) -> bytes:
    """The stored form of an e-mail code: bound to its account."""
    return hashlib.sha256(f"{user_id}:{code}".encode()).digest()


@dataclass
class EmailConfirmed:
    user: User
    # The account's store born here is verified (by this confirmation, or before).
    native_store_verified: bool = False


# Neutral, short, in the account's language. {link}, {code}, {hours}.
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
        """New link + code (older unused ones stop working), emailed to the user's
        address. A store born here waiting for this confirmation keeps its challenge as
        long as the new link.
        Errors: `no_email`, `email_already_verified`, `email_unavailable` (SMTP down)."""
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
        """6 digits, never one this account already had (stored hashes are unique)."""
        while True:
            code = f"{secrets.randbelow(10**6):06d}"
            used = await self.s.scalar(
                select(EmailToken.id).where(EmailToken.token_hash == code_hash(user_id, code))
            )
            if used is None:
                return code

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
        """Confirm by the link (see confirm_link); returns the account."""
        return (await self.confirm_link(token)).user

    async def confirm_link(self, token: str) -> EmailConfirmed:
        """Confirm the address the link was sent to (and the store born here). A link for
        the account's current, already confirmed address answers success again (second
        click: nothing changes). Otherwise the link must be the newest, unused and not
        expired. Errors: `email_token_invalid`."""
        if not _LINK_TOKEN.fullmatch(token):  # e.g. a code's "<user_id>:<code>" form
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
        if user.email_verified_at is not None:  # idempotent: nothing changes
            return EmailConfirmed(user, await native.is_verified(user))
        now = datetime.now(UTC)
        if row.consumed_at is not None or row.expires_at <= now:
            raise EmailTokenInvalidError("this link is not valid (or expired)")
        return await self._confirm(user, row, now)

    async def confirm_code(self, user: User, code: str, redis: Redis) -> EmailConfirmed:
        """The signed-in account types the 6-digit code of its newest e-mail (and its
        store born here is verified). Errors: `no_email`, `email_already_verified`,
        `rate_limited` (setting `email_code_tries_per_hour` tries per account),
        `email_code_invalid`
        (wrong, used, expired or replaced by a newer e-mail)."""
        if user.email_hmac is None or user.email_encrypted is None:
            raise NoEmailError("this account has no email address")
        if user.email_verified_at is not None:
            raise EmailAlreadyVerifiedError("this email address is already confirmed")
        # Every try counts (a right code ends the tries: then it's email_already_verified).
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
