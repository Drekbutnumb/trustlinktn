import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr

from app.core.config import get_settings
from app.db import get_session
from app.main import app

KEY = "test-internal-key"


@pytest.fixture
async def client(session):
    async def _session():
        yield session

    settings = get_settings().model_copy(update={"internal_api_key": SecretStr(KEY)})
    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[get_settings] = lambda: settings
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test", headers={"X-Internal-Key": KEY}
    ) as c:
        yield c
    app.dependency_overrides.clear()


async def test_requires_key(client):
    r = await client.post(
        "/api/v1/internal/identifiers/lookup",
        json={"type": "phone", "value": "22123456"},
        headers={"X-Internal-Key": "wrong"},
    )
    assert r.status_code == 401


async def test_disabled_when_no_key_configured(client):
    settings = get_settings().model_copy(update={"internal_api_key": SecretStr("")})
    app.dependency_overrides[get_settings] = lambda: settings
    r = await client.post("/api/v1/internal/profiles/parse", json={"url": "instagram.com/x"})
    assert r.status_code == 404


async def test_add_then_lookup_never_returns_full_number(client):
    r = await client.post(
        "/api/v1/internal/identifiers", json={"type": "phone", "value": "22 123 456"}
    )
    assert r.status_code == 200
    assert r.json()["created"] is True

    r = await client.post(
        "/api/v1/internal/identifiers/lookup", json={"type": "phone", "value": "+21622123456"}
    )
    body = r.json()
    assert body["found"] is True
    assert body["identifier"]["display"] == "+216 •••••456"
    assert "22123456" not in r.text


async def test_lookup_unknown(client):
    r = await client.post(
        "/api/v1/internal/identifiers/lookup", json={"type": "phone", "value": "22999999"}
    )
    assert r.json() == {"found": False, "identifier": None, "cluster": None}


async def test_invalid_phone_gives_error_code(client):
    r = await client.post("/api/v1/internal/identifiers", json={"type": "phone", "value": "123"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_identifier"


async def test_link_and_split_flow(client):
    r = await client.post(
        "/api/v1/internal/edges",
        json={
            "a": {"type": "phone", "value": "22123456"},
            "b": {"type": "profile", "value": "https://www.instagram.com/shop.tn/"},
            "reason": "same_claim",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["edge"]["status"] == "active"
    assert len(body["cluster"]["members"]) == 2

    r = await client.post(
        f"/api/v1/internal/edges/{body['edge']['id']}/remove", json={"reason": "wrong link"}
    )
    assert r.status_code == 200
    assert sorted(len(c["members"]) for c in r.json()) == [1, 1]


async def test_parse_profile(client):
    r = await client.post(
        "/api/v1/internal/profiles/parse", json={"url": "https://www.tiktok.com/@shop.tn"}
    )
    assert r.json()["handle"] == "shop.tn"


async def test_parse_profile_bad_link_is_422_not_500(client):
    r = await client.post("/api/v1/internal/profiles/parse", json={"url": "[abc"})
    assert r.status_code == 422


async def test_parse_tayara_listing(client):
    r = await client.post(
        "/api/v1/internal/profiles/parse", json={"url": "tayara.tn/item/123/iphone-13/"}
    )
    body = r.json()
    assert (body["listing_id"], body["needs_resolution"]) == ("123", True)


async def test_explicit_link_can_recreate_a_removed_link(client):
    link = {
        "a": {"type": "phone", "value": "22123456"},
        "b": {"type": "profile", "value": "https://www.instagram.com/shop.tn/"},
        "reason": "same_claim",
    }
    first = (await client.post("/api/v1/internal/edges", json=link)).json()["edge"]
    await client.post(f"/api/v1/internal/edges/{first['id']}/remove", json={"reason": "undo"})
    again = (await client.post("/api/v1/internal/edges", json=link)).json()
    assert again["edge"]["status"] == "active" and again["edge"]["id"] != first["id"]
    assert len(again["cluster"]["members"]) == 2
