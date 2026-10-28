import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.demo.bench import BENCH_CONVERSATIONS, BENCH_PRODUCTS, BENCH_USERS
from app.demo.drawn_gaps import DRAWN_CONVERSATIONS, DRAWN_POSTS
from app.demo.market import DEMO_PRODUCTS, DEMO_SHARES, DEMO_TALK, SAFA_INSTAGRAM
from app.demo.personas import PERSONAS
from app.demo.seed import (
    BESTDEALS,
    BESTDEALS_OLD,
    CHIC,
    COMMUNITIES,
    DEMO_POSTS,
    ELECTRO,
    MODE,
    MONTRES,
    MORE_DISPUTES,
    Seeder,
)
from app.models.claims import Claim
from app.models.commerce import TrustCard
from app.models.credibility import TrustScore
from app.models.images import Notification
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.ai.watcher import detect_vote_rings
from app.services.store_setup import StoreSetupService
from app.storage import create_s3_client
from tests.signup_flow import DEMO_MODERATOR, DEMO_MODERATOR2

EXTRA_MODERATOR = "extra.mod@exemple.tn"


async def test_demo_world_matches_the_script(api, signup, session, redis, test_bucket, tmp_path):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_emails=[EXTRA_MODERATOR])
    await session.commit()
    await _accounts_come_from_personas(session, seeder)
    await _store_lookups(api)
    await _directory_holds_both_kinds(api)
    await _buyer_report_two_independent_stores(api, signup)
    await _identity_graph_and_carrier(api, signup)
    await _queues_card_and_links(api, signup, session, seeder)
    await _notifications_and_scores(session)
    await _community_feed(api, seeder)
    await _community_threads(api, seeder)
    await _community_store_posts(api, seeder)
    await _community_moderation_and_members(api, signup, session, seeder)
    staff, _ = await signup(EXTRA_MODERATOR)
    await _fast_track_waits_for_final_review(api, staff, seeder)
    await _ai_models_learned(api, staff)
    await _watcher_only_planned_alert(api, staff, session, seeder)
    await _store_setup_states(session, seeder)
    await _public_disputes_in_each_state(api, seeder)
    await _live_claim_goes_public(api, signup, session, redis, seeder, test_bucket, tmp_path)
    await _market_world(api, signup, session, seeder)
    await _market_orders(api, signup, session, seeder)
    await _conversations(api, signup, session, seeder)
    await _store_page(api, signup, session, seeder)
    await _profiles(api, signup, session, seeder)
    await _account_settings(api, signup, seeder)
    await _notification_choices_and_addresses(api, signup, seeder)
    await _saved_alerts(api, signup, session, seeder)
    await _store_settings(api, signup, session, seeder)
    await _account_data(api, signup, seeder)
    await _store_board(api, signup, seeder)
    await _store_today(api, signup, session, seeder)
    await _store_analysis(api, signup, seeder)
    await _store_market(api, signup, session, seeder)
    await _category_bench(api, signup, session, seeder)
    await _reviews_as_drawn(api, staff, seeder)
    await _drawn_gaps(api, signup, session, seeder)
    await _proof_locker(api, signup)
    await _finished_orders_agree(api, signup, session)


async def _store(api, url: str) -> dict:
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def _accounts_come_from_personas(session, seeded):
    with_account = [p for p in PERSONAS if p.role]
    assert await session.scalar(select(func.count(User.id))) == (
        len(with_account) + 1 + BENCH_USERS
    )
    moderators = await session.scalar(
        select(func.count(User.id)).where(User.role_code == "moderator")
    )
    assert moderators == sum(p.role == "moderator" for p in PERSONAS) + 1
    assert seeded.cheat
    assert seeded.mismatches == []


async def _store_lookups(api):
    best = await _store(api, BESTDEALS)
    assert best["claims_by_buyers"]["tier"] == "corroborated"
    assert best["photos"]["also_on_other_stores"] == 4
    assert (await _store(api, BESTDEALS_OLD))["claims_by_buyers"]["tier"] == "corroborated"

    chic = await _store(api, CHIC)
    assert chic["claims_by_buyers"]["tier"] == "resolved"
    assert chic["photos"]["originals_registered"] == 6
    assert chic["commerce"]["orders_delivered_confirmed"] == 5
    assert chic["commerce"]["ratings"]["count"] == 6

    assert (await _store(api, MODE))["claims_by_buyers"]["tier"] == "disputed"


async def _buyer_report_two_independent_stores(api, signup):
    chic_owner, _ = await signup("98 100 200")
    r = await api.post("/api/v1/lookup/phone", json={"phone": "29 510 107"}, headers=chic_owner)
    assert r.status_code == 200, r.text
    report = r.json()["buyer_report"]
    assert report["total"] == 2
    assert report["distinct_stores"] == 2
    assert report["tier"] == "multiple_reports"

    buyer, _ = await signup("22 510 101")
    r = await api.post("/api/v1/lookup/phone", json={"phone": "53 700 301"}, headers=buyer)
    assert r.status_code == 200, r.text
    assert r.json()["delivery_agent_report"] is None


