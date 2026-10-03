import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.system import OutboxJob
from app.models.users import EmailToken, User
from app.services import outbox
from app.services.auth import AuthService
from app.services.email import ConsoleEmailSender, email_hmac, encrypt_email, get_email_sender
from app.services.email_verification import (
    EmailAlreadyVerifiedError,
    EmailTokenInvalidError,
    EmailVerificationService,
    NoEmailError,
    token_hash,
)
from app.services.identity.service import IdentityService
from tests.db.conftest import TEST_REDIS_DB, FakeSms


class FakeEmail:
    def __init__(self):
        self.sent: list[tuple[str, str, str]] = []

    async def send(self, to: str, subject: str, text: str) -> None:
        self.sent.append((to, subject, text))

    def last_token(self) -> str:
        return re.search(r"/verify-email\?token=(\S+)", self.sent[-1][2]).group(1)


@pytest.fixture
def mail():
    return FakeEmail()


@pytest.fixture
def mail_api(api, mail):
    from app.main import app

    app.dependency_overrides[get_email_sender] = lambda: mail
    return api


@pytest.fixture
def svc(session, mail):
    return EmailVerificationService(session, get_crypto(), mail, get_settings())


async def make_user(
    session,
    phone: str,
    email: str | None = "amira@example.com",
    *,
    language: str = "fr",
    status: str = "active",
) -> User:
    crypto = get_crypto()
    ident, _ = await IdentityService(session, crypto).add("phone", phone, source="user_signup")
    user = User(phone_identifier_id=ident.id, language=language, status=status)
    if email:
        user.email_hmac = email_hmac(crypto, email)
        user.email_encrypted = encrypt_email(crypto, email)
    session.add(user)
    await session.commit()
    return user


async def auth_headers(session, redis, user: User) -> dict[str, str]:
    auth = AuthService(session, redis, get_crypto(), FakeSms(), get_settings())
    pair = await auth._new_session(user, None, uuid.uuid4())
    await session.commit()
    return {"Authorization": f"Bearer {pair.access_token}"}


async def test_link_verifies_once(session, svc, mail, mail_api):
    user = await make_user(session, "+21620100200")
    await svc.send_verification(user)
    await session.commit()
    to, subject, text = mail.sent[-1]
    assert to == "amira@example.com" and "TrustLinkTN" in subject
    base = get_settings().public_base_url.rstrip("/")
    assert f"{base}/verify-email?token=" in text and "48" in text
    token = mail.last_token()
    # One row for the link, one for the 6-digit code (both hashed, same expiry).
    rows = (await session.scalars(select(EmailToken).where(EmailToken.user_id == user.id))).all()
    assert len(rows) == 2 and rows[0].expires_at == rows[1].expires_at
    row = next(r for r in rows if r.token_hash == token_hash(token))
    assert row.email_hmac == user.email_hmac
    assert token.encode() not in row.token_hash

    r = await mail_api.post("/api/v1/auth/email/verify", json={"token": token})
    assert r.status_code == 200, r.text
    assert r.json() == {"verified": True, "native_store_verified": False}
    await session.refresh(user)
    await session.refresh(row)
    assert user.email_verified_at is not None and row.consumed_at is not None

    # Second click on the same link: still confirmed, nothing changes.
    r = await mail_api.post("/api/v1/auth/email/verify", json={"token": token})
    assert r.status_code == 200, r.text

    # Single use: once the address is unconfirmed again, the used link does nothing.
    user.email_verified_at = None
    await session.commit()
    r = await mail_api.post("/api/v1/auth/email/verify", json={"token": token})
    assert r.status_code == 400 and r.json()["error"]["code"] == "email_token_invalid"

    r = await mail_api.post("/api/v1/auth/email/verify", json={"token": "x" * 43})
    assert r.status_code == 400 and r.json()["error"]["code"] == "email_token_invalid"


async def test_only_newest_link_works(session, svc, mail):
    user = await make_user(session, "+21620100201")
    await svc.send_verification(user)
    first = mail.last_token()
    await svc.send_verification(user)
    second = mail.last_token()
    await session.commit()
    with pytest.raises(EmailTokenInvalidError):
        await svc.verify(first)
    assert (await svc.verify(second)).email_verified_at is not None


async def test_expired_link(session, svc, mail):
    user = await make_user(session, "+21620100202")
    await svc.send_verification(user)
    token = mail.last_token()
    row = await session.scalar(select(EmailToken).where(EmailToken.user_id == user.id))
    row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    await session.commit()
    with pytest.raises(EmailTokenInvalidError):
        await svc.verify(token)
    await session.refresh(user)
    assert user.email_verified_at is None


async def test_link_dies_when_email_changes(session, svc, mail):
    user = await make_user(session, "+21620100203")
    await svc.send_verification(user)
    token = mail.last_token()
    crypto = get_crypto()
    user.email_hmac = email_hmac(crypto, "other@example.com")
    user.email_encrypted = encrypt_email(crypto, "other@example.com")
    await session.commit()
    with pytest.raises(EmailTokenInvalidError):
        await svc.verify(token)
    # Even after confirming the new address, the old link stays invalid.
    await svc.send_verification(user)
    await svc.verify(mail.last_token())
    with pytest.raises(EmailTokenInvalidError):
        await svc.verify(token)


