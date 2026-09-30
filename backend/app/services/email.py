"""Email sending behind one interface. Provider picked by EMAIL_PROVIDER.

- console: dev only (refused in prod), writes to the server log and the demo inbox
  (GET /api/v1/dev/inbox, channel "email").
- smtp: any SMTP server (standard library, run in a thread so the event loop never
  blocks). Port 465 = implicit TLS; otherwise STARTTLS when SMTP_STARTTLS is on.

Email addresses are private (the user + staff): stored as HMAC (lookup, uniqueness) +
AES-GCM ciphertext, like identifiers (HMAC type "email", aad "email"). Use the helpers
below everywhere so every writer and reader agrees.
"""

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from functools import lru_cache
from typing import Protocol

from app.core.config import Settings, get_settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError
from app.services.sms import record_dev_message

logger = logging.getLogger(__name__)

EMAIL_KEY = "email"  # HMAC type and encryption aad of email addresses
SMTP_TIMEOUT_SECONDS = 20


class EmailUnavailableError(AppError):
    status_code = 503
    code = "email_unavailable"


# ---------- stored addresses ----------


def normalize_email(raw: str) -> str:
    """Trimmed, lowercase. (Validation of the shape is the form's job.)"""
    return raw.strip().lower()


def email_hmac(crypto: IdentifierCrypto, raw: str) -> bytes:
    return crypto.hmac(EMAIL_KEY, normalize_email(raw))


def encrypt_email(crypto: IdentifierCrypto, raw: str) -> bytes:
    return crypto.encrypt(normalize_email(raw), aad=EMAIL_KEY)


def decrypt_email(crypto: IdentifierCrypto, blob: bytes) -> str:
    return crypto.decrypt(blob, aad=EMAIL_KEY)


def mask_email(address: str) -> str:
    """For logs: a***@example.com."""
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


# ---------- senders ----------


class EmailSender(Protocol):
    async def send(self, to: str, subject: str, text: str) -> None: ...


class ConsoleEmailSender:
    """Dev only: writes the message to the server log (and the demo inbox)."""

    def __init__(self, record: bool = False):
        self.record = record

    async def send(self, to: str, subject: str, text: str) -> None:
        logger.warning("[DEV EMAIL] to %s: %s", mask_email(to), subject)
        if self.record:
            await record_dev_message("email", to, f"{subject}\n\n{text}")


class SmtpEmailSender:
    def __init__(
        self,
        host: str,
        port: int,
        sender: str,
        user: str = "",
        password: str = "",
        starttls: bool = True,
    ):
        self.host = host
        self.port = port
        self.sender = sender
        self.user = user
        self.password = password
        self.starttls = starttls

    def build_message(self, to: str, subject: str, text: str) -> EmailMessage:
        msg = EmailMessage()
        msg["From"] = self.sender
        msg["To"] = to
        msg["Subject"] = subject
        msg["Date"] = formatdate(localtime=False, usegmt=True)
        domain = parseaddr(self.sender)[1].partition("@")[2] or None
        msg["Message-ID"] = make_msgid(domain=domain)
        msg.set_content(text)  # UTF-8 plain text (Arabic works)
        return msg

    def _send_sync(self, msg: EmailMessage) -> None:
        context = ssl.create_default_context()
        if self.port == 465:
            smtp: smtplib.SMTP = smtplib.SMTP_SSL(
                self.host, self.port, timeout=SMTP_TIMEOUT_SECONDS, context=context
            )
        else:
            smtp = smtplib.SMTP(self.host, self.port, timeout=SMTP_TIMEOUT_SECONDS)
        with smtp:
            if self.starttls and self.port != 465:
                smtp.starttls(context=context)
            if self.user:
                smtp.login(self.user, self.password)
            smtp.send_message(msg)

    async def send(self, to: str, subject: str, text: str) -> None:
        msg = self.build_message(to, subject, text)
        try:
            await asyncio.to_thread(self._send_sync, msg)
        except (smtplib.SMTPException, OSError) as exc:
            logger.warning("email to %s not sent: %r", mask_email(to), exc)
            raise EmailUnavailableError("the email could not be sent, try again later") from exc


def build_email_sender(settings: Settings) -> EmailSender:
    if settings.email_provider == "console":
        if settings.is_prod:
            raise RuntimeError("console email provider is not allowed in prod")
        return ConsoleEmailSender(record=True)
    if settings.email_provider == "smtp":
        if not settings.smtp_host or not settings.email_from:
            raise RuntimeError("smtp email provider needs SMTP_HOST and EMAIL_FROM")
        return SmtpEmailSender(
            host=settings.smtp_host,
            port=settings.smtp_port,
            sender=settings.email_from,
            user=settings.smtp_user,
            password=settings.smtp_password.get_secret_value(),
            starttls=settings.smtp_starttls,
        )
    raise RuntimeError(f"unknown email provider: {settings.email_provider}")


@lru_cache
def get_email_sender() -> EmailSender:
    return build_email_sender(get_settings())
