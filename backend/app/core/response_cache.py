import base64
import hashlib
import json

from starlette.types import ASGIApp, Message, Receive, Scope, Send

CACHED_PATHS = (
    "/api/v1/market/products",
    "/api/v1/market/search",
    "/api/v1/market/recent",
    "/api/v1/public/disputes",
    "/api/v1/public/stores/",
    "/api/v1/lookup/carriers",
    "/api/v1/me/counters",
    "/api/v1/me/basket",
)
SKIPPED_PARTS = ("/evidence/",)
KEPT_HEADERS = {b"content-type", b"content-language", b"cache-control"}


def cacheable(path: str) -> bool:
    return path.startswith(CACHED_PATHS) and not any(p in path for p in SKIPPED_PARTS)


def cache_key(scope: Scope) -> str:
    headers = dict(scope.get("headers") or [])
    parts = [
        scope["path"],
        scope.get("query_string", b"").decode("latin-1"),
        headers.get(b"authorization", b"").decode("latin-1"),
        headers.get(b"accept-language", b"").decode("latin-1"),
    ]
    return "rc:" + hashlib.sha256("\n".join(parts).encode()).hexdigest()


class ResponseCache:
    def __init__(self, app: ASGIApp, *, seconds: int = 0) -> None:
        self.app = app
        self.seconds = seconds

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            self.seconds <= 0
            or scope["type"] != "http"
            or scope["method"] != "GET"
            or not cacheable(scope["path"])
        ):
            await self.app(scope, receive, send)
            return
        redis = scope["app"].state.redis
        key = cache_key(scope)
        saved = await redis.get(key)
        if saved is not None:
            data = json.loads(saved)
            headers = [(k.encode("latin-1"), v.encode("latin-1")) for k, v in data["headers"]]
            headers.append((b"x-cache", b"hit"))
            await send(
                {"type": "http.response.start", "status": data["status"], "headers": headers}
            )
            await send({"type": "http.response.body", "body": base64.b64decode(data["body"])})
            return
        start: Message | None = None
        chunks: list[bytes] = []

        async def capture(message: Message) -> None:
            nonlocal start
            if message["type"] == "http.response.start":
                start = message
            elif message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))
                if not message.get("more_body") and start is not None and start["status"] == 200:
                    kept = [
                        (k.decode("latin-1"), v.decode("latin-1"))
                        for k, v in start.get("headers", [])
                        if k.lower() in KEPT_HEADERS
                    ]
                    body = base64.b64encode(b"".join(chunks)).decode()
                    payload = {"status": 200, "headers": kept, "body": body}
                    await redis.set(key, json.dumps(payload), ex=self.seconds)
            await send(message)

        await self.app(scope, receive, capture)
