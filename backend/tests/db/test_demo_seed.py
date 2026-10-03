"""The demo seed builds the world docs/demo-script.md promises (checked through the API).

Runs Seeder.run on the test DB (not main(), which wipes the dev DB).
"""

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select

from app.core.crypto import get_crypto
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
    Seeder,
)
from app.models.claims import Claim
from app.models.commerce import TrustCard
from app.models.credibility import TrustScore
from app.models.images import Notification
from app.models.users import User
from app.services.ai.watcher import detect_vote_rings
from app.services.store_setup import StoreSetupService
from app.storage import create_s3_client

EXTRA_MODERATOR = "20 111 222"


async def test_demo_world_matches_the_script(api, signup, session, redis, test_bucket):
    """One seed (~10 s), then every fact the demo script relies on."""
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_phones=[EXTRA_MODERATOR])
    await session.commit()
    await _accounts_come_from_personas(session, seeder)
    await _store_lookups(api)
    await _buyer_report_two_independent_stores(api, signup)
    await _identity_graph_and_carrier(api, signup)
    await _queues_card_and_links(api, signup, session, seeder)
    await _notifications_and_scores(session)
    await _community_feed(api, seeder)
    await _community_threads(api, seeder)
    await _community_store_posts(api, seeder)
    await _community_moderation_and_members(api, signup, session, seeder)
    staff, _ = await signup(EXTRA_MODERATOR)  # a moderator not signed in yet (OTP limit)
    await _fast_track_waits_for_final_review(api, staff, seeder)
    await _ai_models_learned(api, staff)
    await _watcher_only_planned_alert(api, staff, session, seeder)
    await _store_setup_states(session, seeder)


async def _store(api, url: str) -> dict:
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def _accounts_come_from_personas(session, seeded):
    with_account = [p for p in PERSONAS if p.role]
    assert await session.scalar(select(func.count(User.id))) == len(with_account) + 1
    moderators = await session.scalar(
        select(func.count(User.id)).where(User.role_code == "moderator")
    )
    assert moderators == sum(p.role == "moderator" for p in PERSONAS) + 1  # + --moderator-phone
    assert seeded.cheat  # the presenter's ids are printed
    assert seeded.mismatches == []  # the seed's own tier check agrees with the script


async def _store_lookups(api):
    best = await _store(api, BESTDEALS)
    assert best["claims_by_buyers"]["tier"] == "corroborated"
    assert best["photos"]["also_on_other_stores"] == 4
    assert (await _store(api, BESTDEALS_OLD))["claims_by_buyers"]["tier"] == "corroborated"

    chic = await _store(api, CHIC)
    assert chic["claims_by_buyers"]["tier"] == "resolved"
    assert chic["photos"]["originals_registered"] == 6
    assert chic["commerce"]["orders_delivered_confirmed"] == 4
    assert chic["commerce"]["ratings"]["count"] == 4

    assert (await _store(api, MODE))["claims_by_buyers"]["tier"] == "disputed"


async def _buyer_report_two_independent_stores(api, signup):
    chic_owner, _ = await signup("98 100 200")
    r = await api.post("/api/v1/lookup/phone", json={"phone": "29 510 107"}, headers=chic_owner)
    assert r.status_code == 200, r.text
    report = r.json()["buyer_report"]
    assert report["total"] == 2
    assert report["distinct_stores"] == 2
    assert report["tier"] == "multiple_reports"  # each store has its own proof

    buyer, _ = await signup("22 510 101")  # regular buyer: agents are never public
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
    # scored (not the "not computed yet" fallback); the settled report doesn't count
    assert body["claims_as_delivery"]["tier"] == "single_report"
    # Delivery rates shown (step 11): buyer-confirmed orders from 2 stores (Chic, Mode).
    stats = body["delivery_stats"]
    assert stats["enough_data"] is True and stats["orders"] >= 5, stats
    assert stats["delivered_rate"] is not None and stats["avg_days_to_deliver"], stats


async def _queues_card_and_links(api, signup, session, seeded):
    moderator, _ = await signup("20 400 100")
    r = await api.get("/api/v1/moderation/claims", headers=moderator)
    assert r.status_code == 200, r.text
    # Two Electro claims wait for the live demo; one title uses a label word.
    assert sorted(bool(c["label_words_found"]) for c in r.json()) == [False, True]
    for stage in ("evidence_requested", "disputed"):
        r = await api.get(f"/api/v1/moderation/claims?stage={stage}", headers=moderator)
        assert r.status_code == 200 and len(r.json()) == 1, (stage, r.text)

    moderator2, _ = await signup("20 400 200")
    r = await api.get("/api/v1/moderation/appeals", headers=moderator2)
    assert r.status_code == 200, r.text
    assert len(r.json()) == 1

    slug = await session.scalar(select(TrustCard.slug))
    check = f"/api/v1/public/cards/{slug}/check"
    assert (await api.post(check, json={"value": "50 610 201"})).json()["match"] is False
    assert (await api.post(check, json={"value": "98 100 200"})).json()["match"] is True

    # The agent report is linked to the refused-parcel claim the cheat sheet names.
    linked = seeded.refused_claims[0]
    agent = await session.scalar(select(Claim).where(Claim.related_claim_id == linked.id))
    assert agent is not None and agent.direction == "to_delivery"

    # The store (reported party) opens the buyer's receipt: the original; others can't.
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
    # Every side with reviewed claims is scored (buyers and delivery too, not only stores).
    sides = set(await session.scalars(select(TrustScore.side).distinct()))
    assert {"seller", "buyer", "delivery"} <= sides


# ---------- community world (step 12) ----------