async def _identity_graph_and_carrier(api, signup):
    buyer, _ = await signup("26 510 105")
    r = await api.post("/api/v1/lookup/phone", json={"phone": "52 610 202"}, headers=buyer)
    assert r.json()["claims_by_buyers"]["tier"] == "corroborated"

    r = await api.post("/api/v1/lookup/carrier", json={"carrier": "colisexpress"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["claims_as_delivery"]["reviewed_total"] == 2
    assert body["claims_as_delivery"]["tier"] == "single_report"
    stats = body["delivery_stats"]
    assert stats["enough_data"] is True and stats["orders"] >= 5, stats
    assert stats["delivered_rate"] is not None and stats["avg_days_to_deliver"], stats


async def _queues_card_and_links(api, signup, session, seeded):
    moderator, _ = await signup(DEMO_MODERATOR)
    r = await api.get("/api/v1/moderation/claims", headers=moderator)
    assert r.status_code == 200, r.text
    waiting = r.json()
    assert sum(bool(c["label_words_found"]) for c in waiting) == 1
    newer = {d.title for d in MORE_DISPUTES} | {"Colis bloqué 6 jours au dépôt de Sfax"}
    titles = [c["claim"]["title"] for c in waiting]
    assert len([t for t in titles if t not in newer]) == 2, titles
    for stage in ("evidence_requested", "disputed"):
        r = await api.get(f"/api/v1/moderation/claims?stage={stage}", headers=moderator)
        assert r.status_code == 200 and len(r.json()) == 1, (stage, r.text)

    moderator2, _ = await signup(DEMO_MODERATOR2)
    r = await api.get("/api/v1/moderation/appeals", headers=moderator2)
    assert r.status_code == 200, r.text
    assert len(r.json()) == 1

    slug = await session.scalar(select(TrustCard.slug))
    check = f"/api/v1/public/cards/{slug}/check"
    assert (await api.post(check, json={"value": "50 610 201"})).json()["match"] is False
    assert (await api.post(check, json={"value": "98 100 200"})).json()["match"] is False
    assert (await api.post(check, json={"value": "98 100 300"})).json()["match"] is True

    linked = seeded.refused_claims[0]
    agent = await session.scalar(select(Claim).where(Claim.related_claim_id == linked.id))
    assert agent is not None and agent.direction == "to_delivery"

    receipt = next(v for k, v in seeded.cheat if k.startswith("Step 7: buyer's receipt"))
    chic_owner, _ = await signup("98 100 200")
    r = await api.get(f"/api/v1/evidence/{receipt}/view", headers=chic_owner)
    assert r.status_code == 200, r.text
    assert str(receipt) in r.json()["url"] and "redacted/" not in r.json()["url"]
    other_buyer, _ = await signup("27 510 106")
    r = await api.get(f"/api/v1/evidence/{receipt}/view", headers=other_buyer)
    assert r.status_code == 404


async def _notifications_and_scores(session):
    photo_alerts = await session.scalar(
        select(func.count(Notification.id)).where(Notification.kind == "photo_used_elsewhere")
    )
    assert photo_alerts >= 1
    sides = set(await session.scalars(select(TrustScore.side).distinct()))
    assert {"seller", "buyer", "delivery"} <= sides


async def _feed(api, tab: str, headers=None) -> list[dict]:
    r = await api.get(f"/api/v1/feed?tab={tab}&limit=50", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def _community_feed(api, seeded):
    r = await api.get("/api/v1/communities")
    assert r.status_code == 200, r.text
    communities = r.json()
    assert {c["slug"] for c in communities} == {slug for slug, *_ in COMMUNITIES}
    assert {c["slug"]: c["name"] for c in communities} == {
        "ask-before-you-buy": "Avant d'acheter",
        "delivery": "Livraison",
        "fashion": "Mode",
        "beauty": "Beauté",
        "electronics": "Électronique",
        "tiktok-shops": "Boutiques TikTok",
    }
    assert all(c["icon"] and c["description"] and c["member_count"] > 0 for c in communities)
    posts = len(DEMO_POSTS) + len(DEMO_SHARES) + DRAWN_POSTS
    assert sum(c["post_count"] for c in communities) == posts

    latest, hot = await _feed(api, "latest"), await _feed(api, "hot")
    top = await _feed(api, "top")
    ids = [p["id"] for p in latest]
    assert len(ids) == posts and sorted(ids) == sorted(p["id"] for p in hot)
    created = [p["created_at"] for p in latest]
    assert created == sorted(created, reverse=True)
    newest = str(seeded.posts["ask_tayara"].id)
    assert ids[0] == newest
    assert hot[0]["id"] != newest and [p["id"] for p in hot] != ids
    assert top[0]["id"] != newest and [p["id"] for p in top] != ids
    unanswered = [p["id"] for p in await _feed(api, "unanswered")]
    assert newest in unanswered and str(seeded.posts["ask_chic"].id) not in unanswered
    assert {p["language"] for p in latest} >= {"ar", "derja", "fr"}


def _depth(items: list[dict]) -> int:
    return max((max(c["depth"], _depth(c["replies"])) for c in items), default=-1)


async def _community_threads(api, seeded):
    question = seeded.posts["ask_chic"]
    r = await api.get(f"/api/v1/posts/{question.id}")
    assert r.status_code == 200, r.text
    post = r.json()
    accepted = str(seeded.talks["chic_answer"].id)
    assert post["has_accepted_answer"] and post["accepted_comment_id"] == accepted
    assert post["counts"]["upvotes"] >= 5 and post["counts"]["comments"] >= 5
    assert any(m["handle"] == "chic.store.demo" and m["verified"] for m in post["mentions"])
    r = await api.get(f"/api/v1/posts/{question.id}/comments")
    tree = r.json()["items"]
    assert tree[0]["id"] == accepted and tree[0]["is_accepted"]
    assert tree[0]["counts"]["helpful"] == 4
    reply = tree[0]["replies"][0]
    assert reply["author"]["kind"] == "store"

    r = await api.get(f"/api/v1/posts/{seeded.posts['fashion_sizes'].id}/comments")
    assert _depth(r.json()["items"]) == 3
    r = await api.get(f"/api/v1/posts/{seeded.posts['delivery_cod'].id}/comments")
    assert _depth(r.json()["items"]) == 2


async def _community_store_posts(api, seeded):
    r = await api.get(f"/api/v1/posts/{seeded.posts['chic_bag'].id}")
    chic = r.json()
    assert chic["kind"] == "store_post" and chic["author"]["kind"] == "store"
    assert chic["author"]["store"]["handle"] == "chic.store.demo"
    assert chic["author"]["store"]["verified"] is True
    assert Decimal(str(chic["price"])) == Decimal("89")
    assert chic["media"][0]["url"] and chic["media"][0]["thumb_url"]
    assert chic["media"][0]["facts"] is None

    r = await api.get(f"/api/v1/posts/{seeded.posts['promo_nike'].id}")
    promo = r.json()
    assert promo["author"]["store"]["handle"] == "promo.nabeul.demo"
    assert promo["author"]["store"]["verified"] is True
    assert Decimal(str(promo["price"])) == Decimal("23")
    assert promo["title"].startswith("Jupe plissée")
    fact = promo["media"][0]["facts"]["registered_original_of"]
    assert fact["handle"] == "chic.store.demo" and fact["platform"] == "instagram"


async def _community_moderation_and_members(api, signup, session, seeded):
    moderator, _ = await signup(DEMO_MODERATOR)
    r = await api.get("/api/v1/moderation/content", headers=moderator)
    assert r.status_code == 200, r.text
    items = {i["target_id"]: i for i in r.json()["items"]}
    flagged = items[str(seeded.posts["promo_nike"].id)]
    assert flagged["ai_flagged"] and flagged["report_count"] == 0
    reported = items[str(seeded.talks["spam"].id)]
    assert reported["target_type"] == "comment" and reported["report_count"] == 1
    assert reported["status"] == "visible"

    for kind in ("community.reply", "community.comment", "community.answer_accepted"):
        n = await session.scalar(
            select(func.count(Notification.id)).where(Notification.kind == kind)
        )
        assert n >= 1, kind
    ines = seeded.users["buyer_ines"]
    accepted = await session.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == ines.id, Notification.kind == "community.answer_accepted"
        )
    )
    assert accepted == 1

    amira, _ = await signup("22 510 101")
    r = await api.get("/api/v1/me/saved", headers=amira)
    assert r.status_code == 200, r.text
    assert len(r.json()["items"]) == 2
    following = await _feed(api, "following", headers=amira)
    assert any(p["author"]["kind"] == "store" for p in following)
    r = await api.get(f"/api/v1/stores/{seeded.stores['chic'].id}/page", headers=amira)
    assert r.status_code == 200, r.text

    assert await detect_vote_rings(session, datetime.now(UTC)) == []


async def _fast_track_waits_for_final_review(api, moderator, seeded):
    claim = seeded.fast_tracked
    assert claim.fast_tracked_at is not None and claim.reviewed_by is None
    assert claim.status == "awaiting_response" and claim.visibility == "public"
    assert claim.ai_checks["decision"] == "fast_tracked"
    assert claim.ai_checks["route"]["engine"] == "rules"
    checks = {c["code"]: c["passed"] for c in claim.ai_checks["checks"]}
    for code in (
        "target_in_evidence",
        "required_evidence",
        "evidence_not_reused",
        "reporter_in_good_standing",
        "facts_only_wording",
    ):
        assert checks[code] is True, (code, claim.ai_checks)

    facts = (await _store(api, MONTRES))["claims_by_buyers"]
    assert facts["tier"] == "under_final_review"
    assert facts["under_final_review"] == 1 and facts["reviewed_total"] == 0

    r = await api.get("/api/v1/moderation/claims?stage=final_review", headers=moderator)
    assert r.status_code == 200, r.text
    states = {q["claim"]["id"]: q["claim"]["public_state"] for q in r.json()}
    planned = {
        str(claim.id): "final_review",
        str(seeded.unverified.id): "unverified",
        str(seeded.chic_unverified.id): "unverified",
    }
    assert {k: states.get(k) for k in planned} == planned
    newer = {k: v for k, v in states.items() if k not in planned}
    assert set(newer.values()) <= {"unverified", "final_review"}, newer
    assert len(newer) >= sum(not d.verify for d in MORE_DISPUTES), newer
    r = await api.get(f"/api/v1/moderation/claims/{claim.id}", headers=moderator)
    assert r.json()["suggested_target_confirmed"] is True


async def _ai_models_learned(api, moderator):
    r = await api.get("/api/v1/ai/admin/models/claim_type/versions", headers=moderator)
    assert r.status_code == 200, r.text
    versions = sorted(r.json(), key=lambda v: v["version"])
    assert [v["version"] for v in versions] == [1, 2]
    assert sum(v["active"] for v in versions) == 1
    assert versions[0]["metrics"]["samples_real"] == 0
    assert versions[1]["metrics"]["samples_real"] > 0
    assert versions[0]["trained_at"] < versions[1]["trained_at"]
    r = await api.get("/api/v1/ai/admin/models/claim_type/examples", headers=moderator)
    assert r.status_code == 200, r.text
    assert len(r.json()["items"]) >= 5
    for name in ("accusation", "help_intent"):
        r = await api.get(f"/api/v1/ai/admin/models/{name}/versions", headers=moderator)
        assert len(r.json()) == 1, (name, r.text)


async def _watcher_only_planned_alert(api, moderator, session, seeded):
    r = await api.get("/api/v1/ai/admin/watcher", headers=moderator)
    assert r.status_code == 200, r.text
    alerts = r.json()["items"]
    assert [a["kind"] for a in alerts] == ["claim_spike"], alerts
    assert alerts[0]["subject_id"] == str(seeded.electro.target_cluster_id)
    assert alerts[0]["detail"]["claims_24h"] == 3
    handle = ELECTRO.rstrip("/").rsplit("/", 1)[-1]
    assert handle in (alerts[0]["detail"]["target"] or ""), alerts[0]["detail"]
    times = set(await session.scalars(select(Claim.created_at)))
    assert len(times) == await session.scalar(select(func.count(Claim.id)))
    r = await api.post("/api/v1/ai/admin/watcher/run", headers=moderator)
    assert r.status_code == 200, r.text
    assert r.json()["raised"] == 0 and r.json()["findings"] == 1
    r = await api.get("/api/v1/ai/admin/watcher", headers=moderator)
    assert [a["id"] for a in r.json()["items"]] == [alerts[0]["id"]]


async def _store_setup_states(session, seeded):
    svc = StoreSetupService(session, get_crypto(), "https://trustlink.test")

    async def view(key: str):
        return await svc.view(seeded.users[key])

    atelier = await view("atelier_owner")
    assert atelier.kind == "page" and atelier.verification.state == "pending"
    assert atelier.verification.code and len(atelier.locked_actions) > 0
    assert (await view("newshop_owner")).verification.state == "review"
    jasmin = await view("jasmin_owner")
    assert jasmin.verification.state == "verified" and jasmin.opened_at is None
    assert [s.done for s in jasmin.steps] == [True, True, False, False]
    for key in ("chic_owner", "mode_owner", "promo_owner"):
        store = await view(key)
        assert store.status == "open" and store.opened_at is not None, key
        assert all(s.done for s in store.steps), key


async def _public_disputes_in_each_state(api, seeded):
    items, cursor = [], None
    while True:
        params = {"limit": 50, **({"cursor": cursor} if cursor else {})}
        r = await api.get("/api/v1/public/disputes", params=params)
        assert r.status_code == 200, r.text
        items += r.json()["items"]
        if not (cursor := r.json()["next_cursor"]):
            break
    by_case = {d["case_number"]: d for d in items}
    assert {d["public_state"] for d in items} == {"unverified", "final_review", "verified"}
    assert {d["respondent"]["kind"] for d in items} == {"store", "company"}
    assert all(d["claimant"]["kind"] in ("buyer", "store") for d in items)
    unverified = by_case[seeded.unverified.case_number]
    assert unverified["public_state"] == "unverified"
    assert unverified["respondent"]["name"] == "Promo Nabeul"
    assert by_case[seeded.fast_tracked.case_number]["public_state"] == "final_review"
    for claim in (seeded.c1, seeded.c4, seeded.c5, seeded.unpaid):
        assert by_case[claim.case_number]["public_state"] == "verified"
    assert all(c.case_number is None for c in seeded.refused_claims)
    thread = (await api.get(f"/api/v1/public/disputes/{seeded.c5.case_number}")).json()
    assert thread["status"] == "resolved_by_agreement" and thread["claimant"]["kind"] == "buyer"
    masked = [f for f in thread["files"] if f["status"] == "masked"]
    assert len(masked) == len(thread["files"]) == 4
    r = await api.get(masked[-1]["url"])
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    thread = (await api.get(f"/api/v1/public/disputes/{seeded.unverified.case_number}")).json()
    assert {f["status"] for f in thread["files"]} == {"awaiting_masking"}
    mode = (await api.get(f"/api/v1/public/disputes/{seeded.c4.case_number}")).json()
    assert {m["kind"] for m in mode["story"]["masks"]} == {"name", "phone"}
    assert "Karim" not in mode["story"]["text"] and "700 301" not in mode["story"]["text"]
    answer = next(e for e in mode["entries"] if e["side"] == "respondent")
    assert [m["kind"] for m in answer["text"]["masks"]] == ["address"]
    assert "Habib Thameur" not in answer["text"]["text"]
    masked = [d for d in items if d["story"]["masks"]]
    assert len(masked) >= 2, [d["case_number"] for d in items]
    days = {d["activity_at"][:10] for d in items}
    assert len(days) >= 5, days
    now = datetime.now(UTC)
    for d in items:
        filed, published = (datetime.fromisoformat(d[k]) for k in ("filed_at", "published_at"))
        assert filed <= published <= now, d["case_number"]
        if d["public_state"] != "verified":
            assert published - filed <= timedelta(minutes=5), d["case_number"]
        if d["outcome"]:
            settled = datetime.fromisoformat(d["outcome"]["at"])
            assert filed < settled <= now - timedelta(hours=1), d["case_number"]
    chic = (await api.get(f"/api/v1/public/disputes/{seeded.c5.case_number}")).json()
    assert chic["status"] == "resolved_by_agreement" and chic["answered"] is True
    company = await api.get("/api/v1/public/companies/colisexpress/disputes")
    assert [d["claimant"]["kind"] for d in company.json()["items"]] == ["store", "store"]


async def _live_claim_goes_public(api, signup, session, redis, seeded, bucket, folder):
    from app.core.rate_limit import counter_key
    from app.demo.live_claim import AMOUNT, STORE_URL, TYPE_CODE
    from app.demo.personas import PHONES
    from app.services.ai import fasttrack
    from app.services.evidence_processing import process_evidence
    from app.services.identity.normalize import normalize_phone
    from tests.db.test_claims import upload

    kit = await seeded.live_claim_kit(folder)
    assert kit.persona is not None and (folder / ".gitignore").read_text().strip().endswith("*")
    assert sorted(p.name for p in folder.glob("*.jpg")) == sorted(f.name for f in kit.files)
    line = dict(seeded.cheat)["Step 23: a live claim that goes public at once"]
    assert STORE_URL in line and f"{AMOUNT} DT" in line and kit.persona in line
    headers, _ = await signup(PHONES[kit.persona])
    tag = get_crypto().hmac("phone", normalize_phone(PHONES[kit.persona])).hex()[:32]
    for key, window in ((f"otp:phone:{tag}", 600), (f"otp:phone-day:{tag}", 86_400)):
        await redis.delete(counter_key(key, window))
    ids = []
    for f in kit.files:
        r = await upload(api, headers, f.kind, data=(folder / f.name).read_bytes())
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    s3 = create_s3_client()
    for ev_id in ids:
        assert await process_evidence(session, s3, bucket, uuid.UUID(ev_id)) == "done"
    await session.commit()
    r = await api.post(
        "/api/v1/claims",
        json={
            "title": "Coffret bijoux payé par D17, rien reçu",
            "type": TYPE_CODE,
            "target": {"type": "profile", "value": STORE_URL},
            "incident_date": kit.ordered_on.isoformat(),
            "amount": f"{AMOUNT}.000",
            "text": "Khallast 64 DT 3al D17 9bal el envoi kif ma tlabou. 3addew 6 ayyem w ma "
            "jani chay, w ma3adech yjawbouni 3al messages.",
            "evidence_ids": ids,
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    claim_id = uuid.UUID(r.json()["id"])
    outcome = await fasttrack.analyze_claim(session, claim_id, get_crypto(), wait=False)
    await session.commit()
    claim = await session.get(Claim, claim_id, populate_existing=True)
    checks = {c["code"]: c["passed"] for c in claim.ai_checks["checks"]}
    assert outcome == "published_unverified", (outcome, checks, claim.ai_confidence)
    for required in (
        "target_in_evidence",
        "required_evidence",
        "evidence_not_reused",
        "reporter_in_good_standing",
        "facts_only_wording",
    ):
        assert checks[required] is True, (required, checks)
    r = await api.get(f"/api/v1/public/disputes/{claim.case_number}")
    assert r.status_code == 200 and r.json()["public_state"] == "unverified"


async def _market_world(api, signup, session, seeded):
    from app.models.catalogue import Product

    r = await api.get("/api/v1/market/products", params={"limit": 60})
    assert r.status_code == 200, r.text
    cards = {c["name"]: c for c in r.json()["items"]}
    from app.demo.store_market import CLOSE_PRODUCTS

    waiting = [p for p in DEMO_PRODUCTS if p.status != "published"]
    online = len(DEMO_PRODUCTS) - len(waiting) + len(CLOSE_PRODUCTS) + BENCH_PRODUCTS
    assert len(cards) == online and r.json()["next_cursor"] is None
    assert 14 <= len(DEMO_PRODUCTS) <= 20
    assert not {p.name for p in waiting} & set(cards)
    in_review = await session.scalar(
        select(Product).where(Product.name == waiting[0].name, Product.status == "review")
    )
    assert in_review is not None
    assert (await api.get(f"/api/v1/market/products/{in_review.id}")).status_code == 404

    robe = cards["Robe lin beige, coupe droite"]
    assert robe["store"]["name"] == "Chic Store" and robe["store"]["tier"] == "resolved"
    assert robe["price_drop"]["from"] == "99.000" and robe["price_drop"]["to"] == "89.000"
    assert {c["code"] for c in robe["colours"]} == {"beige", "camel"}
    assert {s["code"]: s["in_stock"] for s in robe["sizes"]} == {
        "s": True,
        "m": True,
        "l": True,
        "xl": False,
    }
    assert cards["Panier en osier, petit modèle"]["sold_out"] is True
    assert cards["Sac cuir camel, anses réglables"]["promo_price"] == "95.000"
    chic_terms = {n: c["terms"] for n, c in cards.items() if c["store"]["name"] == "Chic Store"}
    assert len(chic_terms) >= 5 and all(
        t["exchange"] and t["exchange_days"] == 7 for t in chic_terms.values()
    )
    assert {t["preparation"]["code"] for t in chic_terms.values()} == {
        "h24",
        "h48",
        "made_to_order",
    }
    assert [n for n, t in chic_terms.items() if t["free_delivery"]] == [
        "Sac cuir camel, anses réglables"
    ]
    assert chic_terms["Jupe plissée noire"]["preparation"]["hours"] is None
    assert robe["terms"]["preparation"]["code"] == "h24" and robe["excerpt"].startswith(
        "Robe droite"
    )
    assert len(robe["excerpt"]) <= 120
    phone = cards["Samsung Galaxy A54, 128 Go"]
    assert phone["condition_code"] == "refurbished" and phone["store"]["name"] == "Tech Monastir"
    page = (await api.get(f"/api/v1/market/products/{phone['id']}")).json()
    assert page["warranty_months"] == 12 and page["warranty_by"] == "store"
    assert [f["label"] for f in page["facts"]][:2] == ["Marque", "Modèle"]
    table = cards["Table basse en hêtre, plateau rond"]
    r = await api.get("/api/v1/market/products", params={"governorate": "tozeur"})
    assert {c["name"]: c["delivery"]["delivered"] for c in r.json()["items"]}[
        table["name"]
    ] is False
    thread = (await api.get(f"/api/v1/market/products/{robe['id']}/comments")).json()
    assert thread["counts"]["all"] == 4 and thread["counts"]["questions"] == 2
    answered = next(c for c in thread["items"] if c["replies"])
    assert answered["replies"][0]["author"]["kind"] == "store"
    assert answered["replies"][0]["author"]["display_name"] == "Chic Store"
    veste = cards["Veste en jean, coupe large"]
    thread = (await api.get(f"/api/v1/market/products/{veste['id']}/comments")).json()
    reply = thread["items"][0]["replies"][0]
    assert reply["author"]["display_name"] == "Mode Sfax" and reply["warning"] == "pay_first"
    promo, _ = await signup("94 800 900")
    r = await api.get(
        f"/api/v1/me/store/products/{cards['Panier en osier, petit modèle']['id']}/alerts",
        headers=promo,
    )
    assert r.status_code == 200 and r.json()["total"] == 1
    r = await api.get("/api/v1/communities/fashion")
    assert r.json()["product_category_code"] == "fashion"
    feed = (await api.get("/api/v1/feed", params={"community": "fashion", "tab": "latest"})).json()
    shared = [p for p in feed["items"] if p["kind"] == "shared_product"]
    assert sorted(p["shared_product"]["shape"] for p in shared) == ["big", "big", "mini"]
    assert {p["author"]["kind"] for p in shared} == {"user", "store"}
    assert all(p["shared_product"]["card"] for p in shared)
    assert len(DEMO_TALK) >= 5 and len(DEMO_SHARES) == 3


async def _market_orders(api, signup, session, seeder):
    from app.demo.market_orders import DEMO_ORDERS
    from app.demo.store_today import TODAY_ORDERS
    from app.models.catalogue import Product, ProductVariant
    from app.models.commerce import BasketLine, Order, OrderContactView, OrderEvent
    from app.models.system import Setting

    session.add(Setting(key="otp_per_phone_10min", value=100))
    session.add(Setting(key="otp_per_ip_hour", value=1000))
    await session.commit()
    orders = {
        o.confirm_token.removeprefix("demo-"): o
        for o in await session.scalars(
            select(Order).where(
                Order.source == "market",
                ~Order.confirm_token.like("demo-bench-%"),
            )
        )
    }
    specs = [*DEMO_ORDERS, *TODAY_ORDERS]
    assert set(orders) == {spec.key for spec in specs}
    expected = {s.key: (s.steps[-1][0] if s.steps else "pending_confirmation") for s in specs}
    assert {k: o.status for k, o in orders.items()} == expected
    assert {"delivered", "pending_confirmation", "declined", "not_picked_up"} <= set(
        expected.values()
    )
    assert any(label.startswith("Step 21") for label, _ in seeder.cheat)

    events = list(
        await session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == orders["amira_received"].id)
            .order_by(OrderEvent.created_at)
        )
    )
    assert [e.status for e in events] == [
        "pending_confirmation",
        "confirmed",
        "shipped",
        "delivered",
        "delivered",
    ]
    assert datetime.now(UTC) - events[0].created_at > timedelta(days=8)
    assert events[3].created_at - events[2].created_at > timedelta(days=1)
    received = orders["amira_received"]
    assert received.buyer_received_at and received.outcome_shown_at
    assert received.as_pictured is True and received.store_went_well is True
    assert received.access_until and received.tracking_number == "AR72031"

    stock = {}
    for variant, product in await session.execute(
        select(ProductVariant, Product).join(Product, Product.id == ProductVariant.product_id)
    ):
        stock[(product.name, tuple(sorted((variant.options or {}).items())))] = variant.stock
    assert stock[("Eau de parfum Jasmin", (("free", "50 ml"),))] == 7
    assert stock[("Crème visage à la figue de barbarie", ())] == 14 - 2
    assert stock[("Table basse en hêtre, plateau rond", (("finish", "natural"),))] == 2
    assert stock[("Étagère murale en chêne", (("format", "standard"),))] == 2
    assert stock[("Samsung Galaxy A54, 128 Go", (("colour", "black"), ("storage", "128")))] == 3
    assert stock[("Jupe plissée noire", (("size_clothes", "m"),))] == 5

    lines = list(
        await session.scalars(
            select(BasketLine).where(
                BasketLine.user_id == seeder.who("amira").id, BasketLine.removed_at.is_(None)
            )
        )
    )
    shops = set(
        await session.scalars(
            select(Product.profile_id).where(Product.id.in_([line.product_id for line in lines]))
        )
    )
    assert len(lines) == 2 and len(shops) == 2

    def by_id(page):
        return {i["id"]: i for i in page["items"]}

    async def tab(headers, name):
        r = await api.get("/api/v1/me/store/orders", params={"tab": name}, headers=headers)
        assert r.status_code == 200, r.text
        return r.json()

    chic, _ = await signup("98 100 200")
    todo = by_id(await tab(chic, "to_do"))
    assert todo[str(orders["amira_confirmed"].id)]["next_action"] == "ship"
    assert str(orders["salma_cancelled"].id) in by_id(await tab(chic, "done"))
    assert str(orders["amira_received"].id) not in todo
    rayhana, _ = await signup("99 610 110")
    page = await tab(rayhana, "to_do")
    assert {i["id"]: i["next_action"] for i in page["items"]} == {
        str(orders["amira_placed"].id): "confirm",
        str(orders["amira_pickup"].id): "hand_over",
    }
    assert page["counts"] == {"all": 3, "to_do": 2, "on_the_way": 0, "done": 1}
    tech, _ = await signup("55 630 130")
    page = await tab(tech, "on_the_way")
    assert set(by_id(page)) == {str(orders["youssef_delivered"].id)}
    assert Decimal(page["to_collect"]) > 0
    promo, _ = await signup("94 800 900")
    page = await tab(promo, "to_do")
    assert [i["next_action"] for i in page["items"]] == ["answer_how_it_went"]

    base = "/api/v1/me/store/orders"
    r = await api.post(
        f"{base}/{orders['amira_placed'].id}/contact", json={"field": "phone"}, headers=rayhana
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "contact_closed"
    pickup = orders["amira_pickup"]
    r = await api.post(f"{base}/{pickup.id}/contact", json={"field": "phone"}, headers=rayhana)
    assert r.status_code == 200 and r.json()["value"] == "+21622510101"
    views = list(
        await session.scalars(
            select(OrderContactView).where(OrderContactView.order_id == pickup.id)
        )
    )
    assert [v.field for v in views] == ["phone"]
    amira, _ = await signup("22 510 101")
    seen = await api.get(f"/api/v1/me/orders/{pickup.id}", headers=amira)
    assert seen.status_code == 200, seen.text
    assert [v["field"] for v in seen.json()["contact_views"]] == ["phone"]

    detail = (await api.get(f"{base}/{orders['youssef_not_picked_up'].id}", headers=rayhana)).json()
    assert detail["contact_open"] is True
    assert detail["buyer_record"] == {
        "orders_received": 1,
        "orders_returned": 1,
        "not_picked_up": 0,
        "went_well": 0,
        "contested": 1,
    }
    bois, _ = await signup("92 620 120")
    returned = (await api.get(f"{base}/{orders['youssef_returned'].id}", headers=bois)).json()
    assert any(
        s["note"] and s["note"].startswith("contested by the buyer") for s in returned["steps"]
    )
    unread = await session.scalar(
        select(func.count(Notification.id)).where(
            Notification.kind == "order.placed", Notification.read_at.is_(None)
        )
    )
    assert unread == 4


async def _conversations(api, signup, session, seeder):
    from app.demo.conversations import TALKS
    from app.models.messaging import Conversation

    assert any(label.startswith("Step 22") for label, _ in seeder.cheat)
    assert (
        await session.scalar(select(func.count()).select_from(Conversation))
        == len(TALKS) + BENCH_CONVERSATIONS + DRAWN_CONVERSATIONS
    )
    base = "/api/v1/me/conversations"

    async def listing(headers, **params):
        r = await api.get(base, params=params, headers=headers)
        assert r.status_code == 200, r.text
        return r.json()

    amira, _ = await signup("22 510 101")
    page = await listing(amira)
    assert page["counts"] == {"all": 4, "orders": 2, "questions": 2, "unread": 1, "todo": 0}
    [order_row] = [
        r
        for r in (await listing(amira, filter="orders"))["items"]
        if r["other"]["name"] == "Chic Store"
    ]
    assert order_row["other"]["name"] == "Chic Store" and order_row["unread"] == 1
    assert order_row["about"]["order"]["status"] == "confirmed"
    stream = (await api.get(f"{base}/{order_row['id']}", headers=amira)).json()
    shape = [i["body"][:20] if i["type"] == "message" else i["status"] for i in stream["items"]]
    assert shape == [
        "pending_confirmation",
        "Bonjour, vous pouvez",
        "confirmed",
        "Bonjour Amira, c'est",
        "Votre sac part demai",
    ]
    first, last = stream["items"][1], stream["items"][4]
    assert first["masked"] is True and "22 510 101" not in first["body"]
    assert last["photo"]["url"].startswith("http") and last["mine"] is False
    head = stream["conversation"]
    assert head["order"]["lines"][0]["name"].startswith("Sac cuir") and head["can_write"] is True
    assert head["store_facts"]["reply_hours"] == 1.85
    derja = [r for r in page["items"] if "Dar Rayhana" in (r["other"]["name"] or "")]
    assert "nab3thouh" in derja[0]["last"]["text"]
    assert (await api.get("/api/v1/me/counters", headers=amira)).json()["messages_unread"] == 1

    chic, _ = await signup("98 100 200")
    page = await listing(chic)
    assert page["counts"] == {"all": 5, "orders": 1, "questions": 4, "unread": 1, "todo": 1}
    [todo] = (await listing(chic, filter="todo"))["items"]
    assert todo["to_answer"] is True and todo["other"]["name"] is None
    assert todo["about"]["product"]["name"].startswith("Robe lin")
    mine = (await listing(chic, filter="orders"))["items"][0]
    assert mine["other"]["kind"] == "buyer" and mine["other"]["name"] == "amira"
    head = (await api.get(f"{base}/{mine['id']}", headers=chic)).json()["conversation"]
    assert head["buyer_record"] is not None
    assert [r["title"] for r in head["ready_replies"]][:2] == ["Disponible", "Délai d'envoi"]
    assert "{pseudo}" in head["ready_replies"][3]["body"]

    youssef, _ = await signup("23 510 102")
    [row] = (await listing(youssef))["items"]
    flagged = (await api.get(f"{base}/{row['id']}", headers=youssef)).json()["items"]
    assert [i["pay_first"] for i in flagged] == [False, True] and row["unread"] == 1

    ines, _ = await signup("26 510 105")
    closed = [r for r in (await listing(ines))["items"] if r["closed"]]
    assert len(closed) == 1 and closed[0]["kind"] == "order" and closed[0]["unread"] == 0
    stream = (await api.get(f"{base}/{closed[0]['id']}", headers=ines)).json()
    assert stream["conversation"]["can_write"] is False and len(stream["items"]) >= 8
    r = await api.post(
        f"{base}/{closed[0]['id']}/messages", json={"body": "Encore un mot"}, headers=ines
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "conversation_closed"


async def _profiles(api, signup, session, seeder):
    r = await api.get("/api/v1/public/profiles/amira")
    assert r.status_code == 200, r.text
    amira_page = r.json()
    assert (
        amira_page["bio"].startswith("Je cherche de la déco") and amira_page["tint_code"] == "ocean"
    )
    assert amira_page["shown"]["finished_orders"] == 2
    assert amira_page["shown"]["governorate"]["code"] == "tunis"
    assert amira_page["record"] is None and amira_page["viewer"]["record_visible"] is False
    youssef = (await api.get("/api/v1/public/profiles/youssef")).json()
    assert (
        youssef["tint_code"] == "terracotta" and youssef["bio"] == "Électronique et montres. Sfax."
    )
    assert youssef["shown"] == {"finished_orders": None, "governorate": None}
    chic = (await api.get("/api/v1/public/profiles/chic.shop")).json()
    assert chic["kind"] == "store" and chic["slug"]
    assert (await api.get("/api/v1/public/profiles/nobody.at.all")).status_code == 404

    amira, _ = await signup("22 510 101")
    rec = (await api.get("/api/v1/me/record", headers=amira)).json()
    orders = rec["orders"]
    assert orders["placed"] == 7 and orders["confirmed"] == 6 and orders["in_progress"] == 3
    assert orders["finished"] == 2 == orders["received"] == amira_page["shown"]["finished_orders"]
    assert orders["returned_or_refused"] == 1 and orders["said_received_median_hours"] == 10.0
    assert rec["how_it_went"] == {"good": 1, "problem": 0}
    assert rec["reports"] == {"reviewed": 0, "stores": 0, "answered": 0}

    page = (await api.get("/api/v1/me/record/views?limit=50", headers=amira)).json()
    cutoff = datetime.now(UTC) - timedelta(hours=1)
    old = [i for i in page["items"] if datetime.fromisoformat(i["at"]) < cutoff]
    assert [(i["store"]["name"], i["what"], i["why"]) for i in old] == [
        ("Chic Store", "record", "order"),
        ("Chic Store", "address", "order"),
        ("Atelier Bois Sousse", "record", "order"),
        ("Tech Monastir", "buyer_report", "buyer_report"),
        ("Tech Monastir", "phone", "order"),
    ]
    checks = {i["store"]["name"] for i in page["items"] if i["why"] == "buyer_report"}
    assert {"Chic Store", "Mode Sfax", "Tech Monastir"} <= checks

    chic_owner, _ = await signup("98 100 200")
    order_id = next(v for k, v in seeder.cheat if k.startswith("Step 21: Amira's order Chic has"))
    r = await api.get(f"/api/v1/public/profiles/amira?order_id={order_id}", headers=chic_owner)
    body = r.json()
    assert body["viewer"]["record_visible"] is True and body["order"]["id"] == order_id
    assert body["watermark"].startswith("VU PAR CHIC STORE · ")
    assert body["record"]["orders"] == orders
    assert any(k.startswith("Step 25") for k, _ in seeder.cheat)


async def _store_page(api, signup, session, seeder):
    from app.models.ownership import OwnershipPeriod
    from app.models.stores import StoreDetails

    verified = select(OwnershipPeriod.profile_id).where(OwnershipPeriod.ended_at.is_(None))
    missing = await session.scalar(
        select(func.count())
        .select_from(StoreDetails)
        .where(StoreDetails.profile_id.in_(verified), StoreDetails.slug.is_(None))
    )
    assert missing == 0

    r = await api.get("/api/v1/public/stores/chic-store")
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["name"] == "Chic Store" and page["status"] == "open"
    assert page["verification"]["kind"] == "social" and page["layout_code"] == "vitrine"
    assert page["description"].startswith("Petite boutique") and len(page["faq"]) == 2
    show = page["showcase"]
    assert [p["name"] for p in show["pinned"]] == [
        "Sac cuir camel, anses réglables",
        "Robe lin beige, coupe droite",
        "Chemise en lin blanc",
    ]
    assert show["blocks"] == ["pinned", "latest_posts", "new", "most_ordered", "delivery", "faq"]
    assert show["new"] and show["latest_posts"]
    assert len(page["delivery"]["governorates"]) == 24
    facts = page["facts"]
    chic = await _store(api, CHIC)
    assert facts["evidence_state"] == chic["claims_by_buyers"]["tier"] == "resolved"
    assert facts["ratings"]["count"] == chic["commerce"]["ratings"]["count"] == 6
    assert facts["orders"]["finished_total"] >= 1 and facts["record_number"].startswith("TL-")
    assert "score" not in str(page).lower().replace("trust_card", "")
    assert page["has_business_phone"] is True and page["business_phone"] is None
    r = await api.post("/api/v1/public/stores/chic-store/business-phone")
    assert r.status_code == 200 and r.json() == {"phone": "+216 98 100 300"}

    amira, _ = await signup("22 510 101")
    mine = (await api.get("/api/v1/public/stores/chic-store", headers=amira)).json()["viewer"]
    assert mine["follows"] is True and mine["notify_products"] is True
    assert mine["is_owner"] is False and mine["you_and_store"]["orders"]["count"] >= 1
    chic_owner, _ = await signup("98 100 200")
    owner = (await api.get("/api/v1/public/stores/chic-store", headers=chic_owner)).json()
    assert owner["viewer"]["is_owner"] is True and owner["facts"] == facts

    listing = (await api.get("/api/v1/public/stores/chic-store/products?q=lin")).json()
    assert {"Robe lin beige, coupe droite", "Chemise en lin blanc"} <= {
        c["name"] for c in listing["items"]
    }
    reviews = (await api.get("/api/v1/public/stores/chic-store/reviews")).json()
    assert len(reviews["items"]) == 6 and all(i["verified_purchase"] for i in reviews["items"])
    r = await api.get(f"/api/v1/public/stores/by-profile/{page['profile_id']}")
    assert r.json() == {"slug": "chic-store", "name": "Chic Store", "linked": False}
    assert (await api.get("/api/v1/public/stores/mode-sfax/disputes")).status_code == 200
    assert (await api.get("/api/v1/me/store/post-targets", headers=chic_owner)).status_code == 200
    assert any(k.startswith("Step 24") for k, _ in seeder.cheat)


async def _account_settings(api, signup, seeder):
    amira, _ = await signup("22 510 101")
    s = (await api.get("/api/v1/me/settings", headers=amira)).json()
    assert s["nickname"] == "amira" and s["email_verified"] is False
    assert s["protection"] == {
        "phone": True,
        "email": False,
        "password": True,
        "alert": True,
        "score": 3,
    }
    out = (await api.get("/api/v1/me/sessions", headers=amira)).json()
    assert out["alert_new_sign_in"] is True
    here = [i for i in out["items"] if i["current"]]
    seeded = {
        (i["device"]["browser"], i["device"]["system"]): i
        for i in out["items"]
        if not i["current"] and i["device"]["browser"]
    }
    assert len(here) == 1 and set(seeded) == {("Chrome", "Android"), ("Firefox", "Windows")}
    now = datetime.now(UTC)
    phone, laptop = seeded[("Chrome", "Android")], seeded[("Firefox", "Windows")]
    assert now - datetime.fromisoformat(phone["last_used_at"]) < timedelta(days=2)
    assert now - datetime.fromisoformat(laptop["last_used_at"]) > timedelta(days=11)
    assert now - datetime.fromisoformat(laptop["first_seen"]) > timedelta(days=39)

    r = await api.delete(f"/api/v1/me/sessions/{laptop['id']}", headers=amira)
    assert r.status_code == 204
    left = (await api.get("/api/v1/me/sessions", headers=amira)).json()["items"]
    assert len(left) == len(out["items"]) - 1
    assert any(k.startswith("Step 26") for k, _ in seeder.cheat)


async def _notification_choices_and_addresses(api, signup, seeder):
    amira, _ = await signup("22 510 101")
    n = (await api.get("/api/v1/me/notification-settings", headers=amira)).json()
    assert n["audience"] == "buyer" and n["quiet_hours"] == {"start": 22, "end": 7}
    assert {c["code"]: c["available"] for c in n["channels"]} == {
        "app": True,
        "whatsapp": True,
        "email": False,
        "push": False,
    }
    by = {g["code"]: g for g in n["groups"]}
    follow = by["follow"]
    assert (follow["app"], follow["whatsapp"], follow["email"], follow["push"]) == (False,) * 4
    assert by["disputes"]["app"] is True and by["disputes"]["locked"] == ["app"]
    assert by["orders"]["whatsapp"] is True

    a = (await api.get("/api/v1/me/addresses", headers=amira)).json()
    assert [(i["label"], i["governorate"]["code"], i["is_default"]) for i in a["items"]] == [
        ("Maison", "sfax", True),
        ("Travail", "tunis", False),
    ]
    home = a["items"][0]
    assert home["phone2"] == "+21650555010" and home["recipient"] == "Amira B."
    assert a["default_note"] == "Appelez-moi avant de passer, s'il vous plaît."
    assert all(not i["address"].endswith(i["city"]) for i in a["items"] if i["city"])

    chic_owner, _ = await signup("98 100 200")
    store = (await api.get("/api/v1/me/notification-settings", headers=chic_owner)).json()
    assert store["audience"] == "store" and len(store["groups"]) == 8
    assert sum(k.startswith("Step 27") for k, _ in seeder.cheat) >= 3


async def _saved_alerts(api, signup, session, seeder):
    from app.models.system import OutboxJob
    from app.services.saved_alerts.daily import run_saved_alerts

    amira, _ = await signup("22 510 101")
    r = await api.get("/api/v1/me/saved/searches", headers=amira)
    assert r.status_code == 200, r.text
    found = {s["name"]: s for s in r.json()["items"]}
    robe = found["robe lin"]
    assert (robe["last_count"], robe["new_results"], robe["alert_new"]) == (2, 2, True)
    assert robe["query"]["price_max"] == "80.000" and robe["note"]
    assert (found["panier osier"]["alert_new"], found["panier osier"]["new_results"]) == (False, 0)

    chic, chic_id = await signup("98 100 200")
    r = await api.get("/api/v1/me/saved/watch", headers=chic)
    assert r.status_code == 200, r.text
    watched = {i["product"]["name"]: i for i in r.json()["items"]}
    assert set(watched) == {"Veste en jean, coupe large", "Jean droit brut"}
    jean = watched["Jean droit brut"]
    assert [h["price"] for h in jean["price_history"]] == ["105.000", "95.000"]
    assert jean["nearest_own"] is not None

    r = await api.get("/api/v1/me/store/saves-week", headers=chic)
    assert r.status_code == 200, r.text
    week = r.json()
    by_name = {p["name"]: p["saves"] for p in week["by_product"]}
    assert by_name["Robe lin beige, coupe droite"] >= 3 and by_name["Chemise en lin blanc"] == 1
    assert week["saves"] == sum(by_name.values())

    rows = list(
        await session.scalars(select(OutboxJob).where(OutboxJob.job_type == "saved.price_drop"))
    )
    mine = [r for r in rows if r.payload["user_id"] == str(chic_id)]
    assert [r.payload["price_now"] for r in mine] == ["95.000"]
    assert (await run_saved_alerts(session))["price_drops"] == 0
    assert sum(k.startswith("Step 29") for k, _ in seeder.cheat) >= 4


async def _store_settings(api, signup, session, seeder):
    states = set(await session.scalars(select(StoreDetails.status)))
    assert states <= {"open", "in_preparation"}
    rows = list(
        await session.scalars(
            select(Notification).where(Notification.kind == "store.daily_summary")
        )
    )
    assert rows
    numbers = ("orders_to_confirm", "parcels_to_hand_over", "questions_unanswered", "low_stock")
    for row in rows:
        assert set(row.payload) == {"profile_id", "date", *numbers}
        assert any(row.payload[k] > 0 for k in numbers)
    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/settings", headers=chic)
    assert r.status_code == 200, r.text
    settings = r.json()
    assert settings["status"] == "open" and settings["slug"] == "chic-store"
    assert settings["public_questions"] is True and settings["daily_summary"] is True
    assert sum(k.startswith("Step 31") for k, _ in seeder.cheat) >= 4


async def _account_data(api, signup, seeder):
    amira, _ = await signup("22 510 101")
    r = await api.get("/api/v1/me/hidden-accounts", headers=amira)
    assert r.status_code == 200, r.text
    promo = seeder.users["promo_owner"].nickname
    assert [h["nickname"] for h in r.json()["items"]] == [promo]
    nike = str(seeder.posts["promo_nike"].id)
    assert nike not in [p["id"] for p in await _feed(api, "latest", amira)]
    assert nike in [p["id"] for p in await _feed(api, "latest")]
    r = await api.get("/api/v1/me/data-export", headers=amira)
    assert r.status_code == 200 and r.json() is None
    assert sum(k.startswith("Step 30") for k, _ in seeder.cheat) >= 3


async def _store_board(api, signup, seeder):
    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/delivery/board", headers=chic)
    assert r.status_code == 200, r.text
    board = r.json()
    cash = board["cash"]
    assert Decimal(cash["waiting_over"]) == Decimal("126.000")
    assert Decimal(cash["waiting"]) >= Decimal("126.000") + Decimal("64.500")
    assert Decimal(cash["paid_back_30_days"]) == Decimal("229.000")
    assert cash["orders"][0]["days"] >= 10
    assert {o["carrier"]["code"] for o in cash["orders"]} == {"colisexpress"}
    [colis] = board["carriers"]
    assert colis["code"] == "colisexpress" and colis["name"] == "ColisExpress"
    assert colis["delivered_unpaid"] == len(cash["orders"]) and colis["in_transit"] >= 2
    gabes = [t for t in board["transit"] if (t["governorate"] or {}).get("code") == "gabes"]
    assert len(gabes) == 1 and gabes[0]["days"] == 3
    flags = [r["came_back"] for r in board["returns"]]
    assert False in flags and True in flags and flags == sorted(flags)
    late = cash["orders"][0]
    r = await api.post(f"/api/v1/me/store/orders/{late['order_id']}/remitted", headers=chic)
    assert r.status_code == 200, r.text
    after = (await api.get("/api/v1/me/store/delivery/board", headers=chic)).json()["cash"]
    assert Decimal(after["waiting_over"]) < Decimal(cash["waiting_over"])
    r = await api.get("/api/v1/me/store/reputation", headers=chic)
    assert r.status_code == 200, r.text
    page = r.json()
    public = (await api.get("/api/v1/public/stores/chic-store")).json()["facts"]
    assert page["public"]["facts"] == public and page["public"]["tier"] == public["evidence_state"]
    assert len(page["months"]) == 6 and page["reviews"] and page["cards"]
    assert sum(k.startswith("Step 33") for k, _ in seeder.cheat) >= 4


async def _store_today(api, signup, session, seeder):
    from app.models.system import Setting

    await session.merge(Setting(key="otp_per_phone_day", value=1000))
    await session.commit()
    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/today", headers=chic)
    assert r.status_code == 200, r.text
    today = r.json()
    tasks = [t for g in today["groups"] for t in g["tasks"]]
    assert {t["kind"] for t in tasks} == {
        "order_to_confirm",
        "order_to_ship",
        "call_before",
        "dispute_to_answer",
        "question",
        "review_to_answer",
        "order_finished",
        "low_stock",
    }
    keys = [g["key"] for g in today["groups"]]
    assert keys == sorted(keys, key=("tonight", "tomorrow", "anytime").index)
    tiles = today["tiles"]
    assert tiles["to_confirm"] == 1 and tiles["to_ship"] >= 2 and tiles["questions"] == 1
    assert tiles["to_answer"] >= 1 + 3
    [dispute] = [t for t in tasks if t["kind"] == "dispute_to_answer"]
    assert dispute["claim"]["title"] == "Jupe commandée en M, reçue en S"
    assert dispute["claim"]["case_number"].startswith("TL-") and dispute["deadline"]
    [call] = [t for t in tasks if t["kind"] == "call_before"]
    assert call["order"]["governorate"]["code"] == "gabes"
    [finished] = [t for t in tasks if t["kind"] == "order_finished"]
    assert finished["deadline"] is not None and finished["order"]["first_product"]["name"]
    assert "Rue Habib Bourguiba" not in r.text and "Khezama" not in r.text

    rules = (await api.get("/api/v1/me/store/rules", headers=chic)).json()
    assert rules["auto_confirm_in_stock"] is False and rules["weekly_summary"] is True
    assert [g["code"] for g in rules["call_before"]] == ["gabes"]
    assert rules["message_on_ship"] is False and rules["photo_before_ship"] is False

    search = "/api/v1/me/store/search"
    products = (await api.get(search, params={"q": "chemise"}, headers=chic)).json()["products"]
    assert [p["name"] for p in products] == ["Chemise en lin blanc"]
    reference = call["order"]["reference"]
    found = (await api.get(search, params={"q": reference}, headers=chic)).json()
    assert [o["reference"] for o in found["orders"]] == [reference]
    found = (await api.get(search, params={"q": "21800101"}, headers=chic)).json()
    assert found == {"orders": [], "products": []}

    r = await api.put("/api/v1/me/store/rules", json={"auto_confirm_in_stock": True}, headers=chic)
    assert r.status_code == 200 and r.json()["auto_confirm_in_stock"] is True
    amira, _ = await signup("22 510 101")
    store = (await api.get("/api/v1/me/store/settings", headers=chic)).json()
    body = {
        "store_profile_id": store["profile_id"],
        "lines": [
            {
                "product_id": products[0]["id"],
                "options": {"colour": "white", "size_clothes": "m"},
                "quantity": 1,
            }
        ],
        "delivery": {
            "mode": "carrier",
            "governorate": "tunis",
            "city": "La Marsa",
            "address": "12 rue des Jasmins, résidence Les Pins",
            "recipient": "Amira B.",
        },
        "consent": True,
        "commitment": True,
        "basket_line_ids": [],
    }
    r = await api.post("/api/v1/me/orders/market", json=body, headers=amira)
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "confirmed"
    detail = (await api.get(f"/api/v1/me/store/orders/{r.json()['id']}", headers=chic)).json()
    assert [(s["status"], s["auto"]) for s in detail["steps"]] == [
        ("pending_confirmation", False),
        ("confirmed", True),
    ]
    after = (await api.get("/api/v1/me/store/today", headers=chic)).json()["tiles"]
    assert after["to_confirm"] == 1 and after["to_ship"] == tiles["to_ship"] + 1

    told = list(
        await session.scalars(
            select(Notification).where(Notification.kind == "store.weekly_summary")
        )
    )
    assert told and all(n.payload["week_start"] for n in told)
    assert sum(k.startswith("Step 32") for k, _ in seeder.cheat) >= 6


async def _store_analysis(api, signup, seeder):
    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/audience", headers=chic)
    assert r.status_code == 200, r.text
    audience = r.json()
    assert audience["people"] > 150 and audience["views"] > 500
    assert audience["deltas"]["views"] > 0 and audience["deltas"]["people"] is not None
    places = {p["place"]: p for p in audience["places"]}
    assert {"market_feed", "community_post", "market_search", "store_page", "home"} <= set(places)
    assert places["saved"]["under_five"] and places["saved"]["people"] is None
    assert places["saved"]["views"] is None
    assert not places["market_feed"]["under_five"] and places["market_feed"]["people"] > 30
    govs = {g["code"]: g for g in audience["governorates"]}
    assert govs["tataouine"]["under_five"] and govs["tataouine"]["people"] is None
    assert not govs["tunis"]["under_five"] and govs["tunis"]["people"] > 30
    hours = {h["hour"]: h["views"] for h in audience["hours"]}
    assert sum(hours.values()) == audience["views"] and max(hours, key=hours.get) in (20, 21, 22)
    assert audience["followers"] >= 1 and audience["actions"]

    r = await api.get("/api/v1/me/store/analysis", headers=chic)
    assert r.status_code == 200, r.text
    answers = r.json()
    losses = answers["losses"]
    assert losses["sent"] > losses["returned"] >= 3 and Decimal(losses["fees_lost"]) >= 21
    gabes = {g["code"]: g for g in losses["by_governorate"]}["gabes"]
    assert (gabes["sent"], gabes["returned"]) == (3, 1)
    reasons = {x["code"]: x["n"] for x in losses["reasons"]}
    assert reasons["unreachable"] == 1 and sum(reasons.values()) >= 3
    assert losses["call_rule_on"] == ["gabes"]
    assert [c["code"] for c in answers["carriers"]] == ["colisexpress"]
    assert answers["carriers"][0]["days_median"] is not None
    sells = {row["name"]: row for row in answers["sells"]}
    robe = sells["Robe lin beige, coupe droite"]
    assert robe["views"] > 50 and robe["orders"] >= 1 and robe["rate"] is not None
    assert len(answers["per_day"]) == 30 and sum(h["orders"] for h in answers["hours"]) >= 1
    text = r.text.lower()
    assert "phone" not in text and "address" not in text and "score" not in text

    robe_id = str(robe["product_id"])
    before = audience["views"]
    for headers in (None, chic):
        r = await api.post(
            "/api/v1/market/views",
            json={"place": "market_feed", "product_ids": [robe_id]},
            headers={"X-Device-Key": "demo-device-" + "0" * 12} if headers is None else headers,
        )
        assert r.status_code == 204, r.text
    after = (await api.get("/api/v1/me/store/audience", headers=chic)).json()
    assert after["views"] == before + 1
    assert sum(k.startswith("Step 34") for k, _ in seeder.cheat) >= 3


async def _store_market(api, signup, session, seeder):
    import uuid

    from app.models.catalogue import Product
    from app.models.system import OutboxJob

    chic, chic_id = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/market", headers=chic)
    assert r.status_code == 200, r.text
    market = r.json()
    prices = {p["name"]: p for p in market["prices"]}
    robe = prices["Robe lin beige, coupe droite"]
    assert robe["n"] == 1 and robe["close"][0]["price"] == "82.000"
    assert robe["close"][0]["store"]["name"] == "Mode Sfax"
    assert (robe["median"], robe["position"]) == ("82.000", "above")
    assert prices["Chemise en lin blanc"]["position"] == "below"
    assert prices["Sac cuir camel, anses réglables"]["close"][0]["store"]["name"] == "Promo Nabeul"
    assert prices["Jupe plissée noire"]["close"] == [] and prices["Jupe plissée noire"]["n"] == 0

    demand = market["demand"]
    empty = {s["q"]: s["n"] for s in demand["empty"]}
    assert {"robe lin grande taille", "chemise lin noire", "ensemble lin deux pieces"} <= set(empty)
    assert {s["q"] for s in demand["searches"]} >= {"robe lin", "chemise lin"}
    assert set(demand["searches"][0]) == {"q", "n"}
    (waiting,) = demand["sold_out"]
    assert waiting["name"] == "Robe lin beige, coupe droite" and waiting["waiting"] == 4
    assert waiting["options"] == {"colour": "beige", "size_clothes": "xl"}
    tags = {t["tag"]: t for t in market["tags"]}
    assert tags["lin"]["mine"] >= 3 and tags["lin"]["market"] > tags["lin"]["mine"]
    assert tags["lin"]["trend"]["searches"] > tags["lin"]["trend"]["previous"] > 0
    assert tags["lin"]["trend"]["percent"] > 0
    assert "score" not in r.text.lower()

    r = await api.get("/api/v1/me/store/watch", headers=chic)
    assert r.status_code == 200, r.text
    watch = r.json()
    assert {s["name"] for s in watch["stores"]} == {"Mode Sfax", "Promo Nabeul"}
    drop = next(
        e
        for e in watch["events"]
        if e["kind"] == "price_changed"
        and e["product"]["name"] == "Robe en lin beige, coupe droite"
    )
    assert (drop["from"], drop["to"]) == ("95.000", "82.000")
    own_robe = await session.scalar(
        select(Product.id).where(Product.name == "Robe lin beige, coupe droite")
    )
    assert drop["close_to"] == [str(own_robe)]
    assert {"added", "back_in_stock", "sold_out"} <= {e["kind"] for e in watch["events"]}

    told = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == uuid.UUID(chic_id),
                Notification.kind == "market.close_cheaper",
            )
        )
    )
    assert len(told) == 1
    assert told[0].payload["product_id"] == str(own_robe) and told[0].payload["price"] == "82.000"

    r = await api.get("/api/v1/me/store/stock", headers=chic)
    assert r.status_code == 200, r.text
    rows = {p["name"]: p for p in r.json()["products"]}
    xl = next(
        c
        for c in rows["Robe lin beige, coupe droite"]["cells"]
        if c["options"]["size_clothes"] == "xl"
    )
    assert xl["stock"] == 0 and xl["waiting"] == 4 and xl["options"]["colour"] == "beige"
    assert rows["Robe lin bleu ciel, manches courtes"]["total"] == 12
    assert any(c["sold_14d"] > 0 for p in rows.values() for c in p["cells"])

    r = await api.get("/api/v1/me/store/releases", headers=chic)
    assert r.status_code == 200, r.text
    releases = r.json()
    assert [u["name"] for u in releases["upcoming"]] == ["Robe lin bleu ciel, manches courtes"]
    assert any(p["name"] == "Robe lin beige, coupe droite" for p in releases["recent"])

    r = await api.post(
        f"/api/v1/me/store/products/{own_robe}/reception",
        json={"cells": [{"options": {"colour": "beige", "size_clothes": "xl"}, "quantity": 6}]},
        headers=chic,
    )
    assert r.status_code == 200, r.text
    jobs = await session.scalars(
        select(OutboxJob).where(OutboxJob.job_type == "product.back_in_stock")
    )
    assert any(j.payload["product_id"] == str(own_robe) for j in jobs)

    mode, _ = await signup("97 300 400")
    shirt = await session.scalar(
        select(Product).where(Product.name == "Chemise lin blanc, col classique")
    )
    r = await api.patch(
        f"/api/v1/me/store/products/{shirt.id}", json={"price": "59.000"}, headers=mode
    )
    assert r.status_code == 200, r.text
    checks = await session.scalars(
        select(OutboxJob).where(OutboxJob.job_type == "market.close_check")
    )
    assert any(c.payload == {"product_id": str(shirt.id), "before": "69.000"} for c in checks)
    assert sum(k.startswith("Step 35") for k, _ in seeder.cheat) >= 6


