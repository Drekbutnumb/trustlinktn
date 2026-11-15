import asyncio
import os
from pathlib import Path

import asyncpg
import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import get_settings
from app.redis_client import create_redis
from tests import fake_models

_WORKER = os.environ.get("PYTEST_XDIST_WORKER", "")
_WORKER_N = int(_WORKER[2:]) if _WORKER.startswith("gw") else 0
TEST_REDIS_DB = int(os.environ.get("TEST_REDIS_DB", "15")) - _WORKER_N
TEST_BUCKET = os.environ.get("TEST_BUCKET", "evidence-test") + (f"-{_WORKER}" if _WORKER else "")
if TEST_REDIS_DB < 1:
    raise RuntimeError("TEST_REDIS_DB too low for this many xdist workers")

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"

DATA_TABLES = [
    "refusal_counts",
    "lookalike_checks",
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


async def _admin(database: str = "postgres") -> asyncpg.Connection:
    s = get_settings()
    return await asyncpg.connect(
        host=s.postgres_host,
        port=s.postgres_port,
        user=s.postgres_user,
        password=s.postgres_password.get_secret_value(),
        database=database,
    )


async def _recreate(name: str) -> None:
    conn = await _admin()
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        await conn.execute(f'CREATE DATABASE "{name}"')
    finally:
        await conn.close()


async def _template_revision(template: str) -> str | None:
    conn = await _admin()
    try:
        if not await conn.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", template):
            return None
    finally:
        await conn.close()
    conn = await _admin(template)
    try:
        return await conn.fetchval("SELECT version_num FROM alembic_version")
    except asyncpg.UndefinedTableError:
        return None
    finally:
        await conn.close()


async def _from_template(name: str, template: str, cfg: Config) -> None:
    head = ScriptDirectory.from_config(cfg).get_current_head()
    lock = await _admin()
    try:
        await lock.execute("SELECT pg_advisory_lock(hashtext($1))", template)
        fresh = os.environ.get("TEST_TEMPLATE_REBUILD") != "1"
        if not fresh or await _template_revision(template) != head:
            await lock.execute(f'DROP DATABASE IF EXISTS "{template}" WITH (FORCE)')
            await lock.execute(f'CREATE DATABASE "{template}"')
            build = Config(str(ALEMBIC_INI))
            build.attributes["database_url"] = cfg.attributes["database_url"].set(database=template)
            await asyncio.to_thread(command.upgrade, build, "head")
        await lock.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        await lock.execute(f'CREATE DATABASE "{name}" TEMPLATE "{template}"')
    finally:
        await lock.execute("SELECT pg_advisory_unlock(hashtext($1))", template)
        await lock.close()


@pytest.fixture(scope="session")
def test_db_url():
    s = get_settings()
    base = os.environ.get("TEST_DB_NAME") or f"{s.postgres_db}_test"
    name = f"{base}_{_WORKER}" if _WORKER else base
    url = s.database_url.set(database=name)
    cfg = Config(str(ALEMBIC_INI))
    cfg.attributes["database_url"] = url
    asyncio.run(_from_template(name, f"{base}_template", cfg))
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


@pytest.fixture(autouse=True)
def fake_models_unless_ml(request, monkeypatch):
    if request.node.get_closest_marker("ml") is None:
        fake_models.install(monkeypatch)


@pytest.fixture(autouse=True)
def one_test_address(monkeypatch):
    from app.services.settings import DEFAULTS

    monkeypatch.setitem(DEFAULTS, "score_ip_max_accounts", 0)


@pytest.fixture
async def redis():
    r = create_redis(db=TEST_REDIS_DB)
    await r.flushdb()
    yield r
    await r.flushdb()
    await r.aclose()


@pytest.fixture(autouse=True)
async def ai_state(test_bucket, redis, monkeypatch):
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
    from app.core.crypto import get_crypto
    from app.services.identity.normalize import normalize_phone
    from app.services.permissions import STAFF_ROLES
    from app.services.signup import find_user_by_phone
    from tests.signup_flow import bearer, sign_in, signup_flow, staff_email_sign_in, staff_sign_in

    async def _signup(phone: str, **overrides) -> tuple[dict[str, str], str]:
        if "@" in phone:
            by_email = await staff_email_sign_in(api, phone)
            return bearer(by_email), by_email["user_id"]
        user = await find_user_by_phone(session, get_crypto(), normalize_phone(phone))
        if user is not None:
            await session.refresh(user)
            if user.role_code in STAFF_ROLES:
                body = await staff_sign_in(api, sms, phone)
            else:
                body = await sign_in(api, sms, phone)
        else:
            body = await signup_flow(api, sms, phone, **overrides)
        return bearer(body), body["user_id"]

    return _signup


@pytest.fixture
def verified_stores(session):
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
