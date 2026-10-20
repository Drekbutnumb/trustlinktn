import asyncio
import os
import re
import types
import uuid
from datetime import UTC, date, datetime, timedelta

import asyncpg
from alembic.config import Config
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.checks import StoreCheck, StoreShareCode
from app.models.claims import Claim
from app.models.commerce import Order, TrustCard
from app.models.identity import ProfileHandleHistory
from app.models.stores import StoreDetails
from app.models.system import Lookup, Setting
from app.services import admin as admin_module
from app.services.checks import (
    CHANGE_KINDS,
    SUMMARY_CODES,
    Snapshot,
    changes_between,
)
from app.services.identity.service import IdentityService
from app.services.settings import DEFAULTS
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import fast_tracked, staff
from tests.db.test_outcomes import propose
from tests.db.test_public_disputes import approve as mod_approve
from tests.db.test_public_disputes import published_unverified
from tests.db.test_threads import reply

API = "/api/v1"
OWNER, OWNER_B, MOD, READER, OTHER_READER = (
    "98765432",
    "98111222",
    "22000888",
    "22000111",
    "22000222",
)
SELLER, AGENT = "97000333", "55999555"
PRIVATE_STORE = "https://www.instagram.com/only_private_shop/"
UNKNOWN_STORE = "https://www.instagram.com/never_heard_of_it/"
SHARE_CODE = re.compile(r"^[a-hj-km-np-z2-9]{8}$")


def _without_request_id(r):
    return {k: v for k, v in r.json()["error"].items() if k != "request_id"}


def month_of(days_ago: int) -> str:
    return (date.today() - timedelta(days=days_ago)).strftime("%Y-%m")


async def check(api, url, headers=None):
    r = await api.post(f"{API}/lookup/store", json={"url": url}, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


async def claim_on(api, signup, phone, store_url, days_ago=0):
    headers, _ = await signup(phone)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    incident = (date.today() - timedelta(days=days_ago)).isoformat()
    body = claim_body(ids, target={"type": "profile", "value": store_url}, incident_date=incident)
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return headers, r.json()["id"]


async def case_of(session, claim_id) -> str | None:
    claim = await session.get(Claim, uuid.UUID(str(claim_id)), populate_existing=True)
    return claim.case_number


async def final_review(api, mod, claim_id, decision, reason=None):
    body = {"decision": decision, **({"reason": reason} if reason else {})}
    r = await api.post(f"{API}/moderation/claims/{claim_id}/final-review", json=body, headers=mod)
    assert r.status_code == 200, r.text


async def moderator_outcome(api, mod, claim_id, outcome, reason):
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/outcome",
        json={"outcome": outcome, "reason": reason},
        headers=mod,
    )
    assert r.status_code == 200, r.text


async def settle(api, owner, buyer, claim_id):
    proposal = (await propose(api, owner, claim_id)).json()
    r = await api.post(
        f"{API}/claims/{claim_id}/resolutions/{proposal['id']}/accept", headers=buyer
    )
    assert r.status_code == 200, r.text


async def list_store(session, store, owner_id):
    session.add(
        TrustCard(
            slug=uuid.uuid4().hex[:10], profile_id=store.id, owner_user_id=uuid.UUID(owner_id)
        )
    )
    await session.commit()


async def set_setting(session, key, value):
    session.add(Setting(key=key, value=value))
    await session.commit()


async def confirmed_order(session, store, owner_id, buyer_phone, reference):
    ident, _ = await IdentityService(session, get_crypto()).add("phone", buyer_phone)
    now = datetime.now(UTC)
    session.add(
        Order(
            reference=reference,
            store_profile_id=store.id,
            seller_user_id=uuid.UUID(str(owner_id)),
            buyer_identifier_id=ident.id,
            items=[],
            total=10,
            confirm_token=f"tok-{reference}",
            status="delivered",
            buyer_confirmed_at=now,
            delivered_at=now,
            buyer_received_at=now,
        )
    )
    await session.commit()


