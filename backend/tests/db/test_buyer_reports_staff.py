"""Leaked buyer reports (services/buyer_reports/, /api/v1/moderation/buyer-reports/*): a report's
watermark code traces back to the store account that read it; staff revoke that account's buyer
reports (a sanction: the store is told, its other lookups stay) and give them back; the nightly
scan flags accounts whose buyer checks far exceed their orders (settings), through the outbox."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models.images import Notification
from app.models.system import AuditLog, BuyerCheckFlag, Lookup, OutboxJob, Setting
from app.services.buyer_reports import flags as flag_service
from app.services.buyer_reports.jobs import queue_daily_scan
from app.services.buyer_reports.trace import clean_code
from app.services.outbox import HANDLERS
from tests.db.test_admin import with_role

BASE = "/api/v1/moderation/buyer-reports"
MOD, STORE_OWNER, BUYER = "22000002", "98765432", "22111111"


@pytest.fixture
async def mod(signup, session):
    return (await with_role(signup, session, MOD, "moderator"))[0]


async def _store(signup, verified_stores):
    headers, user_id = await signup(STORE_OWNER)
    await verified_stores.add(user_id)
    return headers, user_id


async def _check(api, headers, phone=BUYER) -> dict:
    r = await api.post("/api/v1/lookup/phone", json={"phone": phone}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_codes_are_read_as_typed():
    assert clean_code(" 7f3a-9c21 ") == "7F3A9C21"
    assert clean_code("#7F3A 9C21") == "7F3A9C21"
    assert clean_code("") is None and clean_code("??") is None


async def test_trace_a_code_to_the_store_that_read_it(api, signup, session, verified_stores, mod):
    await signup(BUYER)
    store, store_id = await _store(signup, verified_stores)
    report = (await _check(api, store))["buyer_report"]
    await _check(api, store)  # the same number twice
    code = report["watermark"]

    r = await api.post(f"{BASE}/trace", json={"code": code.lower()}, headers=mod)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["found"] is True and body["code"] == code
    assert body["account"]["id"] == store_id
    assert body["store"]["name"]  # the store it ran then
    assert body["number"]["masked"].endswith("111") and "•" in body["number"]["masked"]
    assert body["number"]["cluster_id"]
    assert body["same_number_checks"] == 2
    assert body["numbers"]["checks"] == 2 and body["numbers"]["orders"] == 0
    assert body["revocation"] is None
    assert "22111111" not in r.text  # never the number in full

    unknown = (await api.post(f"{BASE}/trace", json={"code": "00000000"}, headers=mod)).json()
    assert unknown == {**unknown, "found": False}
    traced = await session.scalar(
        select(func.count()).where(AuditLog.action == "buyer_report.traced")
    )
    assert traced == 2

    user, _ = await signup("22111112")
    assert (await api.post(f"{BASE}/trace", json={"code": code}, headers=user)).status_code == 403


async def test_revoke_then_restore(api, signup, session, verified_stores, mod):
    await signup(BUYER)
    store, store_id = await _store(signup, verified_stores)
    assert (await _check(api, store))["buyer_report"] is not None

    r = await api.post(
        f"{BASE}/accounts/{store_id}/revoke",
        json={"reason": "Capture d'un rapport acheteur publiée dans un groupe Facebook"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert r.json()["revocation"]["until"] is None
    after = await _check(api, store)
    assert after["buyer_report"] is None  # the store side only
    assert after["claims_by_buyers"] is not None
    told = await session.scalar(
        select(Notification.payload).where(
            Notification.user_id == store_id, Notification.kind == "sanction.imposed"
        )
    )
    assert told["kind"] == "buyer_checks_revoked"
    twice = await api.post(
        f"{BASE}/accounts/{store_id}/revoke", json={"reason": "encore une fois"}, headers=mod
    )
    assert twice.status_code == 409 and twice.json()["error"]["code"] == "already_revoked"
    own = (await api.get("/api/v1/me/sanctions", headers=store)).json()
    assert any(s["kind"] == "buyer_checks_revoked" for s in _items(own))

    r = await api.post(
        f"{BASE}/accounts/{store_id}/restore",
        json={"reason": "Le compte a montré que la capture venait d'un autre téléphone"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert r.json()["lifted_at"] is not None
    assert (await _check(api, store))["buyer_report"] is not None
    again = await api.post(
        f"{BASE}/accounts/{store_id}/restore", json={"reason": "encore une fois"}, headers=mod
    )
    assert again.status_code == 409 and again.json()["error"]["code"] == "not_revoked"


async def test_nightly_scan_flags_checks_far_above_orders(
    api, signup, session, verified_stores, mod
):
    store, store_id = await _store(signup, verified_stores)
    session.add_all(
        [
            Setting(key="buyer_check_flag_min_checks", value=3),
            Setting(key="buyer_check_flag_ratio", value=2),
        ]
    )
    await session.commit()
    for n in range(4):
        await _check(api, store, f"2211112{n}")
    # Two old checks are outside the 30 days: 2 checks left, under the minimum of 3.
    old = list(await session.scalars(select(Lookup.id).order_by(Lookup.created_at).limit(2)))
    await session.execute(
        update(Lookup)
        .where(Lookup.id.in_(old))
        .values(created_at=datetime.now(UTC) - timedelta(days=40))
    )
    await session.commit()

    assert await flag_service.scan(session) == 0
    await session.execute(update(Lookup).values(created_at=datetime.now(UTC)))
    await session.commit()
    assert await flag_service.scan(session) == 1
    assert await flag_service.scan(session) == 0  # one open flag per account (refreshed)
    await session.commit()

    flags = (await api.get(f"{BASE}/flags", headers=mod)).json()
    assert flags["open"] == 1 and flags["thresholds"] == {"days": 30, "min_checks": 3, "ratio": 2.0}
    [flag] = flags["items"]
    assert flag["account"]["id"] == store_id
    assert (flag["numbers"]["checks"], flag["numbers"]["numbers"], flag["numbers"]["orders"]) == (
        4,
        4,
        0,
    )
    r = await api.post(
        f"{BASE}/flags/{flag['id']}/clear",
        json={"reason": "Commandes groupées pour une association, expliquées par ticket"},
        headers=mod,
    )
    assert r.status_code == 200, r.text and r.json()["status"] == "cleared"
    assert await flag_service.scan(session) == 0  # cleared: not raised again for a while

    # Revoking from a flag closes it with the sanction.
    await session.execute(
        update(BuyerCheckFlag).values(decided_at=datetime.now(UTC) - timedelta(days=20))
    )
    await session.commit()
    assert await flag_service.scan(session) == 1
    await session.commit()
    [open_flag] = (await api.get(f"{BASE}/flags", headers=mod)).json()["items"]
    r = await api.post(
        f"{BASE}/accounts/{store_id}/revoke",
        json={"reason": "Vérifications sans commande, 4 numéros", "flag_id": open_flag["id"]},
        headers=mod,
    )
    assert r.status_code == 200, r.text and r.json()["flag_id"] == open_flag["id"]
    revoked = (await api.get(f"{BASE}/flags", params={"status": "revoked"}, headers=mod)).json()
    assert revoked["items"][0]["sanction_id"] and revoked["open"] == 0


async def test_scan_runs_through_the_outbox_once_a_day(session):
    assert "buyer_checks.scan" in HANDLERS
    assert await queue_daily_scan(session) is True
    assert await queue_daily_scan(session) is False
    rows = await session.scalar(
        select(func.count()).where(OutboxJob.job_type == "buyer_checks.scan")
    )
    assert rows == 1


def _items(body):
    return body["items"] if isinstance(body, dict) and "items" in body else body
