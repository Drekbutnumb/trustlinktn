import json
import logging
import re

from fastapi import Depends, FastAPI, Request
from httpx import ASGITransport, AsyncClient

from app.core.errors import NotFoundError, install_error_handlers
from app.core.observability import (
    RequestObservability,
    configure_request_log,
    log_line,
    note_role,
    request_log,
)
from app.services.ops import client_errors, metrics

PHONE = re.compile(r"\d{8}|\+216")


def role_from_header(request: Request) -> None:
    note_role(request, request.headers.get("x-test-role"))


def make_app() -> FastAPI:
    app = FastAPI()
    install_error_handlers(app)

    @app.get("/profiles/{nickname}", dependencies=[Depends(role_from_header)])
    async def profile(nickname: str) -> dict:
        return {"ok": True}

    @app.get("/missing")
    async def missing() -> dict:
        raise NotFoundError("claim not found")

    @app.get("/crash")
    async def crash() -> dict:
        raise RuntimeError("boom 98765432")

    app.add_middleware(RequestObservability)
    return app


class Lines(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.lines.append(record.getMessage())


async def run(paths: list[str], headers: dict | None = None):
    configure_request_log()
    handler = Lines()
    request_log.addHandler(handler)
    try:
        transport = ASGITransport(app=make_app(), raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url="http://t") as c:
            responses = [await c.get(p, headers=headers or {}) for p in paths]
    finally:
        request_log.removeHandler(handler)
    return responses, [json.loads(line) for line in handler.lines]


async def test_every_response_has_a_request_id_and_errors_carry_it():
    (ok, missing, crash), lines = await run(["/profiles/amira", "/missing", "/crash"])
    for r in (ok, missing, crash):
        assert re.fullmatch(r"[0-9a-f]{32}", r.headers["x-request-id"])
    assert missing.json()["error"]["request_id"] == missing.headers["x-request-id"]
    assert crash.status_code == 500
    assert crash.json()["error"]["request_id"] == crash.headers["x-request-id"]
    assert [line["status"] for line in lines] == [200, 404, 500]
    assert lines[2]["request_id"] == crash.headers["x-request-id"]


async def test_a_safe_incoming_request_id_is_kept_and_an_unsafe_one_replaced():
    (kept,), _ = await run(["/profiles/a"], {"x-request-id": "web-1234abcd"})
    assert kept.headers["x-request-id"] == "web-1234abcd"
    (replaced,), _ = await run(["/profiles/a"], {"x-request-id": "bad id\nfake log"})
    assert replaced.headers["x-request-id"] != "bad id\nfake log"


async def test_the_log_line_has_the_route_template_and_no_personal_data():
    (_, _, unknown), lines = await run(
        ["/profiles/22123456?phone=98765432", "/profiles/amira", "/nope/98765432"],
        {"x-test-role": "moderator"},
    )
    assert unknown.status_code == 404
    assert [line["route"] for line in lines] == [
        "GET /profiles/{nickname}",
        "GET /profiles/{nickname}",
        metrics.UNMATCHED,
    ]
    assert lines[0]["role"] == "moderator"
    assert set(lines[0]) == {"event", "request_id", "method", "route", "status", "ms", "role"}
    for line in lines:
        text = json.dumps({k: v for k, v in line.items() if k != "request_id"})
        assert not PHONE.search(text) and "amira" not in text and "phone=" not in text


def test_log_line_is_one_compact_json_object():
    line = log_line("abc", "GET", "GET /x/{id}", 200, 12.345, "anonymous")
    assert "\n" not in line and json.loads(line)["ms"] == 12.3


def test_buckets_and_quantiles():
    assert metrics.bucket_index(0.4) == 0
    assert metrics.bucket_index(5) == 0
    assert metrics.bucket_index(6) == 1
    assert metrics.bucket_index(10**6) == len(metrics.BUCKETS_MS)
    hist = [0] * (len(metrics.BUCKETS_MS) + 1)
    hist[1], hist[5], hist[-1] = 90, 9, 1
    assert metrics.quantile(hist, 0.5) == 10
    assert metrics.quantile(hist, 0.95) == 100
    assert metrics.quantile(hist, 1.0) is None
    assert metrics.quantile([0, 0], 0.5) is None


def test_scrub_removes_numbers_emails_tokens_and_queries():
    raw = (
        "Failed for 98 765 432 / +21622123456 amira@example.tn "
        "at /check?phone=98765432 token eyJhbGciOiJI.eyJzdWIiOiIx.abc"
    )
    out = client_errors.scrub(raw, 500)
    assert not PHONE.search(out)
    assert "amira@" not in out and "eyJ" not in out and "phone=" not in out
    assert "[number]" in out and "[email]" in out and "[token]" in out
    assert client_errors.scrub("line 12:345 in page.js", 500) == "line 12:345 in page.js"


def test_scrub_keeps_the_top_of_the_stack_only():
    stack = "\n".join(f"at f{i} (page.js:{i}:1)" for i in range(30))
    assert client_errors.scrub_stack(stack).count("\n") == client_errors.STACK_LINES - 1


def test_scrub_route_keeps_templates():
    assert client_errors.scrub_route("/disputes/:id") == "/disputes/:id"
    assert client_errors.scrub_route("/ar/stores/[slug]?ref=1") == "/ar/stores/[slug]"
    assert client_errors.scrub_route("/orders/0192f3a4-77aa-7bbb-8ccc-1234567890ab") == (
        "/orders/:id"
    )
    assert client_errors.scrub_route("") is None