async def world(api, signup, session, verified_stores):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    mod, _ = await staff(signup, session, MOD)
    w = types.SimpleNamespace(owner=owner, owner_id=owner_id, store=store, mod=mod, claims={})

    buyer, cid = await claim_on(api, signup, "22111111", store.url, 70)
    await mod_approve(api, mod, cid)
    await settle(api, owner, buyer, cid)
    w.claims["settled"] = cid

    _, cid = await claim_on(api, signup, "22222222", store.url, 40)
    await mod_approve(api, mod, cid)
    assert (await reply(api, owner, cid, "response")).status_code == 201
    await moderator_outcome(api, mod, cid, "contradicted", "Tracking shows the parcel arrived.")
    w.claims["decided"] = cid

    _, cid = await claim_on(api, signup, "22333333", store.url, 10)
    await published_unverified(session, cid)
    w.claims["unverified"] = cid

    _, cid = await claim_on(api, signup, "22444444", store.url, 5)
    await fast_tracked(session, cid)
    w.claims["final"] = cid

    _, cid = await claim_on(api, signup, "22555555", store.url, 0)
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(cid)).values(visibility="pending_public")
    )
    await session.commit()
    w.claims["legacy"] = cid

    _, cid = await claim_on(api, signup, "22666666", store.url, 3)
    await mod_approve(api, mod, cid)
    await moderator_outcome(api, mod, cid, "dismissed_insufficient", "Not enough in the evidence.")
    w.claims["dismissed"] = cid

    _, cid = await claim_on(api, signup, "22777777", store.url, 2)
    await published_unverified(session, cid)
    await final_review(api, mod, cid, "pull_back", "The store in the chat is another one.")
    w.claims["pulled"] = cid

    _, w.claims["private"] = await claim_on(api, signup, "22888888", store.url, 1)
    return w


def test_changes_count_only_what_grew():
    old = Snapshot(tier="under_review", under_review=2, reviewed_claims=1, answered=1)
    new = Snapshot(
        tier="single_report",
        under_review=1,
        reviewed_claims=3,
        answered=1,
        settled=1,
        confirmed_orders=4,
        public_disputes=9,
        photos_elsewhere=2,
    )
    got = [(c.kind, c.n) for c in changes_between(old, new)]
    assert got == [("new_reports", 2), ("settled", 1), ("new_orders", 4), ("tier_changed", 1)]
    assert [c.kind for c in changes_between(old, old)] == []
    assert {k for k, _ in got} <= set(CHANGE_KINDS)


def test_snapshot_round_trip_reads_old_shapes():
    snap = Snapshot(tier="corroborated", reviewed_claims=3, photos_elsewhere=2)
    assert Snapshot.from_json(snap.to_json()) == snap
    assert set(snap.to_json()) == {"tier", *SUMMARY_CODES}
    assert Snapshot.from_json({"tier": "single_report", "new_key": 5}) == Snapshot(
        tier="single_report"
    )
    assert Snapshot.from_json(None) == Snapshot()
    assert snap.summary() == [("reviewed_claims", 3), ("photos_elsewhere", 2)]


