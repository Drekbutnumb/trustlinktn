import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.credibility import TrustScore
from app.models.identity import ProfileHandleHistory
from app.models.system import Lookup, Setting
from app.models.users import User
from app.services import settings as settings_module
from app.services.identity.service import IdentityService
from app.services.settings import DEFAULTS, DEMO_DEFAULTS, get_setting
from app.services.trust_score import TrustScoreService
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import fast_tracked, staff
from tests.db.test_public_disputes import published_unverified
from tests.db.test_threads import approve, reply

STORE = "https://www.facebook.com/fake.store.tn"
BUYER, SELLER, OTHER = "22111111", "98765432", "55123456"


async def age(session, user_id, days=30):
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=days))
    )
    await session.commit()


async def file(api, headers, target, type_="different_product", kinds=DIFFERENT_PRODUCT):
    ids = await evidence_ids(api, headers, *kinds)
    r = await api.post(
        "/api/v1/claims", json=claim_body(ids, target=target, type=type_), headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def store_lookup(api, url=STORE):
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def test_unknown_store_is_all_zeros(api):
    body = await store_lookup(api, "instagram.com/never_reported")
    assert body["claims_by_buyers"] == {
        "under_review": 0,
        "under_review_by_type": {},
        "under_final_review": 0,
        "under_final_review_by_type": {},
        "reviewed_total": 0,
        "by_type": {},
        "by_status": {},
        "by_outcome": {},
        "tier": "no_reports",
    }
    assert body["claims_by_sellers"] is None
    store = body["store"]
    assert store["owner_verified"] is False and store["first_seen"] is None
    assert store["previous_handles"] == [] and store["reviewed_claims"] == 0
    assert body["link_unresolved"] is False


async def test_private_claim_is_invisible(api, signup, session):
    headers, user_id = await signup(BUYER)
    await age(session, user_id)  # every claim starts private, even an old account's
    await file(api, headers, {"type": "profile", "value": STORE})
    assert (await store_lookup(api))["claims_by_buyers"]["under_review"] == 0


async def test_under_review_then_reviewed(api, signup, session):
    headers, user_id = await signup(BUYER)
    await age(session, user_id)
    claim_id = await file(api, headers, {"type": "profile", "value": STORE})
    await published_unverified(session, claim_id)  # "Non vérifié": counts as under review

    body = await store_lookup(api, "fb.com/FAKE.STORE.TN")  # other format, same store
    assert body["claims_by_buyers"]["under_review"] == 1
    # Under review: count + type only, no details, no verdict.
    assert body["claims_by_buyers"]["under_review_by_type"] == {"different_product": 1}
    assert body["claims_by_buyers"]["by_type"] == {}
    assert body["claims_by_buyers"]["tier"] == "under_review"

    # A moderator's final review confirms it ("Vérifié": a reviewed claim).
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(visibility="public", status="awaiting_response", unverified_published_at=None)
    )
    await session.commit()
    side = (await store_lookup(api))["claims_by_buyers"]
    assert side == {
        "under_review": 0,
        "under_review_by_type": {},
        "under_final_review": 0,
        "under_final_review_by_type": {},
        "reviewed_total": 1,
        "by_type": {"different_product": 1},
        "by_status": {"awaiting_response": 1},
        "by_outcome": {},
        "tier": "single_report",  # score not computed yet in this test: fallback tier
    }


async def test_claim_on_linked_number_shows_on_store(api, signup, session):
    headers, user_id = await signup(BUYER)
    await age(session, user_id)
    await published_unverified(
        session, await file(api, headers, {"type": "phone", "value": SELLER})
    )
    identity = IdentityService(session, get_crypto())
    phone = await identity.find("phone", SELLER)
    store, _ = await identity.add("profile", STORE)
    await identity.add_edge(phone.id, store.id, "same_claim")
    await session.commit()
    assert (await store_lookup(api))["claims_by_buyers"]["under_review"] == 1


