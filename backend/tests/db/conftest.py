"""DB tests: a separate `<db>_test` database, migrated once, truncated per test.

Needs `docker compose up`. Run with: uv run pytest -m integration
"""

import asyncio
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

TEST_REDIS_DB = 15

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"

# Data tables only; lookup tables keep their migration seed rows.
DATA_TABLES = [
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
    name = f"{s.postgres_db}_test"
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


@pytest.fixture
async def api(session, redis, sms):
    """HTTP client wired to the test DB, test Redis and the fake SMS sender."""
    from httpx import ASGITransport, AsyncClient

    from app.api.deps import get_redis
    from app.db import get_session
    from app.main import app
    from app.services.sms import get_sms_sender

    async def _session():
        yield session

    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[get_redis] = lambda: redis
    app.dependency_overrides[get_sms_sender] = lambda: sms
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()