async def test_report_rows_states_and_what_never_shows(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    body = await check(api, w.store.url)
    rows = body["reports"]
    keys = {"type", "state", "status", "outcome", "month", "case_number"}
    assert all(set(r) == keys for r in rows)
    assert [r["state"] for r in rows] == [
        "under_review",
        "final_review",
        "unverified",
        "verified",
        "verified",
    ]
    legacy, final, unverified, decided, settled = rows
    assert legacy == {
        "type": "different_product",
        "state": "under_review",
        "status": "submitted",
        "outcome": None,
        "month": month_of(0),
        "case_number": None,
    }
    for row, key, status, outcome, days in (
        (final, "final", "awaiting_response", None, 5),
        (unverified, "unverified", "awaiting_response", None, 10),
        (decided, "decided", "closed_by_moderation", "contradicted", 40),
        (settled, "settled", "resolved_by_agreement", "refunded", 70),
    ):
        case = await case_of(session, w.claims[key])
        assert case and row["case_number"] == case, key
        assert (row["status"], row["outcome"], row["month"]) == (status, outcome, month_of(days))
        assert row["type"] == "different_product"
    shown = {r["case_number"] for r in rows if r["case_number"]}
    for key in ("dismissed", "pulled", "private"):
        assert await case_of(session, w.claims[key]) not in shown, key
    assert len(rows) == 5
    side = body["claims_by_buyers"]
    assert side["reviewed_total"] == 2 and side["under_review"] == 2
    assert side["under_final_review"] == 1
    thread = (await api.get(f"{API}/public/disputes/{settled['case_number']}")).json()
    assert thread["respondent"]["name"] == body["store"]["name"]
    assert thread["public_state"] == "verified"


async def test_rows_are_capped_by_the_setting(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    await set_setting(session, "lookup_report_rows", 2)
    body = await check(api, w.store.url)
    assert [r["state"] for r in body["reports"]] == ["under_review", "final_review"]
    assert DEFAULTS["lookup_report_rows"] == 20


async def test_a_phone_lookup_gains_nothing(api, signup, session):
    headers, _ = await signup("22111111")
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    await published_unverified(session, r.json()["id"])
    other, _ = await signup(READER)
    got = (await api.post(f"{API}/lookup/phone", json={"phone": SELLER}, headers=other)).json()
    assert got["claims_by_buyers"]["under_review"] == 1
    assert got["reports"] == [] and got["timeline"] == []
    assert got["since_last_check"] is None and got["store"] is None


async def test_a_claim_on_a_linked_number_is_a_row_without_a_page(api, signup, session):
    headers, _ = await signup("22111111")
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post(f"{API}/claims", json=body, headers=headers)).json()["id"]
    await published_unverified(session, claim_id)
    identity = IdentityService(session, get_crypto())
    phone = await identity.find("phone", SELLER)
    store, _ = await identity.add("profile", "https://www.facebook.com/fake.store.tn")
    await identity.add_edge(phone.id, store.id, "same_claim")
    await session.commit()
    got = await check(api, "https://www.facebook.com/fake.store.tn")
    assert got["claims_by_buyers"]["under_review"] == 1
    [row] = got["reports"]
    assert (row["state"], row["case_number"]) == ("unverified", None)
    assert await case_of(session, claim_id) is None


async def test_delivery_company_rows_never_include_an_agent(api, signup, session):
    headers, _ = await signup("22111111")
    base = {
        "incident_date": date.today().isoformat(),
        "direction": "to_delivery",
        "carrier_code": "intigo",
    }
    company = await api.post(
        f"{API}/claims",
        json={
            **base,
            "title": "Colis abîmé à la livraison",
            "type": "parcel_damaged",
            "target": {"type": "carrier", "value": "intigo"},
            "text": "Carton écrasé, vase cassé à l'ouverture.",
            "evidence_ids": await evidence_ids(api, headers, "item_photo"),
        },
        headers=headers,
    )
    assert company.status_code == 201, company.text
    agent = await api.post(
        f"{API}/claims",
        json={
            **base,
            "title": "Tentative sans appel",
            "type": "fake_delivery_attempt",
            "target": {"type": "phone", "value": AGENT},
            "text": "Le suivi indique une tentative, aucun appel.",
            "evidence_ids": await evidence_ids(api, headers, "call_log", "tracking_screenshot"),
        },
        headers=headers,
    )
    assert agent.status_code == 201, agent.text
    await published_unverified(session, company.json()["id"])
    await published_unverified(session, agent.json()["id"])

    r = await api.post(f"{API}/lookup/carrier", json={"carrier": "intigo"})
    assert r.status_code == 200, r.text
    body = r.json()
    [row] = body["reports"]
    case = await case_of(session, company.json()["id"])
    assert (row["state"], row["type"], row["case_number"]) == ("unverified", "parcel_damaged", case)
    assert await case_of(session, agent.json()["id"]) is None
    assert [e["kind"] for e in body["timeline"]] == ["first_public_dispute"]
    assert body["timeline"][0]["values"] == {"case_number": case}
    assert body["since_last_check"] is None
    assert AGENT not in r.text and "fake_delivery_attempt" not in r.text


async def test_timeline_events_oldest_first(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    body = await check(api, w.store.url)
    events = body["timeline"]
    assert all(set(e) == {"kind", "at", "values"} for e in events)
    stamps = [datetime.fromisoformat(e["at"]) for e in events]
    assert stamps == sorted(stamps)
    by_kind = {e["kind"]: e for e in events}
    assert sorted(by_kind) == [
        "decided",
        "first_public_dispute",
        "first_report",
        "first_seen",
        "owner_verified",
        "resolved",
    ]
    assert len(events) == 6
    store = body["store"]
    assert by_kind["owner_verified"]["values"] == {"kind": store["verification_kind"]}
    assert datetime.fromisoformat(by_kind["first_seen"]["at"]) == datetime.fromisoformat(
        store["first_seen"]
    )
    assert datetime.fromisoformat(by_kind["owner_verified"]["at"]) == datetime.fromisoformat(
        store["verified_since"]
    )
    settled_case = await case_of(session, w.claims["settled"])
    decided_case = await case_of(session, w.claims["decided"])
    assert by_kind["first_report"]["values"] == {"month": month_of(70)}
    assert by_kind["first_report"]["at"].startswith(f"{month_of(70)}-01")
    assert by_kind["first_public_dispute"]["values"] == {"case_number": settled_case}
    assert by_kind["resolved"]["values"] == {"outcome": "refunded", "case_number": settled_case}
    assert by_kind["decided"]["values"] == {"outcome": "contradicted", "case_number": decided_case}
    for word in ("Tracking shows", "Ordered a leather bag", "22111111", "refund sent"):
        assert word not in str(events)


async def test_timeline_name_change(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    old_handle = store.current_handle
    identity = IdentityService(session, get_crypto())
    renamed, _ = await identity.add("profile", "https://www.instagram.com/new_name_tn/")
    await identity.add_edge(store.identifier_id, renamed.id, "same_account")
    now = datetime.now(UTC)
    await session.execute(
        update(ProfileHandleHistory)
        .where(ProfileHandleHistory.profile_id == store.id)
        .values(seen_to=now)
    )
    session.add(ProfileHandleHistory(profile_id=store.id, handle="new_name_tn", seen_from=now))
    store.current_handle = "new_name_tn"
    await session.commit()
    events = (await check(api, "https://www.instagram.com/new_name_tn/"))["timeline"]
    [change] = [e for e in events if e["kind"] == "name_change"]
    assert change["values"] == {"from": old_handle, "to": "new_name_tn"}


async def test_store_block_names_the_store_only_when_something_is_public(
    api, signup, session, verified_stores
):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    got = (await check(api, store.url))["store"]
    assert got["profile_id"] == str(store.id) and got["name"] == store.current_handle
    session.add(
        StoreDetails(profile_id=store.id, owner_user_id=uuid.UUID(owner_id), name="Atelier Lina")
    )
    await session.commit()
    assert (await check(api, store.url))["store"]["name"] == "Atelier Lina"

    reader, _ = await signup(READER)
    await list_store(session, store, owner_id)
    r = await api.put(f"{API}/stores/{got['profile_id']}/follow", headers=reader)
    assert r.status_code == 200, r.text

    await claim_on(api, signup, "22111111", PRIVATE_STORE)
    for url in (UNKNOWN_STORE, PRIVATE_STORE):
        store_block = (await check(api, url))["store"]
        assert store_block["profile_id"] is None and store_block["name"] is None
        assert store_block["first_seen"] is None and store_block["previous_handles"] == []


async def test_since_last_check_follows_what_changed(api, signup, session, verified_stores):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    mod, _ = await staff(signup, session, MOD)
    reader, reader_id = await signup(READER)

    assert (await check(api, store.url))["since_last_check"] is None
    assert await session.scalar(select(func.count()).select_from(StoreCheck)) == 0
    assert (await check(api, store.url, reader))["since_last_check"] is None
    assert await session.scalar(select(func.count()).select_from(StoreCheck)) == 1
    again = (await check(api, store.url, reader))["since_last_check"]
    assert again["changes"] == [] and again["checked_at"]

    async def since():
        got = (await check(api, store.url, reader))["since_last_check"]
        return [(c["kind"], c["n"]) for c in got["changes"]]

    buyer, cid = await claim_on(api, signup, "22111111", store.url)
    await published_unverified(session, cid)
    assert await since() == [("new_under_review", 1), ("tier_changed", 1)]
    assert await since() == []
    await final_review(api, mod, cid, "confirm")
    assert await since() == [("new_reports", 1), ("tier_changed", 1)]
    assert (await reply(api, owner, cid, "response")).status_code == 201
    assert await since() == [("answered", 1)]
    await settle(api, owner, buyer, cid)
    assert await since() == [("settled", 1)]
    await confirmed_order(session, store, owner_id, "22999999", "ORD-CHK001")
    assert await since() == [("new_orders", 1)]

    row = await session.scalar(
        select(StoreCheck)
        .where(StoreCheck.user_id == uuid.UUID(reader_id))
        .execution_options(populate_existing=True)
    )
    assert row.previous_snapshot is not None and row.previous_checked_at is not None
    assert Snapshot.from_json(row.snapshot).confirmed_orders == 1
    assert Snapshot.from_json(row.previous_snapshot).confirmed_orders == 0
    logged = await session.scalar(
        select(func.count())
        .select_from(Lookup)
        .where(Lookup.user_id == uuid.UUID(reader_id), Lookup.query_type == "store")
    )
    assert logged == 8


async def test_a_store_with_nothing_public_is_never_recorded(api, signup, session):
    reader, _ = await signup(READER)
    await claim_on(api, signup, "22111111", PRIVATE_STORE)
    for url in (UNKNOWN_STORE, PRIVATE_STORE):
        assert (await check(api, url, reader))["since_last_check"] is None
    assert await session.scalar(select(func.count()).select_from(StoreCheck)) == 0
    mine = (await api.get(f"{API}/me/checks", headers=reader)).json()
    assert mine == {"followed": [], "recent": []}


async def test_the_store_report_says_whether_the_reader_follows_it(
    api, signup, session, verified_stores
):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    await list_store(session, store, owner_id)
    reader, _ = await signup(READER)
    assert (await check(api, store.url))["viewer"] is None
    assert (await check(api, store.url, reader))["viewer"] == {"following": False}
    assert (await api.put(f"{API}/stores/{store.id}/follow", headers=reader)).status_code == 200
    assert (await check(api, store.url, reader))["viewer"] == {"following": True}
    assert (await api.delete(f"{API}/stores/{store.id}/follow", headers=reader)).status_code == 200
    assert (await check(api, store.url, reader))["viewer"] == {"following": False}
    unknown = await check(api, "https://www.instagram.com/nobody.here.demo/", reader)
    assert unknown["store"]["profile_id"] is None and unknown["viewer"] is None


async def test_my_checks_followed_and_recent(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    _, owner_b_id = await signup(OWNER_B)
    other = await verified_stores.add(uuid.UUID(owner_b_id))
    reader, _ = await signup(READER)
    assert (await api.get(f"{API}/me/checks")).status_code == 401

    await list_store(session, store, owner_id)
    assert (await api.put(f"{API}/stores/{store.id}/follow", headers=reader)).status_code == 200
    mine = (await api.get(f"{API}/me/checks", headers=reader)).json()
    assert mine["recent"] == []
    [followed] = mine["followed"]
    assert followed["id"] is None and followed["checked_at"] is None and followed["changes"] == []
    assert followed["store"] == {
        "profile_id": str(store.id),
        "name": store.current_handle,
        "url": store.url,
        "platform": "instagram",
        "handle": store.current_handle,
        "verified": True,
        "verification_kind": followed["store"]["verification_kind"],
    }
    assert followed["tier"] == "no_reports" and followed["summary"] == []

    await check(api, store.url, reader)
    await check(api, other.url, reader)
    mine = (await api.get(f"{API}/me/checks", headers=reader)).json()
    assert [c["store"]["profile_id"] for c in mine["followed"]] == [str(store.id)]
    assert [c["store"]["profile_id"] for c in mine["recent"]] == [str(other.id)]
    assert mine["followed"][0]["checked_at"] and mine["followed"][0]["id"]
    assert mine["recent"][0]["changes"] == []

    _, cid = await claim_on(api, signup, "22111111", other.url)
    await published_unverified(session, cid)
    [recent] = (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"]
    assert [(c["kind"], c["n"]) for c in recent["changes"]] == [
        ("new_under_review", 1),
        ("tier_changed", 1),
    ]
    assert recent["tier"] == "under_review"
    assert recent["summary"] == [
        {"code": "under_review", "n": 1},
        {"code": "public_disputes", "n": 1},
    ]
    assert (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"][0]["changes"]
    await check(api, other.url, reader)
    _, third_id = await signup("98333444")
    third = await verified_stores.add(uuid.UUID(third_id))
    await check(api, third.url, reader)
    recent = (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"]
    assert [c["store"]["profile_id"] for c in recent] == [str(third.id), str(other.id)]
    await set_setting(session, "my_checks_recent_max", 1)
    recent = (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"]
    assert [c["store"]["profile_id"] for c in recent] == [str(third.id)]
    stranger, _ = await signup(OTHER_READER)
    assert (await api.get(f"{API}/me/checks", headers=stranger)).json() == {
        "followed": [],
        "recent": [],
    }


async def test_a_phone_number_is_never_kept_in_my_checks(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    reader, _ = await signup(READER)
    headers, _ = await signup("22111111")
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post(f"{API}/claims", json=body, headers=headers)).json()["id"]
    await published_unverified(session, claim_id)

    r = await api.post(f"{API}/lookup/phone", json={"phone": SELLER}, headers=reader)
    assert r.status_code == 200
    r = await api.post(
        f"{API}/lookup/store", json={"url": "https://wa.me/21697000333"}, headers=reader
    )
    assert r.status_code == 401 and r.json()["error"]["code"] == "auth_required"
    assert await session.scalar(select(func.count()).select_from(StoreCheck)) == 0
    assert (await api.get(f"{API}/me/checks", headers=reader)).json() == {
        "followed": [],
        "recent": [],
    }
    await check(api, store.url, reader)
    assert await session.scalar(select(func.count()).select_from(StoreCheck)) == 1
    assert SELLER not in str((await api.get(f"{API}/me/checks", headers=reader)).json())


async def test_forget_a_check(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    reader, _ = await signup(READER)
    stranger, _ = await signup(OTHER_READER)
    await check(api, store.url, reader)
    [mine] = (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"]

    assert (await api.delete(f"{API}/me/checks/{mine['id']}")).status_code == 401
    r = await api.delete(f"{API}/me/checks/{mine['id']}", headers=stranger)
    assert r.status_code == 404 and r.json()["error"]["code"] == "check_not_found"
    r = await api.delete(f"{API}/me/checks/{mine['id']}", headers=reader)
    assert r.status_code == 204 and r.content == b""
    assert (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"] == []
    r = await api.delete(f"{API}/me/checks/{mine['id']}", headers=reader)
    assert r.status_code == 404 and r.json()["error"]["code"] == "check_not_found"
    r = await api.delete(f"{API}/me/checks/{uuid.uuid4()}", headers=reader)
    assert r.status_code == 404

    row = await session.get(StoreCheck, uuid.UUID(mine["id"]), populate_existing=True)
    assert row.removed_at is not None
    assert (await check(api, store.url, reader))["since_last_check"] is None
    rows = (await session.scalars(select(StoreCheck))).all()
    assert len(rows) == 2 and sum(r.removed_at is None for r in rows) == 1
    [again] = (await api.get(f"{API}/me/checks", headers=reader)).json()["recent"]
    assert again["id"] != mine["id"]


async def share(api, q, headers=None):
    return await api.post(f"{API}/lookup/store/share", json={"q": q}, headers=headers or {})


async def test_share_gives_one_short_code_per_store(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    _, other_id = await signup(OWNER_B)
    other = await verified_stores.add(uuid.UUID(other_id))

    r = await share(api, store.url)
    assert r.status_code == 200, r.text
    code = r.json()["code"]
    base = get_settings().public_base_url.rstrip("/")
    assert SHARE_CODE.match(code) and r.json()["url"] == f"{base}/check/s/{code}"
    reader, _ = await signup(READER)
    variant = f"instagram.com/{store.current_handle.upper()}"
    again = await share(api, variant, reader)
    assert again.status_code == 200 and again.json()["code"] == code
    assert await session.scalar(select(func.count()).select_from(StoreShareCode)) == 1
    other_code = (await share(api, other.url)).json()["code"]
    assert other_code != code and SHARE_CODE.match(other_code)

    await set_setting(session, "check_share_code_length", 3)
    _, third_id = await signup("98333444")
    third = await verified_stores.add(uuid.UUID(third_id))
    assert len((await share(api, third.url)).json()["code"]) == 6


async def test_a_number_can_never_be_shared(api, signup):
    for q in ("22123456", "+216 22 123 456", "d17 22123456", "https://wa.me/21622123456"):
        r = await share(api, q)
        assert r.status_code == 400, q
        assert r.json()["error"]["code"] == "not_a_store", q


async def test_no_code_for_an_unknown_store_or_one_with_only_a_private_claim(api, signup, session):
    await claim_on(api, signup, "22111111", PRIVATE_STORE)
    unknown = await share(api, UNKNOWN_STORE)
    private = await share(api, PRIVATE_STORE)
    for r in (unknown, private):
        assert r.status_code == 404 and r.json()["error"]["code"] == "store_unknown"
    assert _without_request_id(unknown) == _without_request_id(private)
    assert await session.scalar(select(func.count()).select_from(StoreShareCode)) == 0


async def test_share_is_rate_limited(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    await set_setting(session, "check_share_per_ip_per_hour", 2)
    for _ in range(2):
        assert (await share(api, store.url)).status_code == 200
    r = await share(api, store.url)
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    assert r.json()["error"]["retry_after_seconds"] > 0


async def test_shared_preview_is_neutral(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    await confirmed_order(session, w.store, w.owner_id, "22999999", "ORD-SHR001")
    code = (await share(api, w.store.url)).json()["code"]
    r = await api.get(f"{API}/public/checks/{code}")
    assert r.status_code == 200, r.text
    got = r.json()
    assert set(got) == {"store", "tier", "counts", "as_of"}
    assert set(got["counts"]) == {"public_disputes", "resolved", "unanswered", "confirmed_orders"}
    assert got["counts"] == {
        "public_disputes": 4,
        "resolved": 1,
        "unanswered": 2,
        "confirmed_orders": 1,
    }
    assert got["store"]["name"] == w.store.current_handle and got["store"]["verified"] is True
    assert got["store"]["url"] == w.store.url and got["store"]["platform"] == "instagram"
    assert got["tier"] == (await check(api, w.store.url))["claims_by_buyers"]["tier"]
    assert datetime.fromisoformat(got["as_of"]) <= datetime.now(UTC)
    text_ = r.text.lower()
    for word in ("evidence", "claim", "case_number", "buyer", "phone", "tl-20", "refund"):
        assert word not in text_, word
    assert (await api.get(f"{API}/public/checks/{code.upper()}")).status_code == 200
    r = await api.get(f"{API}/public/checks/zzzzzzzz")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


async def test_shared_preview_stops_when_nothing_is_public_any_more(api, signup, session):
    mod, _ = await staff(signup, session, MOD)
    store_url = "https://www.instagram.com/short_lived_shop/"
    _, cid = await claim_on(api, signup, "22111111", store_url)
    await published_unverified(session, cid)
    code = (await share(api, store_url)).json()["code"]
    got = (await api.get(f"{API}/public/checks/{code}")).json()
    assert got["counts"]["public_disputes"] == 1 and got["store"]["verified"] is False
    await final_review(api, mod, cid, "pull_back", "The store in the chat is another one.")
    assert (await api.get(f"{API}/public/checks/{code}")).status_code == 404


def test_settings_have_defaults_and_minimums():
    keys = (
        "lookup_report_rows",
        "my_checks_recent_max",
        "my_checks_followed_max",
        "check_share_per_ip_per_hour",
        "check_share_code_length",
    )
    for key in keys:
        assert key in DEFAULTS and key in admin_module.SETTING_MINIMUMS, key
    assert DEFAULTS["lookup_report_rows"] == 20
    assert admin_module.SETTING_MINIMUMS["check_share_code_length"] == 6


def test_migration_0028_upgrades_downgrades_and_upgrades_again():
    s = get_settings()
    worker = os.environ.get("PYTEST_XDIST_WORKER", "")
    name = f"{os.environ.get('TEST_DB_NAME') or f'{s.postgres_db}_test'}_mig{worker}"
    ours = ("store_checks", "store_share_codes")

    async def admin_call(drop_only: bool):
        conn = await asyncpg.connect(
            host=s.postgres_host,
            port=s.postgres_port,
            user=s.postgres_user,
            password=s.postgres_password.get_secret_value(),
            database="postgres",
        )
        try:
            await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
            if not drop_only:
                await conn.execute(f'CREATE DATABASE "{name}"')
        finally:
            await conn.close()

    async def state(url):
        engine = create_async_engine(url, poolclass=NullPool)
        try:
            async with engine.connect() as conn:
                rows = await conn.execute(
                    text(
                        "SELECT table_name FROM information_schema.tables "
                        "WHERE table_schema = 'public' AND table_name = ANY(:names)"
                    ),
                    {"names": list(ours)},
                )
                version = await conn.scalar(text("SELECT version_num FROM alembic_version"))
                return sorted(r[0] for r in rows), version
        finally:
            await engine.dispose()

    asyncio.run(admin_call(drop_only=False))
    try:
        url = s.database_url.set(database=name)
        cfg = Config(str(os.path.join(os.path.dirname(__file__), "..", "..", "alembic.ini")))
        cfg.attributes["database_url"] = url
        command.upgrade(cfg, "head")
        tables, version = asyncio.run(state(url))
        assert tables == sorted(ours) and version >= "0028"
        command.downgrade(cfg, "0027")
        assert asyncio.run(state(url)) == ([], "0027")
        command.upgrade(cfg, "head")
        tables, _ = asyncio.run(state(url))
        assert tables == sorted(ours)
    finally:
        asyncio.run(admin_call(drop_only=True))