async def _category_bench(api, signup, session, seeder):
    from app.demo.bench import BENCH_STORES

    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/market/bench", headers=chic)
    assert r.status_code == 200, r.text
    bench = r.json()
    assert bench["category"]["code"] == "fashion"
    assert bench["stores"] == len(BENCH_STORES) + 1
    rows = {row["key"]: row for row in bench["rows"]}
    assert set(rows) == {"reply_time", "delivery_days", "as_pictured"}
    for row in rows.values():
        assert row["under_five"] is False and row["mine"] is not None
        assert row["low"] <= row["median"] <= row["high"]
    assert rows["reply_time"]["mine"] == 111 and rows["reply_time"]["better"] is True
    assert rows["delivery_days"]["mine"] == 2.1 and rows["delivery_days"]["better"] is True
    assert rows["as_pictured"]["mine"] == 50.0 and rows["as_pictured"]["better"] is False
    assert all(store.name not in r.text for store in BENCH_STORES)
    assert "score" not in r.text.lower()

    nour, _ = await signup("21 810 201")
    own = (await api.get("/api/v1/me/store/market/bench", headers=nour)).json()
    assert own["category"]["code"] == "fashion" and own["stores"] == bench["stores"]
    mine = {row["key"]: row for row in own["rows"]}
    assert mine["reply_time"]["mine"] < 60 and mine["reply_time"]["better"] is True
    assert mine["reply_time"]["median"] == rows["reply_time"]["median"]

    rayhana, _ = await signup("99 610 110")
    alone = (await api.get("/api/v1/me/store/market/bench", headers=rayhana)).json()
    assert alone["category"]["code"] == "beauty" and alone["stores"] < 5
    assert all(
        row["under_five"] and row["median"] is None and row["low"] is None and row["high"] is None
        for row in alone["rows"]
    )
    assert sum(k.startswith("Step 36") for k, _ in seeder.cheat) >= 3


