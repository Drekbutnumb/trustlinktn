"""Every error answers with the same envelope: {"error": {"code", "message", ...}}."""

from fastapi import FastAPI, HTTPException
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError

from app.core.errors import NotFoundError, install_error_handlers
from app.core.rate_limit import RateLimitedError

app = FastAPI()
install_error_handlers(app)


class In(BaseModel):
    phone: str
    amount: int


@app.post("/echo")
async def echo(body: In) -> dict:
    return {}


@app.get("/app-error")
async def app_error() -> dict:
    raise NotFoundError("claim not found")


@app.get("/http-error")
async def http_error() -> dict:
    raise HTTPException(401, "invalid internal key")


@app.get("/rate-limited")
async def rate_limited(wait: int | None = None) -> dict:
    raise RateLimitedError("too many requests", retry_after_seconds=wait)


@app.get("/integrity")
async def integrity() -> dict:
    raise IntegrityError("INSERT ...", {}, Exception("duplicate key"))


@app.get("/crash")
async def crash() -> dict:
    raise RuntimeError("boom")


def client() -> AsyncClient:
    # raise_app_exceptions=False: see the 500 the browser would get.
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    return AsyncClient(transport=transport, base_url="http://test")


async def test_app_error():
    async with client() as c:
        r = await c.get("/app-error")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "claim not found"}}
    assert "retry-after" not in r.headers


async def test_rate_limited_says_when_to_retry():
    """429 carries the wait in the body and as the standard header (clients show a
    countdown); without a known wait, neither is sent."""
    async with client() as c:
        r = await c.get("/rate-limited", params={"wait": 42})
        assert r.status_code == 429
        assert r.headers["retry-after"] == "42"
        assert r.json() == {
            "error": {
                "code": "rate_limited",
                "message": "too many requests",
                "retry_after_seconds": 42,
            }
        }
        r = await c.get("/rate-limited")
        assert r.status_code == 429
        assert "retry-after" not in r.headers
        assert r.json() == {"error": {"code": "rate_limited", "message": "too many requests"}}


async def test_validation_error_lists_fields_without_echoing_input():
    async with client() as c:
        r = await c.post("/echo", json={"phone": "+21622123456", "amount": "lots"})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "invalid_input"
    assert err["fields"][0]["loc"] == ["body", "amount"]
    assert "lots" not in r.text and "21622123456" not in r.text


async def test_unknown_route_and_method():
    async with client() as c:
        r = await c.get("/nope")
        assert r.status_code == 404
        assert r.json()["error"]["code"] == "not_found"
        r = await c.delete("/echo")
        assert r.status_code == 405
        assert r.json()["error"]["code"] == "method_not_allowed"
        r = await c.get("/http-error")
        assert r.json() == {"error": {"code": "unauthorized", "message": "invalid internal key"}}


async def test_integrity_error_is_a_conflict():
    async with client() as c:
        r = await c.get("/integrity")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "conflict"
    assert "duplicate" not in r.text


async def test_crash_is_json_500():
    async with client() as c:
        r = await c.get("/crash")
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "internal_error"
    assert "boom" not in r.text
