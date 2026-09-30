import smtplib
from unittest.mock import MagicMock

import pytest
from pydantic import SecretStr

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.services import email as email_mod
from app.services.email import (
    ConsoleEmailSender,
    EmailUnavailableError,
    SmtpEmailSender,
    build_email_sender,
    decrypt_email,
    email_hmac,
    encrypt_email,
    mask_email,
    normalize_email,
)


def test_stored_address_helpers():
    crypto = get_crypto()
    assert normalize_email("  Amira.B@Example.COM ") == "amira.b@example.com"
    assert email_hmac(crypto, "A@b.tn") == email_hmac(crypto, " a@B.TN")
    assert email_hmac(crypto, "a@b.tn") != crypto.hmac("phone", "a@b.tn")
    blob = encrypt_email(crypto, "Amira@Example.com")
    assert b"amira" not in blob.lower()
    assert decrypt_email(crypto, blob) == "amira@example.com"
    assert mask_email("amira@example.com") == "a***@example.com"


def test_build_message():
    sender = SmtpEmailSender("smtp.test", 587, "TrustLinkTN <no-reply@trustlinktn.test>")
    msg = sender.build_message("amira@example.com", "تأكيد بريدك", "مرحبا\nhttps://x/verify")
    assert msg["From"] == "TrustLinkTN <no-reply@trustlinktn.test>"
    assert msg["To"] == "amira@example.com"
    assert msg["Subject"] == "تأكيد بريدك"
    assert msg["Message-ID"].endswith("@trustlinktn.test>")
    assert msg["Date"]
    assert msg.get_content_type() == "text/plain"
    assert "مرحبا" in msg.get_content()


def _smtp_mock(monkeypatch, name: str) -> MagicMock:
    server = MagicMock()
    factory = MagicMock(return_value=server)
    server.__enter__.return_value = server
    monkeypatch.setattr(smtplib, name, factory)
    return factory


async def test_smtp_send_starttls_and_login(monkeypatch):
    factory = _smtp_mock(monkeypatch, "SMTP")
    sender = SmtpEmailSender("smtp.test", 587, "no-reply@trustlinktn.test", "user", "pw", True)
    await sender.send("amira@example.com", "Subject", "Body")
    assert factory.call_args.args == ("smtp.test", 587)
    server = factory.return_value
    server.starttls.assert_called_once()
    server.login.assert_called_once_with("user", "pw")
    (msg,), _ = server.send_message.call_args
    assert msg["To"] == "amira@example.com" and msg["Subject"] == "Subject"


async def test_smtp_no_login_no_starttls(monkeypatch):
    factory = _smtp_mock(monkeypatch, "SMTP")
    await SmtpEmailSender("smtp.test", 25, "a@b.tn", starttls=False).send("c@d.tn", "S", "B")
    server = factory.return_value
    server.starttls.assert_not_called()
    server.login.assert_not_called()
    server.send_message.assert_called_once()


async def test_smtp_port_465_uses_tls(monkeypatch):
    plain = _smtp_mock(monkeypatch, "SMTP")
    tls = _smtp_mock(monkeypatch, "SMTP_SSL")
    await SmtpEmailSender("smtp.test", 465, "a@b.tn", "u", "p").send("c@d.tn", "S", "B")
    plain.assert_not_called()
    assert tls.call_args.args == ("smtp.test", 465)
    tls.return_value.starttls.assert_not_called()
    tls.return_value.login.assert_called_once_with("u", "p")


async def test_smtp_failure_is_email_unavailable(monkeypatch):
    factory = _smtp_mock(monkeypatch, "SMTP")
    factory.return_value.send_message.side_effect = smtplib.SMTPRecipientsRefused({})
    with pytest.raises(EmailUnavailableError) as err:
        await SmtpEmailSender("smtp.test", 587, "a@b.tn").send("c@d.tn", "S", "B")
    assert err.value.status_code == 503 and err.value.code == "email_unavailable"
    factory.side_effect = ConnectionRefusedError()
    with pytest.raises(EmailUnavailableError):
        await SmtpEmailSender("smtp.test", 587, "a@b.tn").send("c@d.tn", "S", "B")


async def test_console_sender_records_to_inbox(monkeypatch):
    recorded = []

    async def _record(channel, to, text):
        recorded.append((channel, to, text))

    monkeypatch.setattr(email_mod, "record_dev_message", _record)
    await ConsoleEmailSender(record=True).send("amira@example.com", "Subject", "Body")
    await ConsoleEmailSender(record=False).send("amira@example.com", "Other", "Body")
    assert recorded == [("email", "amira@example.com", "Subject\n\nBody")]


def test_provider_choice():
    base = get_settings()
    dev = base.model_copy(update={"app_env": "dev", "email_provider": "console"})
    assert isinstance(build_email_sender(dev), ConsoleEmailSender)
    with pytest.raises(RuntimeError, match="not allowed in prod"):
        build_email_sender(dev.model_copy(update={"app_env": "prod"}))
    smtp = base.model_copy(
        update={
            "email_provider": "smtp",
            "smtp_host": "smtp.test",
            "smtp_port": 2525,
            "smtp_user": "u",
            "smtp_password": SecretStr("p"),
            "email_from": "a@b.tn",
        }
    )
    sender = build_email_sender(smtp)
    assert isinstance(sender, SmtpEmailSender)
    assert (sender.host, sender.port, sender.password) == ("smtp.test", 2525, "p")
    with pytest.raises(RuntimeError, match="SMTP_HOST"):
        build_email_sender(smtp.model_copy(update={"smtp_host": ""}))
    with pytest.raises(RuntimeError, match="unknown email provider"):
        build_email_sender(base.model_copy(update={"email_provider": "pigeon"}))