async def _reviews_as_drawn(api, staff, seeder):
    page = (await api.get("/api/v1/public/stores/chic-store/reviews")).json()
    drawn = [i for i in page["items"] if i["shape"] == "review"]
    assert len(drawn) == 2 and len(page["items"]) - len(drawn) == 4
    good = next(i for i in drawn if i["stars"] == 5)
    bad = next(i for i in drawn if i["stars"] == 2)
    assert good["as_described"] is True and len(good["photos"]) == 1 and good["useful_count"] == 3
    assert bad["as_described"] is False and bad["photos"] == [] and bad["store_reply"]
    assert bad["useful_count"] == 1 and good["criteria"] is None
    ratings = page["summary"]["ratings"]
    assert ratings["count"] == 6 and ratings["as_described"] == {"yes": 1, "answered": 2}
    queue = (await api.get("/api/v1/moderation/review-photos", headers=staff)).json()
    assert [q["rating_id"] for q in queue] == [bad["id"]]
    assert sum(k.startswith("Step 37") for k, _ in seeder.cheat) >= 3


async def _drawn_gaps(api, signup, session, seeder):
    chic, _ = await signup("98 100 200")
    amira, _ = await signup("22 510 101")

    [proposal] = (await api.get("/api/v1/me/store/faq-proposals", headers=chic)).json()
    assert set(proposal) == {"key", "question", "asks", "product"}
    assert (
        proposal["asks"] == 3 and proposal["question"] == "La robe rayée existe en taille grand ?"
    )
    assert proposal["product"]["name"] == "Robe lin rayée, manches courtes"
    answer = "Oui, elle existe en L : il en reste 2. La taille est élastique, elle s'adapte bien."
    r = await api.post(
        f"/api/v1/me/store/faq-proposals/{proposal['key']}/accept",
        json={"answer": answer},
        headers=chic,
    )
    assert r.status_code == 200, r.text
    assert r.json()["faq"][-1]["question"] == proposal["question"]
    assert (await api.get("/api/v1/me/store/faq-proposals", headers=chic)).json() == []

    async def disputes(headers, **params):
        r = await api.get(
            "/api/v1/public/disputes", params={"limit": 50, **params}, headers=headers
        )
        assert r.status_code == 200, r.text
        return [(i["case_number"], i["respondent"]["name"]) for i in r.json()["items"]]

    recent, for_you = await disputes(amira), await disputes(amira, sort="for_you")
    assert recent != for_you and sorted(recent) == sorted(for_you)
    chic_disputes = [c for c, name in for_you if name == "Chic Store"]
    assert len(chic_disputes) == 2
    for case, name in for_you:
        if name in ("montres.sousse.demo", "ColisExpress", "bestdeals.tn.demo"):
            assert for_you.index((case, name)) > max(
                for_you.index((c, "Chic Store")) for c in chic_disputes
            )
    older = (chic_disputes[1], "Chic Store")
    assert recent.index(older) > recent.index(
        next(p for p in recent if p[1] == "montres.sousse.demo")
    )
    assert await disputes(None, sort="for_you") == await disputes(None)

    feed = (await api.get("/api/v1/feed", params={"tab": "latest", "limit": 50})).json()["items"]
    shared = [p for p in feed if p["kind"] == "shared_product"]
    by_card = {p["shared_product"]["card"]["name"]: p for p in shared}
    dress = by_card["Robe lin rayée, manches courtes"]
    assert dress["author"]["kind"] == "store" and dress["shared_product"]["shape"] == "big"
    assert dress["community"]["slug"] == "fashion"
    earphones = by_card["Écouteurs sans fil, boîtier de charge"]
    assert earphones["author"]["kind"] == "user" and earphones["shared_product"]["shape"] == "mini"
    assert earphones["community"]["slug"] == "ask-before-you-buy"
    assert [p["id"] for p in shared if p["shared_product"]["verified_purchase"]] == [
        earphones["id"]
    ]

    board = (await api.get("/api/v1/me/store/orders/board", headers=chic)).json()
    columns = {c["key"]: c["items"] for c in board["columns"]}
    [facebook] = [o for o in columns["to_confirm"] if o["channel"]]
    assert facebook["source"] == "book" and facebook["channel"]["code"] == "facebook"
    assert facebook["buyer_phone_tail"] == "701" and facebook["buyer"] is None
    [packed] = [o for o in columns["to_prepare"] if o["parcel_photo"]]
    detail = (await api.get(f"/api/v1/me/store/orders/{packed['id']}", headers=chic)).json()
    photo = detail["parcel_photo"]
    assert photo["evidence_id"] and photo["taken_at"]
    view = f"/api/v1/evidence/{photo['evidence_id']}/view"
    assert (await api.get(view, headers=chic)).status_code == 200
    assert (await api.get(view, headers=amira)).status_code == 404
    mine = await api.get(f"/api/v1/me/orders/{packed['id']}", headers=amira)
    assert mine.status_code == 200 and photo["evidence_id"] not in mine.text
    assert all(not (e["note"] or "").startswith("parcel_photo") for e in mine.json()["history"])
    parcels = (await api.get("/api/v1/me/store/orders/packing", headers=chic)).json()["parcels"]
    assert [p["parcel_photo"] is not None for p in parcels].count(True) == 1

    orders = (await api.get("/api/v1/me/orders", params={"limit": 50}, headers=amira)).json()
    [shipped] = [o for o in orders if o["status"] == "shipped" and o["last_message"]]
    assert shipped["last_message"]["mine"] is True
    assert shipped["last_message"]["preview"].startswith("Je ne serai pas là. Je peux recevoir")
    from app.models.commerce import OrderEvent

    moved = list(
        await session.scalars(
            select(OrderEvent.note).where(
                OrderEvent.order_id == uuid.UUID(shipped["id"]),
                OrderEvent.note.startswith("another_day"),
            )
        )
    )
    assert len(moved) == 1 and "jusqu'à jeudi" in moved[0] and '"day": "' in moved[0]
    boissousse, _ = await signup("92 620 120")
    bell = (await api.get("/api/v1/me/notifications", headers=boissousse)).json()
    assert any(n["kind"] == "order.another_day" for n in bell)
    assert sum(k.startswith("Step 38") for k, _ in seeder.cheat) >= 7
    assert not [m for m in seeder.mismatches if m.startswith(("FAQ", "Pour vous"))]


