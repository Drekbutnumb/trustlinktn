"""DB tests: a separate `<db>_test` database, migrated once, truncated per test.

Needs `docker compose up`. Run with: uv run pytest -m integration
"""

import asyncio
import os
from pathlib import Path

import asyncpg
import pytest
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import get_settings
from app.redis_client import create_redis

# Overridable so several test runs can work side by side (own DB, Redis db, bucket).
# With pytest-xdist (`-n 3`) each worker gets its own DB, Redis db (base, base-1, ...)
# and bucket, so tests run in parallel without touching each other.
_WORKER = os.environ.get("PYTEST_XDIST_WORKER", "")  # "gw0", "gw1"... or "" (no xdist)
_WORKER_N = int(_WORKER[2:]) if _WORKER.startswith("gw") else 0
TEST_REDIS_DB = int(os.environ.get("TEST_REDIS_DB", "15")) - _WORKER_N
TEST_BUCKET = os.environ.get("TEST_BUCKET", "evidence-test") + (f"-{_WORKER}" if _WORKER else "")
if TEST_REDIS_DB < 1:  # db 0 is the dev server's
    raise RuntimeError("TEST_REDIS_DB too low for this many xdist workers")

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"

# Data tables only; lookup tables keep their migration seed rows.
DATA_TABLES = [
    "assistant_messages",
    "market_searches",
    "ai_feedback",
    "ai_predictions",
    "ai_models",
    "ai_cache",
    "derja_terms",
    "watcher_alerts",
    "content_reports",
    "post_views",
    "reactions",
    "media",
    "comments",
    "posts",
    "store_follows",
    "community_follows",
    "communities",
    "carrier_representatives",
    "trust_cards",
    "store_ratings",
    "order_events",
    "orders",
    "notifications",
    "images",
    "trust_score_history",
    "trust_scores",
    "appeals",
    "credibility_events",
    "reporter_credibility",
    "user_sanctions",
    "snapshots",
    "ownership_periods",
    "ownership_challenges",
    "audit_log",
    "redactions",
    "claim_resolutions",
    "lookups",
    "outbox",
    "settings",
    "evidence",
    "claim_entries",
    "claims",
    "sessions",
    "devices",
    "otp_challenges",
    "users",
    "profile_handle_history",
    "profiles",
    "identifier_periods",
    "cluster_actions",
    "identifier_edges",
    "identifier_links",
    "identifiers",
    "clusters",
]


def pytest_collection_modifyitems(items):
    for item in items:
        if "tests/db/" in item.nodeid.replace("\\", "/"):
            item.add_marker(pytest.mark.integration)


async def _recreate(name: str) -> None:
    s = get_settings()
    conn = await asyncpg.connect(
        host=s.postgres_host,
        port=s.postgres_port,
        user=s.postgres_user,
        password=s.postgres_password.get_secret_value(),
        database="postgres",
    )
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        await conn.execute(f'CREATE DATABASE "{name}"')
    finally:
        await conn.close()


@pytest.fixture(scope="session")
def test_db_url():
    s = get_settings()
    name = os.environ.get("TEST_DB_NAME") or f"{s.postgres_db}_test"
    if _WORKER:
        name = f"{name}_{_WORKER}"
    asyncio.run(_recreate(name))
    url = s.database_url.set(database=name)
    cfg = Config(str(ALEMBIC_INI))
    cfg.attributes["database_url"] = url
    command.upgrade(cfg, "head")
    return url


@pytest.fixture
async def engine(test_db_url):
    eng = create_async_engine(test_db_url, poolclass=NullPool)
    async with eng.begin() as conn:
        await conn.execute(text(f"TRUNCATE {', '.join(DATA_TABLES)} CASCADE"))
    yield eng
    await eng.dispose()


@pytest.fixture
async def session(engine):
    async with AsyncSession(engine, expire_on_commit=False) as s:
        yield s


@pytest.fixture
async def redis():
    r = create_redis(db=TEST_REDIS_DB)
    await r.flushdb()
    yield r
    await r.flushdb()
    await r.aclose()


