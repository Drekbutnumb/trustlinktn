"""Runs against the real docker compose services: `uv run pytest -m integration`."""

import pytest
from asgi_lifespan import LifespanManager
from httpx import ASGITransport, AsyncClient

from app.main import app

pytestmark = pytest.mark.integration


async def test_health_all_services_up():
    async with (
        LifespanManager(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        r = await client.get("/health")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "ok"
