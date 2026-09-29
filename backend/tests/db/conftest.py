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
TEST_REDIS_DB = int(os.environ.get("TEST_REDIS_DB", "15"))
TEST_BUCKET = os.environ.get("TEST_BUCKET", "evidence-test")

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"

# Data tables only; lookup tables keep their migration seed rows.
DATA_TABLES = [
    "assistant_messages",
    "ai_feedback",
    "ai_predictions",
    "ai_models",
    "ai_cache",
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
async def api(session, redis, sms, test_bucket):
    """HTTP client wired to the test DB, test Redis, test bucket and fake SMS."""
    from httpx import ASGITransport, AsyncClient

    from app.api.deps import get_redis
    from app.db import get_session
    from app.main import app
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
    app.dependency_overrides[get_settings] = lambda: settings
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def signup(api, sms):
    """signup(phone) -> (headers with bearer token, user id)."""

    async def _signup(phone: str) -> tuple[dict[str, str], str]:
        r = await api.post("/api/v1/auth/otp/request", json={"phone": phone})
        assert r.status_code == 202, r.text
        r = await api.post(
            "/api/v1/auth/otp/verify", json={"phone": phone, "code": sms.last_code()}
        )
        assert r.status_code == 200, r.text
        body = r.json()
        return {"Authorization": f"Bearer {body['access_token']}"}, body["user_id"]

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