async def _feed(api, tab: str, headers=None) -> list[dict]:
    r = await api.get(f"/api/v1/feed?tab={tab}&limit=50", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def _community_feed(api, seeded):
    r = await api.get("/api/v1/communities")
    assert r.status_code == 200, r.text
    communities = r.json()
    assert {c["slug"] for c in communities} == {slug for slug, *_ in COMMUNITIES}
    assert all(c["icon"] and c["description"] and c["member_count"] > 0 for c in communities)
    assert sum(c["post_count"] for c in communities) == len(DEMO_POSTS)

    latest, hot = await _feed(api, "latest"), await _feed(api, "hot")
    top = await _feed(api, "top")
    ids = [p["id"] for p in latest]
    assert len(ids) == len(DEMO_POSTS) and sorted(ids) == sorted(p["id"] for p in hot)
    created = [p["created_at"] for p in latest]
    assert created == sorted(created, reverse=True)  # spread over the last days
    newest = str(seeded.posts["ask_tayara"].id)
    assert ids[0] == newest
    # Interactions rank older posts higher: Hot and Top differ from Latest.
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
    # The store link in the question shows as Chic's fact card (verified store).
    assert any(m["handle"] == "chic.store.demo" and m["verified"] for m in post["mentions"])
    r = await api.get(f"/api/v1/posts/{question.id}/comments")
    tree = r.json()["items"]
    assert tree[0]["id"] == accepted and tree[0]["is_accepted"]
    assert tree[0]["counts"]["helpful"] == 4
    reply = tree[0]["replies"][0]
    assert reply["author"]["kind"] == "store"  # Chic answers as the store

    r = await api.get(f"/api/v1/posts/{seeded.posts['fashion_sizes'].id}/comments")
    assert _depth(r.json()["items"]) == 3  # replies nested 3 levels deep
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
    assert chic["media"][0]["facts"] is None  # Chic's own registered photo: no fact

    r = await api.get(f"/api/v1/posts/{seeded.posts['promo_nike'].id}")
    promo = r.json()
    assert promo["author"]["store"]["handle"] == "promo.nabeul.demo"
    assert promo["author"]["store"]["verified"] is True
    assert Decimal(str(promo["price"])) == Decimal("79")
    fact = promo["media"][0]["facts"]["registered_original_of"]
    assert fact["handle"] == "chic.store.demo" and fact["platform"] == "instagram"


async def _community_moderation_and_members(api, signup, session, seeded):
    moderator, _ = await signup("20 400 100")
    r = await api.get("/api/v1/moderation/content", headers=moderator)
    assert r.status_code == 200, r.text
    items = {i["target_id"]: i for i in r.json()["items"]}
    flagged = items[str(seeded.posts["promo_nike"].id)]
    assert flagged["ai_flagged"] and flagged["report_count"] == 0
    reported = items[str(seeded.talks["spam"].id)]
    assert reported["target_type"] == "comment" and reported["report_count"] == 1
    assert reported["status"] == "visible"  # one report doesn't hide anything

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

    # Demo votes come from many accounts spread over many authors: no vote-ring alert.
    assert await detect_vote_rings(session, datetime.now(UTC)) == []


# ---------- AI: fast-track, learning, watcher (steps 14, 15, 17) ----------


async def _fast_track_waits_for_final_review(api, moderator, seeded):
    """Fast-tracked by the real checks (no external AI key): public as "under final
    review", waiting for a moderator's final review."""
    claim = seeded.fast_tracked
    assert claim.fast_tracked_at is not None and claim.reviewed_by is None
    assert claim.status == "awaiting_response" and claim.visibility == "public"
    assert claim.ai_checks["decision"] == "fast_tracked"
    assert claim.ai_checks["route"]["engine"] == "rules"  # no teacher: the checks decided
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
    assert [q["claim"]["id"] for q in r.json()] == [str(claim.id)]
    r = await api.get(f"/api/v1/moderation/claims/{claim.id}", headers=moderator)
    assert r.json()["suggested_target_confirmed"] is True


async def _ai_models_learned(api, moderator):
    """claim_type v1 from the seed files, v2 after moderators' labels + taught examples."""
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
    for name in ("accusation", "help_intent"):  # every model has a first version
        r = await api.get(f"/api/v1/ai/admin/models/{name}/versions", headers=moderator)
        assert len(r.json()) == 1, (name, r.text)


async def _watcher_only_planned_alert(api, moderator, session, seeded):
    """Claims are filed at realistic times: the only alert is the planned claim spike
    on Electro Bizerte (3 buyers in the last day); ColisExpress has no spike."""
    r = await api.get("/api/v1/ai/admin/watcher", headers=moderator)
    assert r.status_code == 200, r.text
    alerts = r.json()["items"]
    assert [a["kind"] for a in alerts] == ["claim_spike"], alerts
    assert alerts[0]["subject_id"] == str(seeded.electro.target_cluster_id)
    assert alerts[0]["detail"]["claims_24h"] == 3
    handle = ELECTRO.rstrip("/").rsplit("/", 1)[-1]
    assert handle in (alerts[0]["detail"]["target"] or ""), alerts[0]["detail"]
    # Filing times are spread: not every claim at the seed's moment.
    times = set(await session.scalars(select(Claim.created_at)))
    assert len(times) == await session.scalar(select(func.count(Claim.id)))
    # Running it again (as the admin does on stage) finds the same thing only.
    r = await api.post("/api/v1/ai/admin/watcher/run", headers=moderator)
    assert r.status_code == 200, r.text
    assert r.json()["raised"] == 0 and r.json()["findings"] == 1
    r = await api.get("/api/v1/ai/admin/watcher", headers=moderator)
    assert [a["id"] for a in r.json()["items"]] == [alerts[0]["id"]]


async def _store_setup_states(session, seeded):
    """/setup (demo step 15): one store per stage of the new-store page."""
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