async def _directory_holds_both_kinds(api):
    r = await api.get("/api/v1/directory/stores?limit=50")
    assert r.status_code == 200, r.text
    kinds = {s["handle"]: s["verification_kind"] for s in r.json()["items"]}
    assert {"social", "native"} <= set(kinds.values())
    assert len(kinds) >= 4
    r = await api.get("/api/v1/directory/stores?limit=50&platform=instagram")
    on_instagram = {s["page_name"]: s for s in r.json()["items"]}
    assert {"Safa Créations", "Chic Store"} <= set(on_instagram), list(on_instagram)
    assert [a["url"] for a in on_instagram["Safa Créations"]["accounts"]] == [SAFA_INSTAGRAM]
    market = (await api.get("/api/v1/market/products?limit=50")).json()["items"]
    assert any(p["name"].startswith("Pochette brodée") for p in market)
    report = (await api.post("/api/v1/lookup/store", json={"url": SAFA_INSTAGRAM})).json()
    page_id = report["store"]["profile_id"]
    home = (await api.get(f"/api/v1/public/stores/by-profile/{page_id}")).json()
    assert (home["name"], home["linked"]) == ("Safa Créations", True)
    store = (await api.get(f"/api/v1/public/stores/{home['slug']}")).json()
    assert store["verification"]["kind"] == "native"
    assert [a["url"] for a in store["verification"]["accounts"]] == [SAFA_INSTAGRAM]