async def test_store_lookup_rejects_phone_links(api):
    r = await api.post("/api/v1/lookup/store", json={"url": "https://wa.me/21698765432"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "auth_required"


async def test_phone_lookup_needs_account(api):
    r = await api.post("/api/v1/lookup/phone", json={"phone": SELLER})
    assert r.status_code == 401


async def store_reports_buyer(api, signup, session, verified_stores) -> str:
    seller, seller_id = await signup(SELLER)
    await verified_stores.add(seller_id)
    await age(session, seller_id)
    ids = await evidence_ids(api, seller, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": BUYER},
    )
    r = await api.post("/api/v1/claims", json=body, headers=seller)
    assert r.status_code == 201, r.text
    await published_unverified(session, r.json()["id"])  # under review (weight 0)
    return r.json()["id"]


async def test_buyer_side_hidden_from_regular_users(api, signup, session, verified_stores):
    await store_reports_buyer(api, signup, session, verified_stores)
    someone, _ = await signup(OTHER)
    body = (await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=someone)).json()
    assert body["claims_by_sellers"] is None
    assert body["buyer_report"] is None
    assert body["claims_by_buyers"]["under_review"] == 0


async def test_store_gets_buyer_report(api, signup, session, verified_stores):
    claim_id = await store_reports_buyer(api, signup, session, verified_stores)
    checker, checker_id = await signup(OTHER)
    await verified_stores.add(checker_id)

    async def check(phone):
        r = await api.post("/api/v1/lookup/phone", json={"phone": phone}, headers=checker)
        return r.json()

    # Not reviewed yet -> not found, and the tier doesn't hint at the pending claim.
    body = await check(BUYER)
    assert body["claims_by_sellers"] is None
    report = body["buyer_report"]
    assert report["reported"] is False and report["items"] == []
    assert report["tier"] == "no_reports"
    assert len(report["watermark"]) == 8
    # One code per lookup: the agent report carries the same (logged) watermark.
    agent = body["delivery_agent_report"]
    assert agent["watermark"] == report["watermark"]
    assert set(agent) == {"reported", "total", "distinct_reporters", "items", "tier", "watermark"}

    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(visibility="public", status="unanswered", unverified_published_at=None)
    )
    await session.commit()
    report = (await check("+216 22 111 111"))["buyer_report"]
    assert report["reported"] is True and report["tier"] == "single_report"
    assert report["total"] == 1 and report["distinct_stores"] == 1
    [item] = report["items"]
    assert item["month"] == claim_body([])["incident_date"][:7]
    assert item["type"] == "refused_on_delivery"
    assert item["buyer_replied"] is False
    assert (await check("22111112"))["buyer_report"]["reported"] is False

    logged = await session.scalar(
        select(Lookup.watermark_code).where(Lookup.watermark_code == report["watermark"])
    )
    assert logged == report["watermark"]


async def test_dismissed_claims_never_reach_stores(api, signup, session, verified_stores):
    claim_id = await store_reports_buyer(api, signup, session, verified_stores)
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(visibility="public", status="removed_by_moderation", outcome_code="dismissed")
    )
    await session.commit()
    checker, checker_id = await signup(OTHER)
    await verified_stores.add(checker_id)
    r = await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=checker)
    assert r.json()["buyer_report"]["reported"] is False
    # The buyer still sees it in their self-check.
    buyer, _ = await signup(BUYER)
    against = (await api.get("/api/v1/me/claims-against", headers=buyer)).json()
    assert [c["outcome"] for c in against] == ["dismissed"]


async def test_self_check_sees_both_sides(api, signup, session, verified_stores):
    await store_reports_buyer(api, signup, session, verified_stores)
    buyer, _ = await signup(BUYER)
    r = await api.post("/api/v1/lookup/phone", json={"phone": "+216 22 111 111"}, headers=buyer)
    body = r.json()
    assert body["is_self"] is True
    assert body["claims_by_sellers"]["under_review"] == 1
    assert body["display"] == "+216 •••••111"


