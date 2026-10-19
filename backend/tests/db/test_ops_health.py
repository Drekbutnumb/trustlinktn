import json
import logging
import re
import time
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, func, select, update

from app.api.health import get_health_checks
from app.core.observability import request_log
from app.main import app as fastapi_app
from app.models.system import ClientError, OutboxJob, Setting
from app.models.users import User
from app.services.ops import client_errors, metrics

METRICS = "/api/v1/admin/health/metrics"
CLIENT_ERRORS = "/api/v1/client-errors"
MOD = "+21698700101"
BUYER = "+21698700102"
PHONE = re.compile(r"\d{8}|\+216|98 ?765 ?432")


class Lines(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.lines.append(record.getMessage())


@pytest.fixture(autouse=True)
async def clean(session):
    await session.execute(delete(ClientError))
    await session.commit()
    yield
    await session.execute(delete(ClientError))
    await session.commit()


@pytest.fixture
def live_redis(redis, monkeypatch):
    monkeypatch.setattr(fastapi_app.state, "redis", redis, raising=False)
    return redis


async def moderator(signup, session) -> dict[str, str]:
    _, user_id = await signup(MOD)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    headers, _ = await signup(MOD)
    return headers


async def test_requests_are_counted_per_route_template(api, signup, session, live_redis):
    headers = await moderator(signup, session)
    for _ in range(3):
        assert (await api.get("/api/v1/reference")).status_code == 200
    assert (await api.get("/api/v1/stores/does-not-exist-98765432")).status_code == 404
    await metrics.record(live_redis, "GET /api/v1/boom", 503, 42.0)
    r = await api.get(METRICS, headers=headers)
    assert r.status_code == 200, r.text
    traffic = r.json()["traffic"]
    routes = {row["route"]: row for row in traffic["routes"]}
    assert routes["GET /api/v1/reference"]["count"] == 3
    assert routes["GET /api/v1/reference"]["p95_ms"] in traffic["buckets_ms"]
    assert routes["GET /api/v1/boom"]["errors_5xx"] == 1
    assert traffic["errors_5xx"] == 1
    assert sum(m["count"] for m in traffic["per_minute"]) == traffic["total"]
    assert len(traffic["per_minute"]) == traffic["window_minutes"] == 60
    assert not any(PHONE.search(route) for route in routes)
    assert all(route == metrics.UNMATCHED or route.split(" ")[0].isupper() for route in routes)


async def test_no_log_line_carries_a_number_or_a_raw_path(api, signup, session):
    handler = Lines()
    request_log.addHandler(handler)
    try:
        headers, _ = await signup(BUYER)
        await api.post("/api/v1/lookup/phone", json={"phone": "98 765 432"}, headers=headers)
        await api.get("/api/v1/public/profiles/m98765432", headers=headers)
        await api.get("/api/v1/public/stores/98765432?phone=98765432")
    finally:
        request_log.removeHandler(handler)
    lines = [json.loads(line) for line in handler.lines]
    assert len(lines) >= 4
    assert {
        "POST /api/v1/lookup/phone",
        "GET /api/v1/public/profiles/{nickname}",
        "GET /api/v1/public/stores/{slug}",
    } <= {line["route"] for line in lines}
    assert any(line["role"] == "user" for line in lines)
    for line in lines:
        assert set(line) == {"event", "request_id", "method", "route", "status", "ms", "role"}
        text = json.dumps({k: v for k, v in line.items() if k != "request_id"})
        assert not PHONE.search(text), text
        assert "m98765432" not in text and "phone=" not in text


async def test_errors_carry_the_request_id_of_their_response(api):
    r = await api.get("/api/v1/stores/no-such-store-at-all")
    assert r.status_code == 404
    assert r.json()["error"]["request_id"] == r.headers["x-request-id"]


async def test_worker_heartbeat_shows_on_health_and_the_panel(api, signup, session, live_redis):
    fastapi_app.dependency_overrides[get_health_checks] = lambda: {}
    headers = await moderator(signup, session)
    r = await api.get("/health")
    assert r.json()["worker"]["silent"] is True and r.json()["worker"]["last_seen_at"] is None
    await metrics.beat(live_redis)
    worker = (await api.get("/health")).json()["worker"]
    assert worker["silent"] is False and worker["seconds_ago"] <= 2
    assert worker["silent_after_seconds"] == 30
    await metrics.beat(live_redis, now=time.time() - 45)
    panel = (await api.get(METRICS, headers=headers)).json()
    assert panel["worker"]["silent"] is True and panel["worker"]["seconds_ago"] >= 45


async def test_panel_shows_outbox_ai_engine_and_is_staff_only(api, signup, session, live_redis):
    headers = await moderator(signup, session)
    session.add_all(
        [
            OutboxJob(job_type="claim.submitted", payload={"claim_id": "x"}),
            OutboxJob(job_type="claim.submitted", payload={"claim_id": "y"}, last_error="boom"),
        ]
    )
    await session.commit()
    body = (await api.get(METRICS, headers=headers)).json()
    assert body["outbox"]["waiting"] >= 1 and body["outbox"]["failing"] >= 1
    assert body["ai"]["engine"] == "internal" and body["ai"]["provider"] is None
    assert "key" not in json.dumps(body["ai"]).lower()
    buyer, _ = await signup(BUYER)
    assert (await api.get(METRICS, headers=buyer)).status_code == 403
    assert (await api.get(METRICS)).status_code == 401


async def test_client_errors_are_kept_scrubbed_and_shown(api, signup, session, live_redis):
    headers = await moderator(signup, session)
    r = await api.post(
        CLIENT_ERRORS,
        json={
            "source": "web",
            "context": "boundary",
            "message": "Cannot read 'x' for 98 765 432 (amira@example.tn)",
            "stack": "TypeError at /check?phone=98765432\n    at Card (page.js:12:40)",
            "route": "/disputes/:id",
            "build": "dev",
            "request_id": "0123456789abcdef",
        },
    )
    assert r.status_code == 202, r.text
    row = await session.scalar(select(ClientError))
    assert row.source == "web" and row.route == "/disputes/:id"
    assert row.request_id == "0123456789abcdef"
    for value in (row.message, row.stack):
        assert not PHONE.search(value) and "amira@" not in value and "phone=" not in value
    panel = (await api.get(METRICS, headers=headers)).json()["client_errors"]
    assert panel["last_24h"] == 1 and panel["recent"][0]["context"] == "boundary"


async def test_client_errors_are_rate_limited_and_size_capped(api, session):
    session.add(Setting(key="ops_client_errors_per_ip_per_hour", value=2))
    await session.commit()
    try:
        body = {"source": "app", "context": "app_global", "message": "boom"}
        assert (await api.post(CLIENT_ERRORS, json=body)).status_code == 202
        assert (await api.post(CLIENT_ERRORS, json=body)).status_code == 202
        r = await api.post(CLIENT_ERRORS, json=body)
        assert r.status_code == 429 and r.json()["error"]["retry_after_seconds"] > 0
        too_long = {**body, "message": "x" * 501}
        assert (await api.post(CLIENT_ERRORS, json=too_long)).status_code == 422
        bad = {**body, "source": "server"}
        assert (await api.post(CLIENT_ERRORS, json=bad)).status_code == 422
    finally:
        await session.execute(
            delete(Setting).where(Setting.key == "ops_client_errors_per_ip_per_hour")
        )
        await session.commit()


async def test_old_client_errors_are_pruned(session):
    session.add_all(
        [
            ClientError(source="web", context="page_error", message="old"),
            ClientError(source="web", context="page_error", message="new"),
        ]
    )
    await session.commit()
    await session.execute(
        update(ClientError)
        .where(ClientError.message == "old")
        .values(created_at=datetime.now(UTC) - timedelta(days=15))
    )
    await session.commit()
    assert await client_errors.prune(session) == 1
    await session.commit()
    left = list(await session.scalars(select(ClientError.message)))
    assert left == ["new"]
    assert await session.scalar(select(func.count()).select_from(ClientError)) == 1