async def _proof_locker(api, signup):
    from app.demo.proofs import LABEL, STORE

    amira, _ = await signup("22 510 101")
    page = (await api.get("/api/v1/me/proofs", headers=amira)).json()
    [kept] = [p for p in page["items"] if p["label"] == LABEL]
    assert kept["store_url"] == STORE and kept["note"]
    assert sorted(f["evidence"]["kind"] for f in kept["files"]) == [
        "chat_screenshot",
        "listing_screenshot",
    ]
    picker = (await api.get("/api/v1/me/proofs/files", headers=amira)).json()
    assert {f["evidence"]["id"] for f in kept["files"]} <= {f["evidence"]["id"] for f in picker}
    await _packing_video(api, signup)


async def _packing_video(api, signup):
    from app.demo.proofs import PACKING_ORDER, PACKING_SECONDS

    chic, _ = await signup("98 100 200")
    page = (await api.get("/api/v1/me/proofs", params={"side": "store"}, headers=chic)).json()
    filmed = [
        (p, f)
        for p in page["items"]
        for f in p["files"]
        if f["recording"] and f["recording"]["purpose"] == "packing"
    ]
    assert len(filmed) == 1, page
    purchase, file = filmed[0]
    assert purchase["side"] == "store" and purchase["order"]["id"]
    assert file["captured_in_app"] is True and file["evidence"]["kind"] == "packing_video"
    assert file["evidence"]["mime"] == "video/mp4" and file["evidence"]["strength_level"] == 2
    rec = file["recording"]
    assert PACKING_SECONDS <= rec["seconds"] < PACKING_SECONDS + 5, rec
    assert len(rec["sha256"]) == 64 and rec["fits"] is not False, rec
    assert file["view_url"]
    video = file["evidence"]["video"]
    assert video and round(video["duration_seconds"]) == PACKING_SECONDS, video
    assert rec["fits"] is True, rec
    assert purchase["order"]["status"] == "confirmed" and purchase["order"]["source"] == "market"
    assert PACKING_ORDER == "demo-amira_confirmed"