async def test_staff_sees_buyer_side(api, signup, session, verified_stores):
    await store_reports_buyer(api, signup, session, verified_stores)
    mod, mod_id = await signup(OTHER)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    body = (await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=mod)).json()
    assert body["claims_by_sellers"]["under_review"] == 1


async def test_lookups_are_logged(api, signup, session):
    headers, _ = await signup(BUYER)
    await store_lookup(api)
    await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=headers)
    rows = (await session.execute(select(Lookup.query_type, Lookup.purpose))).all()
    assert sorted(rows) == [("phone", "seller_check"), ("store", "seller_check")]


async def test_phone_lookup_rate_limit(api, signup, session):
    session.add(Setting(key="phone_lookups_per_user_per_day", value=2))
    await session.commit()
    headers, _ = await signup(BUYER)
    for _ in range(2):
        r = await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=headers)
        assert r.status_code == 200
    r = await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=headers)
    assert r.status_code == 429
    # Checking your own number is never limited.
    r = await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=headers)
    assert r.status_code == 200


async def test_store_lookup_rate_limit(api, session):
    session.add(Setting(key="store_lookups_per_ip_per_hour", value=2))
    await session.commit()
    for _ in range(2):
        await store_lookup(api)
    r = await api.post("/api/v1/lookup/store", json={"url": STORE})
    assert r.status_code == 429
    # The scanner shows a countdown: the wait is in the body and the standard header.
    err = r.json()["error"]
    assert err["code"] == "rate_limited"
    assert 0 < err["retry_after_seconds"] <= 3600
    assert r.headers["retry-after"] == str(err["retry_after_seconds"])
    assert await session.scalar(select(func.count()).select_from(Lookup)) == 2


async def test_per_ip_limits_are_wider_with_the_demo_tools(session, monkeypatch):
    """One laptop (web proxy, e2e, rehearsal, jury) = one IP: the demo default keeps the
    scanner open; a settings row still wins; production keeps the real default."""
    key = "store_lookups_per_ip_per_hour"
    assert set(DEMO_DEFAULTS) <= set(DEFAULTS)  # same keys, no invented setting
    assert DEMO_DEFAULTS[key] > DEFAULTS[key] == 60
    for demo, expected in ((True, DEMO_DEFAULTS[key]), (False, DEFAULTS[key])):
        conf = get_settings().model_copy(update={"app_env": "dev", "demo_tools": demo})
        monkeypatch.setattr(settings_module, "get_settings", lambda conf=conf: conf)
        assert await get_setting(session, key) == expected
        assert await get_setting(session, "phone_lookups_per_user_per_day") == 30  # not per IP
    session.add(Setting(key=key, value=2))
    await session.commit()
    assert await get_setting(session, key) == 2


async def test_share_link_is_flagged_unresolved(api):
    body = await store_lookup(api, "https://www.facebook.com/share/1AbCdEf/")
    assert body["link_unresolved"] is True  # the UI asks for the page address
    assert (await store_lookup(api))["link_unresolved"] is False


async def test_stale_stored_tier_never_contradicts_the_facts(api, signup, session):
    headers, user_id = await signup(BUYER)
    await age(session, user_id)
    await published_unverified(
        session, await file(api, headers, {"type": "profile", "value": STORE})
    )
    # A row left over from before (e.g. a split moved the claims away).
    identity = IdentityService(session, get_crypto())
    cluster_id = await identity.cluster_id_of((await identity.find("profile", STORE)).id)
    session.add(
        TrustScore(
            cluster_id=cluster_id,
            side="seller",
            score=80,
            tier="corroborated",
            score_version="v1",
            breakdown={},
            computed_at=datetime.now(UTC),
        )
    )
    await session.commit()
    assert (await store_lookup(api))["claims_by_buyers"]["tier"] == "under_review"


