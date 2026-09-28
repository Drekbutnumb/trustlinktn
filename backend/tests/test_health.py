import asyncio

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.health import get_health_checks
from app.core.config import Settings, get_settings
from app.main import app
from app.services.health import CheckFailedError


async def ok() -> None:
    return None


async def boom() -> None:
    raise ConnectionError("could not connect to postgres://user:secret@db:5432")


async def slow() -> None:
    await asyncio.sleep(5)


async def missing_vector() -> None:
    raise CheckFailedError("pgvector extension missing (run migrations)")


@pytest.fixture
async def client_with():
    clients = []

    def make(checks):
        app.dependency_overrides[get_health_checks] = lambda: checks
        app.dependency_overrides[get_settings] = lambda: Settings(health_check_timeout_seconds=0.2)
        client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
        clients.append(client)
        return client

    yield make
    for client in clients:
        await client.aclose()
    app.dependency_overrides.clear()


async def test_all_ok_returns_200(client_with):
    client = client_with({"postgres": ok, "redis": ok, "storage": ok})
    r = await client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert set(body["checks"]) == {"postgres", "redis", "storage"}
    assert all(c["status"] == "ok" for c in body["checks"].values())


async def test_one_down_returns_503_without_leaking_details(client_with):
    client = client_with({"postgres": boom, "redis": ok, "storage": ok})
    r = await client.get("/health")
    assert r.status_code == 503
    body = r.json()
    assert body["status"] == "error"
    assert body["checks"]["postgres"] == {
        "status": "error",
        "latency_ms": body["checks"]["postgres"]["latency_ms"],
        "error": "ConnectionError",
    }
    assert "secret" not in r.text
    assert body["checks"]["redis"]["status"] == "ok"


async def test_timeout_returns_503(client_with):
    client = client_with({"postgres": ok, "redis": slow, "storage": ok})
    r = await client.get("/health")
    assert r.status_code == 503
    assert r.json()["checks"]["redis"]["error"] == "timeout"


async def test_missing_pgvector_reports_reason(client_with):
    client = client_with({"postgres": missing_vector, "redis": ok, "storage": ok})
    r = await client.get("/health")
    assert r.status_code == 503
    assert "pgvector" in r.json()["checks"]["postgres"]["error"]


async def test_live_checks_nothing():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r = await client.get("/health/live")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