async def _finished_orders_agree(api, signup, session):
    from app.models.catalogue import Product
    from app.models.identity import Profile
    from app.services.commerce_facts import finished_orders
    from app.services.store_page.common import profile_ids_of

    chic_profile = await session.scalar(
        select(Profile).where(Profile.current_handle == "chic.store.demo")
    )
    expected, _ = await finished_orders(session, await profile_ids_of(session, chic_profile))
    assert expected == 5

    seen: dict[str, int] = {}
    page = (await api.get("/api/v1/public/stores/chic-store")).json()
    seen["store page"] = page["facts"]["orders"]["finished_total"]
    chic, _ = await signup("98 100 200")
    reputation = (await api.get("/api/v1/me/store/reputation", headers=chic)).json()
    seen["Réputation"] = reputation["public"]["facts"]["orders"]["finished_total"]
    seen["Vérifier"] = (await _store(api, CHIC))["commerce"]["orders_delivered_confirmed"]
    product_id = await session.scalar(
        select(Product.id)
        .where(Product.profile_id == chic_profile.id, Product.status == "published")
        .limit(1)
    )
    product = (await api.get(f"/api/v1/market/products/{product_id}")).json()
    seen["Marché"] = product["store"]["numbers"]["orders_confirmed"]
    listed = (await api.get("/api/v1/directory/stores?limit=50&platform=instagram")).json()
    [card] = [s for s in listed["items"] if s["page_name"] == "Chic Store"]
    seen["directory"] = card["facts"]["orders_delivered_confirmed"]
    slug = await session.scalar(
        select(TrustCard.slug).where(TrustCard.profile_id == chic_profile.id)
    )
    seen["trust card"] = (await api.get(f"/api/v1/public/cards/{slug}")).json()["commerce"][
        "orders_delivered_confirmed"
    ]
    amira, _ = await signup("22 510 101")
    rows = (await api.get("/api/v1/me/conversations", headers=amira)).json()["items"]
    talk = next(r for r in rows if r["other"]["name"] == "Chic Store")
    stream = (await api.get(f"/api/v1/me/conversations/{talk['id']}", headers=amira)).json()
    seen["Messages"] = stream["conversation"]["store_facts"]["orders_finished"]
    assert seen == dict.fromkeys(seen, expected), seen
