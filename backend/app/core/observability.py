import json
import logging
import re
import sys
import time
import uuid
from typing import Any

from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.services.ops import metrics

REQUEST_ID_HEADER = "X-Request-ID"
ANONYMOUS = "anonymous"
_SAFE_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

request_log = logging.getLogger("trustlink.request")
logger = logging.getLogger(__name__)


def configure_request_log() -> None:
    if request_log.handlers:
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    request_log.addHandler(handler)
    request_log.setLevel(logging.INFO)
    request_log.propagate = False


def route_of(scope: Scope) -> str:
    route = scope.get("route")
    path = getattr(route, "path_format", None) or getattr(route, "path", None)
    if not path:
        return metrics.UNMATCHED
    return f"{scope.get('method', '?')} {path}"


def _state(request: Request) -> dict[str, Any]:
    return request.scope.setdefault("state", {})


def request_id_of(request: Request) -> str | None:
    rid = _state(request).get("request_id")
    return rid if isinstance(rid, str) else None


def note_role(request: Request, role: str | None) -> None:
    if role:
        _state(request)["role"] = role


def log_line(request_id: str, method: str, route: str, status: int, ms: float, role: str) -> str:
    return json.dumps(
        {
            "event": "request",
            "request_id": request_id,
            "method": method,
            "route": route,
            "status": status,
            "ms": round(ms, 1),
            "role": role,
        },
        separators=(",", ":"),
    )


class RequestObservability:
    def __init__(self, app: ASGIApp, *, log: bool = True) -> None:
        self.app = app
        self.log = log

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = ""
        for name, value in scope.get("headers") or []:
            if name == b"x-request-id":
                incoming = value.decode("latin-1")
                break
        request_id = incoming if _SAFE_ID.match(incoming) else uuid.uuid4().hex
        state = scope.setdefault("state", {})
        state["request_id"] = request_id
        status = 500
        start = time.perf_counter()

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = int(message["status"])
                MutableHeaders(scope=message).append(REQUEST_ID_HEADER, request_id)
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            ms = (time.perf_counter() - start) * 1000
            route = route_of(scope)
            role = state.get("role") or ANONYMOUS
            if self.log:
                request_log.info(
                    log_line(request_id, scope.get("method", "?"), route, status, ms, role)
                )
            await self._record(scope, route, status, ms)

    async def _record(self, scope: Scope, route: str, status: int, ms: float) -> None:
        app = scope.get("app")
        redis = getattr(getattr(app, "state", None), "redis", None)
        if redis is None:
            return
        try:
            await metrics.record(redis, route, status, ms)
        except Exception as exc:
            logger.debug("request metrics not recorded: %r", exc)