async def test_message_language(session, svc, mail):
    ar = await make_user(session, "+21620100204", "ar@example.com", language="ar")
    en = await make_user(session, "+21620100205", "en@example.com", language="en")
    await svc.send_verification(ar)
    assert mail.sent[-1][0] == "ar@example.com" and "تأكيد" in mail.sent[-1][1]
    await svc.send_verification(en)
    assert mail.sent[-1][1].startswith("Confirm your email")


async def test_send_errors(session, svc):
    nomail = await make_user(session, "+21620100206", None)
    with pytest.raises(NoEmailError):
        await svc.send_verification(nomail)
    done = await make_user(session, "+21620100207", "done@example.com")
    done.email_verified_at = datetime.now(UTC)
    await session.commit()
    with pytest.raises(EmailAlreadyVerifiedError):
        await svc.send_verification(done)


async def test_resend_api(session, redis, mail, mail_api):
    user = await make_user(session, "+21620100208")
    headers = await auth_headers(session, redis, user)
    r = await mail_api.post("/api/v1/auth/email/resend")
    assert r.status_code == 401

    for _ in range(3):  # setting email_resend_per_user_hour = 3
        r = await mail_api.post("/api/v1/auth/email/resend", headers=headers)
        assert r.status_code == 202, r.text
        assert r.json() == {"sent": True}
    assert len(mail.sent) == 3
    r = await mail_api.post("/api/v1/auth/email/resend", headers=headers)
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    assert int(r.headers["Retry-After"]) > 0
    assert len(mail.sent) == 3

    # The newest link works; then resend answers "already confirmed".
    r = await mail_api.post("/api/v1/auth/email/verify", json={"token": mail.last_token()})
    assert r.status_code == 200
    other = await make_user(session, "+21620100209", "b@example.com")
    other.email_verified_at = datetime.now(UTC)
    await session.commit()
    r = await mail_api.post(
        "/api/v1/auth/email/resend", headers=await auth_headers(session, redis, other)
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "email_already_verified"


async def test_resend_no_email_and_suspended(session, redis, mail, mail_api):
    nomail = await make_user(session, "+21620100210", None)
    r = await mail_api.post(
        "/api/v1/auth/email/resend", headers=await auth_headers(session, redis, nomail)
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "no_email"

    suspended = await make_user(session, "+21620100211", "s@example.com", status="suspended")
    r = await mail_api.post(
        "/api/v1/auth/email/resend", headers=await auth_headers(session, redis, suspended)
    )
    assert r.status_code == 202, r.text
    assert mail.sent[-1][0] == "s@example.com"


async def test_worker_job(engine, session, mail, monkeypatch):
    from app.workers import main as worker

    monkeypatch.setattr(worker, "get_email_sender", lambda: mail)
    user = await make_user(session, "+21620100212")
    session.add(OutboxJob(job_type="email.verify", payload={"user_id": str(user.id)}))
    await session.commit()

    queued = []

    async def enqueue(function, **kwargs):
        queued.append((function, kwargs))

    assert await outbox.dispatch(session, enqueue) == 1
    await session.commit()
    assert queued[0][0] == "send_email_verification_job"
    ctx = {"session_factory": async_sessionmaker(engine, expire_on_commit=False)}
    kwargs = {k: v for k, v in queued[0][1].items() if not k.startswith("_")}
    assert await worker.send_email_verification_job(ctx, **kwargs) == "sent"
    assert mail.sent[-1][0] == "amira@example.com"
    token = await session.scalar(select(EmailToken).where(EmailToken.user_id == user.id))
    assert token is not None and token.consumed_at is None

    # Nothing to confirm: skipped silently, no email.
    user.email_verified_at = datetime.now(UTC)
    nomail = await make_user(session, "+21620100213", None)
    await session.commit()
    assert await worker.send_email_verification_job(ctx, user_id=str(user.id)) == "skipped"
    assert await worker.send_email_verification_job(ctx, user_id=str(nomail.id)) == "skipped"
    assert await worker.send_email_verification_job(ctx, user_id=str(uuid.uuid4())) == "skipped"
    assert len(mail.sent) == 1


async def test_console_email_in_dev_inbox(api, redis, monkeypatch):
    if not get_settings().demo_tools_enabled:
        pytest.skip("demo tools off")
    import app.redis_client as redis_client

    real = redis_client.create_redis
    monkeypatch.setattr(redis_client, "create_redis", lambda db=None: real(db=TEST_REDIS_DB))
    await ConsoleEmailSender(record=True).send("amira@example.com", "Subject", "Body")
    r = await api.get("/api/v1/dev/inbox")
    assert r.status_code == 200, r.text
    item = r.json()[0]
    assert item["channel"] == "email" and item["to"] == "amira@example.com"
    assert item["text"] == "Subject\n\nBody" and item["persona"] is None
