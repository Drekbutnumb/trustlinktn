import httpx
import pytest
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from app.core.response_cache import ResponseCache, cacheable


class FakeRedis:
    def __init__(self) -> None:
        self.data: dict[str, str] = {}

    async def get(self, key: str) -> str | None:
        return self.data.get(key)

    async def set(self, key: str, value: str, ex: int) -> None:
        self.data[key] = value


def build(seconds: int) -> tuple[httpx.AsyncClient, dict[str, int]]:
    calls = {"n": 0}

    async def products(request: Request) -> JSONResponse:
        calls["n"] += 1
        return JSONResponse({"n": calls["n"], "who": request.headers.get("authorization")})

    async def missing(request: Request) -> JSONResponse:
        calls["n"] += 1
        return JSONResponse({"n": calls["n"]}, status_code=404)

    app = Starlette(
        routes=[
            Route("/api/v1/market/products", products, methods=["GET", "POST"]),
            Route("/api/v1/public/disputes/X/evidence/1", products),
            Route("/api/v1/public/stores/gone", missing),
            Route("/api/v1/other", products),
        ]
    )
    app.state.redis = FakeRedis()
    app.add_middleware(ResponseCache, seconds=seconds)
    transport = httpx.ASGITransport(app=app)
    return httpx.AsyncClient(transport=transport, base_url="http://t"), calls


@pytest.mark.asyncio
async def test_second_get_comes_from_cache() -> None:
    client, calls = build(20)
    first = await client.get("/api/v1/market/products")
    second = await client.get("/api/v1/market/products")
    assert first.json() == second.json() == {"n": 1, "who": None}
    assert second.headers["x-cache"] == "hit"
    assert calls["n"] == 1


@pytest.mark.asyncio
async def test_each_token_has_its_own_entry() -> None:
    client, calls = build(20)
    a = await client.get("/api/v1/market/products", headers={"Authorization": "Bearer a"})
    b = await client.get("/api/v1/market/products", headers={"Authorization": "Bearer b"})
    assert a.json()["who"] == "Bearer a"
    assert b.json()["who"] == "Bearer b"
    assert calls["n"] == 2


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("seconds", "method", "path"),
    [
        (0, "GET", "/api/v1/market/products"),
        (20, "POST", "/api/v1/market/products"),
        (20, "GET", "/api/v1/other"),
        (20, "GET", "/api/v1/public/disputes/X/evidence/1"),
        (20, "GET", "/api/v1/public/stores/gone"),
    ],
)
async def test_not_cached(seconds: int, method: str, path: str) -> None:
    client, calls = build(seconds)
    await client.request(method, path)
    await client.request(method, path)
    assert calls["n"] == 2


def test_cacheable_paths() -> None:
    assert cacheable("/api/v1/public/stores/chic")
    assert not cacheable("/api/v1/public/disputes/X/evidence/2")
    assert not cacheable("/api/v1/auth/login")