@pytest.fixture(autouse=True)
async def ai_state(test_bucket, redis, monkeypatch):
    """AI module state per test: trained models go to the test bucket, no model, index
    or glossary cache survives from another test, provider budgets/cooldowns use the
    test Redis, and external AI providers are never called for real, even with real keys
    in .env: no keys by default, and any request fails (a test that wants provider
    answers patches provider.get_settings with keys and plugs in its own MockTransport)."""
    import httpx
    from pydantic import SecretStr

    from app.services.ai import budget, derja, provider, registry, router, similarity, teacher

    no_keys = get_settings().model_copy(
        update={
            "gemini_api_key": SecretStr(""),
            "groq_api_key": SecretStr(""),
            "openrouter_api_key": SecretStr(""),
        }
    )
    monkeypatch.setattr(provider, "get_settings", lambda: no_keys)

    def _no_network(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("external AI is not called in tests", request=request)

    def _reset(bucket: str | None) -> None:
        registry.use_store(bucket=bucket)
        registry.reset_caches()
        similarity.reset()
        teacher.reset()
        router.reset()
        derja._live = None

    _reset(test_bucket)
    budget.use_redis(redis)
    provider.use_transport(httpx.MockTransport(_no_network))
    yield
    provider.use_transport(None)
    budget.use_redis(None)
    _reset(None)


@pytest.fixture(autouse=True)
def listing_pages_offline():
    """Vérifier never opens a real listing page in tests (services/listing_seller): every read
    fails like a network error, unless a test plugs in its own recorded pages."""
    import httpx

    from app.services.listing_seller import service

    async def _offline(url: str):
        raise httpx.ConnectError("listing pages are not read in tests", request=None)

    service.use_http_get(_offline)
    yield
    service.use_http_get(_offline)


class FakeSms:
    def __init__(self):
        self.sent: list[tuple[str, str]] = []

    async def send(self, phone_e164: str, message: str) -> None:
        self.sent.append((phone_e164, message))

    def last_code(self) -> str:
        return self.sent[-1][1].rsplit(" ", 1)[-1]


@pytest.fixture
def sms():
    return FakeSms()


class FakeEmail:
    def __init__(self):
        self.sent: list[tuple[str, str, str]] = []

    async def send(self, to: str, subject: str, text: str) -> None:
        self.sent.append((to, subject, text))


@pytest.fixture
def mail():
    """Emails the API sent during the test (never the dev inbox)."""
    return FakeEmail()


@pytest.fixture(scope="session")
def test_bucket():
    from app.storage import create_s3_client

    s3 = create_s3_client()
    try:
        s3.head_bucket(Bucket=TEST_BUCKET)
    except Exception:
        s3.create_bucket(Bucket=TEST_BUCKET)
    return TEST_BUCKET


@pytest.fixture
async def api(session, redis, sms, mail, test_bucket):
    """HTTP client wired to the test DB, test Redis, test bucket and fake SMS."""
    from httpx import ASGITransport, AsyncClient

    from app.api.deps import get_redis
    from app.db import get_session
    from app.main import app
    from app.services.email import get_email_sender
    from app.services.sms import get_sms_sender
    from app.storage import create_s3_client

    async def _session():
        yield session

    settings = get_settings().model_copy(update={"s3_bucket_evidence": test_bucket})
    app.state.s3 = create_s3_client()
    app.state.s3_public = create_s3_client(public=True)
    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[get_redis] = lambda: redis
    app.dependency_overrides[get_sms_sender] = lambda: sms
    app.dependency_overrides[get_email_sender] = lambda: mail
    app.dependency_overrides[get_settings] = lambda: settings
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def signup(api, sms, session):
    """signup(phone, **form overrides) -> (headers with bearer token, user id).

    A new number goes through the sign-up form (start -> verify-phone -> signup, form
    from tests/signup_flow.py); a number that already has an account (called twice,
    demo seed) signs in by SMS code instead."""
    from app.core.crypto import get_crypto
    from app.services.identity.normalize import normalize_phone
    from app.services.signup import find_user_by_phone
    from tests.signup_flow import bearer, sign_in, signup_flow

    async def _signup(phone: str, **overrides) -> tuple[dict[str, str], str]:
        if await find_user_by_phone(session, get_crypto(), normalize_phone(phone)):
            body = await sign_in(api, sms, phone)
        else:
            body = await signup_flow(api, sms, phone, **overrides)
        return bearer(body), body["user_id"]

    return _signup


@pytest.fixture
def verified_stores(session):
    """await verified_stores.add(user_id): give the user a real verified store
    (ownership period started 30 days ago, so buyer checks are allowed)."""
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import select

    from app.core.crypto import get_crypto
    from app.models.identity import Profile
    from app.models.ownership import OwnershipChallenge, OwnershipPeriod
    from app.services.identity.service import IdentityService
    from app.services.ownership import new_code

    class Stores:
        async def add(self, user_id, days_ago: int = 30) -> Profile:
            ident, _ = await IdentityService(session, get_crypto()).add(
                "profile", f"https://www.instagram.com/store_{str(user_id)[-8:]}/"
            )
            profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
            now = datetime.now(UTC)
            challenge = OwnershipChallenge(
                user_id=user_id,
                profile_id=profile.id,
                code=new_code(),
                status="verified",
                method="screenshot",
                expires_at=now,
            )
            session.add(challenge)
            await session.flush()
            session.add(
                OwnershipPeriod(
                    profile_id=profile.id,
                    user_id=user_id,
                    challenge_id=challenge.id,
                    started_at=now - timedelta(days=days_ago),
                    valid_until=now + timedelta(days=60),
                )
            )
            await session.commit()
            return profile

    return Stores()