async def test_fast_tracked_claim_shows_under_final_review(api, signup, session):
    """AI fast-tracked, no moderator yet: count + type only, not a reviewed claim, same
    tier as the trust score; a moderator's final review turns it into reviewed facts."""
    reporters = []
    for phone in (BUYER, OTHER):
        headers, user_id = await signup(phone)
        await age(session, user_id)
        reporters.append(await file(api, headers, {"type": "profile", "value": STORE}))
    pending, fast = reporters
    await published_unverified(session, pending)  # "Non vérifié": under review
    await fast_tracked(session, fast)
    body = await store_lookup(api)
    side = body["claims_by_buyers"]
    assert (side["under_review"], side["under_review_by_type"]) == (1, {"different_product": 1})
    assert side["under_final_review"] == 1
    assert side["under_final_review_by_type"] == {"different_product": 1}
    assert (side["reviewed_total"], side["by_type"], side["by_status"]) == (0, {}, {})
    assert side["tier"] == "under_final_review"
    assert body["store"]["reviewed_claims"] == 0 and body["store"]["first_seen"]
    row = await TrustScoreService(session).recompute_for_claim(uuid.UUID(fast))
    assert (row.tier, row.score, row.breakdown["under_final_review"]) == (
        "under_final_review",
        0.0,
        1,
    )

    mod, _ = await staff(signup, session, "22000002")
    url = f"/api/v1/moderation/claims/{fast}/final-review"
    r = await api.post(url, json={"decision": "confirm"}, headers=mod)
    assert r.status_code == 200, r.text
    await TrustScoreService(session).recompute_for_claim(uuid.UUID(fast))
    await session.commit()
    body = await store_lookup(api)
    side = body["claims_by_buyers"]
    assert (side["under_final_review"], side["under_final_review_by_type"]) == (0, {})
    assert (side["reviewed_total"], side["by_type"]) == (1, {"different_product": 1})
    assert side["under_review"] == 1 and side["tier"] == "single_report"
    assert body["store"]["reviewed_claims"] == 1

    # Pulled back at the final review: gone from the public facts.
    r = await api.post(
        f"/api/v1/moderation/claims/{pending}/final-review",
        json={"decision": "pull_back", "reason": "The store in the chat is another one."},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    side = (await store_lookup(api))["claims_by_buyers"]
    assert (side["under_review"], side["under_final_review"], side["reviewed_total"]) == (0, 0, 1)


async def test_store_fact_sheet(api, signup, session, verified_stores):
    owner, owner_id = await signup(SELLER)
    store = await verified_stores.add(owner_id)
    old_handle = store.current_handle
    # The same account renamed: new handle, same_account link, name history.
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

    buyer, buyer_id = await signup(BUYER)
    await age(session, buyer_id)
    claim_id = await file(api, buyer, {"type": "profile", "value": store.url})
    await approve(session, claim_id)
    assert (await reply(api, owner, claim_id, "response")).status_code == 201

    body = await store_lookup(api, "https://www.instagram.com/new_name_tn/")
    facts = body["store"]
    assert facts["owner_verified"] is True and facts["verified_since"] is not None
    assert facts["current_handle"] == "new_name_tn"
    assert facts["previous_handles"] == [old_handle] and facts["name_changes"] == 1
    assert facts["first_seen"] is not None
    assert (facts["reviewed_claims"], facts["answered"], facts["settled"]) == (1, 1, 0)
    assert body["claims_by_buyers"]["reviewed_total"] == 1
    assert body["photos"]["examples"] == []

    # A store merely linked to the same owner never inherits the badge.
    other, _ = await identity.add("profile", "https://www.instagram.com/owner_other_shop/")
    phone = await identity.find("phone", SELLER)
    await identity.add_edge(phone.id, other.id, "owner_linked")
    await session.commit()
    body = await store_lookup(api, "https://www.instagram.com/owner_other_shop/")
    assert body["store"]["owner_verified"] is False


async def test_carriers_list_is_public(api):
    r = await api.get("/api/v1/lookup/carriers")
    assert r.status_code == 200, r.text
    carriers = r.json()
    assert "intigo" in [c["code"] for c in carriers]
    first = carriers[0]
    assert set(first) == {"code", "name", "website", "claims", "stats"}
    assert first["claims"]["tier"] == "no_reports"
    assert first["stats"]["enough_data"] is False
