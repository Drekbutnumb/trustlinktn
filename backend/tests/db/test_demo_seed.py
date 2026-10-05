"""The demo seed builds the world docs/demo-script.md promises (checked through the API).

Runs Seeder.run on the test DB (not main(), which wipes the dev DB).
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.demo.market import DEMO_PRODUCTS, DEMO_SHARES, DEMO_TALK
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
from app.models.stores import StoreDetails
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
    await _public_disputes_in_each_state(api, seeder)
    await _market_world(api, signup, session, seeder)
    await _market_orders(api, signup, session, seeder)
    await _conversations(api, signup, session, seeder)
    await _store_page(api, signup, session, seeder)
    await _profiles(api, signup, session, seeder)
    await _account_settings(api, signup, seeder)
    await _notification_choices_and_addresses(api, signup, seeder)
    await _saved_alerts(api, signup, session, seeder)
    await _store_settings(api, signup, session, seeder)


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
    assert sum(c["post_count"] for c in communities) == len(DEMO_POSTS) + len(DEMO_SHARES)

    latest, hot = await _feed(api, "latest"), await _feed(api, "hot")
    top = await _feed(api, "top")
    ids = [p["id"] for p in latest]
    assert len(ids) == len(DEMO_POSTS) + len(DEMO_SHARES) and sorted(ids) == sorted(
        p["id"] for p in hot
    )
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
    # The final review also has the "Non vérifié" claim (scene_public_disputes).
    states = {q["claim"]["id"]: q["claim"]["public_state"] for q in r.json()}
    assert states == {str(claim.id): "final_review", str(seeded.unverified.id): "unverified"}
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


# ---------- public disputes (section 2, demo step 19) ----------


async def _public_disputes_in_each_state(api, seeded):
    """The public feed shows the three public states, stores and delivery companies only,
    the buyer anonymous, files only as masked copies a moderator checked."""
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
    # Lookup-only claims never get a case number (buyers, phone numbers, agents).
    assert all(c.case_number is None for c in seeded.refused_claims)
    # Chic's settled dispute: masked copies, one with the buyer's card number boxed.
    thread = (await api.get(f"/api/v1/public/disputes/{seeded.c5.case_number}")).json()
    assert thread["status"] == "resolved_by_agreement" and thread["claimant"]["kind"] == "buyer"
    masked = [f for f in thread["files"] if f["status"] == "masked"]
    assert len(masked) == len(thread["files"]) == 4
    r = await api.get(masked[-1]["url"])
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    # The "Non vérifié" files wait for a moderator's masking.
    thread = (await api.get(f"/api/v1/public/disputes/{seeded.unverified.case_number}")).json()
    assert {f["status"] for f in thread["files"]} == {"awaiting_masking"}
    company = await api.get("/api/v1/public/companies/colisexpress/disputes")
    assert [d["claimant"]["kind"] for d in company.json()["items"]] == ["store", "store"]


async def _market_world(api, signup, session, seeded):
    """The Marché (build map section 6): products of open stores, a flagged store answer, a waiting
    list, products shared in the category communities."""
    from app.models.catalogue import Product

    r = await api.get("/api/v1/market/products", params={"limit": 60})
    assert r.status_code == 200, r.text
    cards = {c["name"]: c for c in r.json()["items"]}
    waiting = [p for p in DEMO_PRODUCTS if p.status != "published"]
    assert len(cards) == len(DEMO_PRODUCTS) - len(waiting) and r.json()["next_cursor"] is None
    assert 14 <= len(DEMO_PRODUCTS) <= 18
    assert not {p.name for p in waiting} & set(cards)  # a sensitive product waits for a moderator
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
        "xl": False,  # the beige XL is sold out
    }
    assert cards["Panier en osier, petit modèle"]["sold_out"] is True
    assert cards["Sac cuir camel, anses réglables"]["promo_price"] == "95.000"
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
    # The threads: a question answered by the store, and the store that asks to be paid first.
    thread = (await api.get(f"/api/v1/market/products/{robe['id']}/comments")).json()
    assert thread["counts"]["all"] == 4 and thread["counts"]["questions"] == 2
    answered = next(c for c in thread["items"] if c["replies"])
    assert answered["replies"][0]["author"]["kind"] == "store"
    assert answered["replies"][0]["author"]["display_name"] == "Chic Store"
    veste = cards["Veste en jean, coupe large"]
    thread = (await api.get(f"/api/v1/market/products/{veste['id']}/comments")).json()
    reply = thread["items"][0]["replies"][0]
    assert reply["author"]["display_name"] == "Mode Sfax" and reply["warning"] == "pay_first"
    # A reader waits for the sold-out basket; its store sees one, never who.
    promo, _ = await signup("94 800 900")
    r = await api.get(
        f"/api/v1/me/store/products/{cards['Panier en osier, petit modèle']['id']}/alerts",
        headers=promo,
    )
    assert r.status_code == 200 and r.json()["total"] == 1
    # Products shared in the category communities (big card, and the store's own as a mini card).
    r = await api.get("/api/v1/communities/fashion")
    assert r.json()["product_category_code"] == "fashion"
    feed = (await api.get("/api/v1/feed", params={"community": "fashion", "tab": "latest"})).json()
    shared = [p for p in feed["items"] if p["kind"] == "shared_product"]
    assert sorted(p["shared_product"]["shape"] for p in shared) == ["big", "mini"]
    assert {p["author"]["kind"] for p in shared} == {"user", "store"}
    assert all(p["shared_product"]["card"] for p in shared)
    assert len(DEMO_TALK) >= 5 and len(DEMO_SHARES) == 3


async def _market_orders(api, signup, session, seeder):
    """The Marché orders (section 7a): every state, for the buyers and for the stores, with real
    past dates, the stock taken, a basket in two stores, the contact and the record logged."""
    from app.demo.market_orders import DEMO_ORDERS
    from app.models.catalogue import Product, ProductVariant
    from app.models.commerce import BasketLine, Order, OrderContactView, OrderEvent
    from app.models.system import Setting

    # these accounts signed in already in this test: the sign-in limits are tested elsewhere
    session.add(Setting(key="otp_per_phone_10min", value=100))
    session.add(Setting(key="otp_per_ip_hour", value=1000))
    await session.commit()
    orders = {
        o.confirm_token.removeprefix("demo-"): o
        for o in await session.scalars(select(Order).where(Order.source == "market"))
    }
    assert set(orders) == {spec.key for spec in DEMO_ORDERS}
    expected = {s.key: (s.steps[-1][0] if s.steps else "pending_confirmation") for s in DEMO_ORDERS}
    assert {k: o.status for k, o in orders.items()} == expected
    assert {"delivered", "pending_confirmation", "declined", "not_picked_up"} <= set(
        expected.values()
    )
    assert any(label.startswith("Step 21") for label, _ in seeder.cheat)

    # real past dates: the steps of the received order are days apart, in order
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
        "delivered",  # the buyer's "received"
    ]
    assert datetime.now(UTC) - events[0].created_at > timedelta(days=8)
    assert events[3].created_at - events[2].created_at > timedelta(days=1)
    received = orders["amira_received"]
    assert received.buyer_received_at and received.outcome_shown_at
    assert received.as_pictured is True and received.store_went_well is True
    assert received.access_until and received.tracking_number == "AR72031"

    # the stock is taken by the orders still holding it and given back by the others
    stock = {}
    for variant, product in await session.execute(
        select(ProductVariant, Product).join(Product, Product.id == ProductVariant.product_id)
    ):
        stock[(product.name, tuple(sorted((variant.options or {}).items())))] = variant.stock
    assert stock[("Eau de parfum Jasmin", (("free", "50 ml"),))] == 7  # Amira's placed order
    assert stock[("Crème visage à la figue de barbarie", ())] == 14 - 2  # her pickup; one came back
    assert stock[("Table basse en hêtre, plateau rond", (("finish", "natural"),))] == 2
    assert stock[("Étagère murale en chêne", (("format", "standard"),))] == 2  # returned: back
    assert stock[("Samsung Galaxy A54, 128 Go", (("colour", "black"), ("storage", "128")))] == 3
    assert stock[("Jupe plissée noire", (("size_clothes", "m"),))] == 5  # cancelled: back

    # Amira's basket: two lines in two stores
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

    # each store sees its own orders, in the tabs that tell it what to do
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
    assert str(orders["amira_received"].id) not in todo  # another store's order is not here
    rayhana, _ = await signup("99 610 110")
    page = await tab(rayhana, "to_do")
    assert {i["id"]: i["next_action"] for i in page["items"]} == {
        str(orders["amira_placed"].id): "confirm",
        str(orders["amira_pickup"].id): "hand_over",
    }
    assert page["counts"] == {"all": 3, "to_do": 2, "on_the_way": 0, "done": 1}
    tech, _ = await signup("55 630 130")
    page = await tab(tech, "on_the_way")
    assert set(by_id(page)) == {str(orders["youssef_delivered"].id)}  # waits for the buyer
    assert Decimal(page["to_collect"]) > 0
    promo, _ = await signup("94 800 900")
    page = await tab(promo, "to_do")
    assert [i["next_action"] for i in page["items"]] == ["answer_how_it_went"]

    # the contact: closed before the store confirms, open for the confirmed pickup, logged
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
    # ...and the buyer sees who looked (her order page)
    amira, _ = await signup("22 510 101")
    seen = await api.get(f"/api/v1/me/orders/{pickup.id}", headers=amira)
    assert seen.status_code == 200, seen.text
    assert [v["field"] for v in seen.json()["contact_views"]] == ["phone"]

    # the buyer's record, read inside a confirmed order: facts only, with the contest counted
    detail = (await api.get(f"{base}/{orders['youssef_not_picked_up'].id}", headers=rayhana)).json()
    assert detail["contact_open"] is True
    assert detail["buyer_record"] == {
        "orders_received": 1,  # his Chic order of the order book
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
    # the stores of the placed orders are told, the bell shows it unread
    unread = await session.scalar(
        select(func.count(Notification.id)).where(
            Notification.kind == "order.placed", Notification.read_at.is_(None)
        )
    )
    assert unread == 2  # the two orders placed less than a day ago


async def _conversations(api, signup, session, seeder):
    """The Messages page (section 7b): Amira's order at Chic Store with its steps inside, the
    questions, Mode Sfax asking to be paid first, a closed conversation, the unread and "à répondre"
    counts, and the reply time Chic Store shows."""
    from app.demo.conversations import TALKS
    from app.models.messaging import Conversation

    assert any(label.startswith("Step 22") for label, _ in seeder.cheat)
    assert await session.scalar(select(func.count()).select_from(Conversation)) == len(TALKS)
    base = "/api/v1/me/conversations"

    async def listing(headers, **params):
        r = await api.get(base, params=params, headers=headers)
        assert r.status_code == 200, r.text
        return r.json()

    # Amira: an order conversation (one unread: the photo of her parcel) and two answered questions
    amira, _ = await signup("22 510 101")
    page = await listing(amira)
    assert page["counts"] == {"all": 3, "orders": 1, "questions": 2, "unread": 1, "todo": 0}
    [order_row] = (await listing(amira, filter="orders"))["items"]
    assert order_row["other"]["name"] == "Chic Store" and order_row["unread"] == 1
    assert order_row["about"]["order"]["status"] == "confirmed"
    stream = (await api.get(f"{base}/{order_row['id']}", headers=amira)).json()
    shape = [i["body"][:20] if i["type"] == "message" else i["status"] for i in stream["items"]]
    assert shape == [
        "pending_confirmation",  # the order's own steps sit between the messages
        "Bonjour, vous pouvez",
        "confirmed",
        "Bonjour Amira, c'est",
        "Votre sac part demai",
    ]
    first, last = stream["items"][1], stream["items"][4]
    assert first["masked"] is True and "22 510 101" not in first["body"]  # her number, masked
    assert last["photo"]["url"].startswith("http") and last["mine"] is False
    head = stream["conversation"]
    assert head["order"]["lines"][0]["name"].startswith("Sac cuir") and head["can_write"] is True
    assert head["store_facts"]["reply_hours"] == 1.85  # Chic's answered questions of the week
    # the Derja answer is there to translate
    derja = [r for r in page["items"] if "Dar Rayhana" in (r["other"]["name"] or "")]
    assert "nab3thouh" in derja[0]["last"]["text"]
    assert (await api.get("/api/v1/me/counters", headers=amira)).json()["messages_unread"] == 1

    # chic_owner: five conversations, one to answer (Salma's question, anonymous), the order's buyer
    chic, _ = await signup("98 100 200")
    page = await listing(chic)
    assert page["counts"] == {"all": 5, "orders": 1, "questions": 4, "unread": 1, "todo": 1}
    [todo] = (await listing(chic, filter="todo"))["items"]
    assert todo["to_answer"] is True and todo["other"]["name"] is None  # a question: anonymous
    assert todo["about"]["product"]["name"].startswith("Robe lin")
    mine = (await listing(chic, filter="orders"))["items"][0]
    assert mine["other"]["kind"] == "buyer" and mine["other"]["name"] == "amira"
    head = (await api.get(f"{base}/{mine['id']}", headers=chic)).json()["conversation"]
    assert head["buyer_record"] is not None  # a confirmed order: the buyer's record, logged
    assert [r["title"] for r in head["ready_replies"]][:2] == ["Disponible", "Délai d'envoi"]
    assert "{pseudo}" in head["ready_replies"][3]["body"]  # the variables stay raw

    # Mode Sfax asks to be paid first: flagged, never blocked; the buyer's page carries the flag
    youssef, _ = await signup("23 510 102")
    [row] = (await listing(youssef))["items"]
    flagged = (await api.get(f"{base}/{row['id']}", headers=youssef)).json()["items"]
    assert [i["pay_first"] for i in flagged] == [False, True] and row["unread"] == 1

    # an order finished 8 days ago: closed, readable, nobody can write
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
    """Section 8a: the buyer profiles and Amira's record, and the stores that looked at her."""
    # Amira: a line, a tint and both switches on; a visitor sees her number of finished orders.
    r = await api.get("/api/v1/public/profiles/amira")
    assert r.status_code == 200, r.text
    amira_page = r.json()
    assert (
        amira_page["bio"].startswith("Je cherche de la déco") and amira_page["tint_code"] == "ocean"
    )
    assert amira_page["shown"]["finished_orders"] == 2  # as many as her record says
    assert amira_page["shown"]["governorate"]["code"] == "tunis"
    assert amira_page["record"] is None and amira_page["viewer"]["record_visible"] is False
    # Youssef: both switches off, so only the public part shows.
    youssef = (await api.get("/api/v1/public/profiles/youssef")).json()
    assert (
        youssef["tint_code"] == "terracotta" and youssef["bio"] == "Électronique et montres. Sfax."
    )
    assert youssef["shown"] == {"finished_orders": None, "governorate": None}
    # A store's nickname is its page.
    chic = (await api.get("/api/v1/public/profiles/chic.shop")).json()
    assert chic["kind"] == "store" and chic["slug"]
    assert (await api.get("/api/v1/public/profiles/nobody.at.all")).status_code == 404

    # Her record: the demo orders of Amira at every store (the order book ones too), facts only.
    amira, _ = await signup("22 510 101")
    rec = (await api.get("/api/v1/me/record", headers=amira)).json()
    orders = rec["orders"]
    assert orders["placed"] == 7 and orders["confirmed"] == 6 and orders["in_progress"] == 3
    assert orders["finished"] == 2 == orders["received"] == amira_page["shown"]["finished_orders"]
    assert orders["returned_or_refused"] == 1 and orders["said_received_median_hours"] == 10.0
    assert rec["how_it_went"] == {"good": 1, "problem": 0}
    assert rec["reports"] == {"reviewed": 0, "stores": 0, "answered": 0}

    # Qui a regardé: the five seeded lines (the tests above may have logged newer ones).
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
    # The order book of Chic Store and Mode Sfax logged a buyer check of her number each.
    checks = {i["store"]["name"] for i in page["items"] if i["why"] == "buyer_report"}
    assert {"Chic Store", "Mode Sfax", "Tech Monastir"} <= checks

    # A store reads her record inside her confirmed order: watermarked, and it is logged for her.
    chic_owner, _ = await signup("98 100 200")
    order_id = next(v for k, v in seeder.cheat if k.startswith("Step 21: Amira's order Chic has"))
    r = await api.get(f"/api/v1/public/profiles/amira?order_id={order_id}", headers=chic_owner)
    body = r.json()
    assert body["viewer"]["record_visible"] is True and body["order"]["id"] == order_id
    assert body["watermark"].startswith("VU PAR CHIC STORE · ")
    assert body["record"]["orders"] == orders
    assert any(k.startswith("Step 25") for k, _ in seeder.cheat)


async def _store_page(api, signup, session, seeder):
    """Section 8a, the store page: every verified store has a short name, Chic Store's page carries
    its pins, its own block order and its facts record, and a follower asked to hear of new
    products."""
    from app.models.ownership import OwnershipPeriod
    from app.models.stores import StoreDetails

    # Every verified store of the demo has a short name.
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
    assert show["new"] and show["latest_posts"]  # its products and its posts
    assert len(page["delivery"]["governorates"]) == 24
    # The facts record is the lookup's evidence state and the same orders and ratings; no score.
    facts = page["facts"]
    chic = await _store(api, CHIC)
    assert facts["evidence_state"] == chic["claims_by_buyers"]["tier"] == "resolved"
    assert facts["ratings"]["count"] == chic["commerce"]["ratings"]["count"] == 4
    assert facts["orders"]["finished_total"] >= 1 and facts["record_number"].startswith("TL-")
    assert "score" not in str(page).lower().replace("trust_card", "")

    # Amira follows it and asked to hear of new products; she has orders there, private to her.
    amira, _ = await signup("22 510 101")
    mine = (await api.get("/api/v1/public/stores/chic-store", headers=amira)).json()["viewer"]
    assert mine["follows"] is True and mine["notify_products"] is True
    assert mine["is_owner"] is False and mine["you_and_store"]["orders"]["count"] >= 1
    # The owner sees the same page as the owner.
    chic_owner, _ = await signup("98 100 200")
    owner = (await api.get("/api/v1/public/stores/chic-store", headers=chic_owner)).json()
    assert owner["viewer"]["is_owner"] is True and owner["facts"] == facts

    # Inside the store, its reviews (verified purchases only) and the link by profile id.
    listing = (await api.get("/api/v1/public/stores/chic-store/products?q=lin")).json()
    assert {"Robe lin beige, coupe droite", "Chemise en lin blanc"} <= {
        c["name"] for c in listing["items"]
    }
    reviews = (await api.get("/api/v1/public/stores/chic-store/reviews")).json()
    assert len(reviews["items"]) == 4 and all(i["verified_purchase"] for i in reviews["items"])
    r = await api.get(f"/api/v1/public/stores/by-profile/{page['profile_id']}")
    assert r.json() == {"slug": "chic-store"}
    assert (await api.get("/api/v1/public/stores/mode-sfax/disputes")).status_code == 200
    assert (await api.get("/api/v1/me/store/post-targets", headers=chic_owner)).status_code == 200
    assert any(k.startswith("Step 24") for k, _ in seeder.cheat)


async def _account_settings(api, signup, seeder):
    """Section 8b, ACC-3 / ACC-6: Amira's settings read "compte protégé 3 sur 4" (the e-mail waits),
    and her two seeded devices are listed next to the one this test signs in from."""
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
    # (the earlier steps of this test signed Amira in without a device: those rows are nameless)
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
    assert now - datetime.fromisoformat(laptop["first_seen"]) > timedelta(days=39)  # the older one

    # Signing the old laptop out works on the seeded rows (its token rotated once: one sign-in).
    r = await api.delete(f"/api/v1/me/sessions/{laptop['id']}", headers=amira)
    assert r.status_code == 204
    left = (await api.get("/api/v1/me/sessions", headers=amira)).json()["items"]
    assert len(left) == len(out["items"]) - 1
    assert any(k.startswith("Step 26") for k, _ in seeder.cheat)


async def _notification_choices_and_addresses(api, signup, seeder):
    """Section 8b, ACC-4 / ACC-5: Amira's quiet hours and her switched-off group, her two saved
    addresses and her default word; a store reads its own eight groups."""
    amira, _ = await signup("22 510 101")
    n = (await api.get("/api/v1/me/notification-settings", headers=amira)).json()
    assert n["audience"] == "buyer" and n["quiet_hours"] == {"start": 22, "end": 7}
    assert {c["code"]: c["available"] for c in n["channels"]} == {
        "app": True,
        "whatsapp": True,
        "email": False,  # her address waits for its confirmation
    }
    by = {g["code"]: g for g in n["groups"]}
    assert (by["follow"]["app"], by["follow"]["whatsapp"], by["follow"]["email"]) == (False,) * 3
    assert by["disputes"]["app"] is True and by["disputes"]["locked"] == ["app"]
    assert by["orders"]["whatsapp"] is True  # the drawn default

    a = (await api.get("/api/v1/me/addresses", headers=amira)).json()
    assert [(i["label"], i["governorate"]["code"], i["is_default"]) for i in a["items"]] == [
        ("Maison", "sfax", True),
        ("Travail", "tunis", False),
    ]
    home = a["items"][0]
    assert home["phone2"] == "+21650555010" and home["recipient"] == "Amira B."
    assert a["default_note"] == "Appeler avant"

    chic_owner, _ = await signup("98 100 200")
    store = (await api.get("/api/v1/me/notification-settings", headers=chic_owner)).json()
    assert store["audience"] == "store" and len(store["groups"]) == 8
    assert sum(k.startswith("Step 27") for k, _ in seeder.cheat) >= 3


async def _saved_alerts(api, signup, session, seeder):
    """Section 8c, SAV-3 / SAV-4: Amira's saved searches ("robe lin" has two new results), Chic
    Store's "Prix à suivre" (the jeans went down) and its week's saves (counts only); the price
    alert of the jeans waits in the outbox, written once."""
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
    assert jean["nearest_own"] is not None  # a product of Chic's own in the same category

    r = await api.get("/api/v1/me/store/saves-week", headers=chic)
    assert r.status_code == 200, r.text
    week = r.json()
    by_name = {p["name"]: p["saves"] for p in week["by_product"]}
    assert by_name["Robe lin beige, coupe droite"] >= 3 and by_name["Chemise en lin blanc"] == 1
    assert week["saves"] == sum(by_name.values())  # Karim's save of the shirt is 9 days old

    # Chic Store's price alert on the jeans: one row for that drop, never a second one.
    rows = list(
        await session.scalars(select(OutboxJob).where(OutboxJob.job_type == "saved.price_drop"))
    )
    mine = [r for r in rows if r.payload["user_id"] == str(chic_id)]
    assert [r.payload["price_now"] for r in mine] == ["95.000"]
    assert (await run_saved_alerts(session))["price_drops"] == 0
    assert sum(k.startswith("Step 29") for k, _ in seeder.cheat) >= 4


async def _store_settings(api, signup, session, seeder):
    """Step 31: no demo store is paused or closed (the end-to-end orders are placed with them); the
    morning summary ran once, so the stores with something waiting have it in the bell."""
    states = set(await session.scalars(select(StoreDetails.status)))
    assert states <= {"open", "in_preparation"}
    rows = list(
        await session.scalars(
            select(Notification).where(Notification.kind == "store.daily_summary")
        )
    )
    assert rows
    numbers = ("orders_to_confirm", "questions_unanswered", "low_stock")
    for row in rows:
        assert set(row.payload) == {"profile_id", "date", *numbers}  # ids and numbers only
        assert any(row.payload[k] > 0 for k in numbers)  # only when something waits
    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/settings", headers=chic)
    assert r.status_code == 200, r.text
    settings = r.json()
    assert settings["status"] == "open" and settings["slug"] == "chic-store"
    assert settings["public_questions"] is True and settings["daily_summary"] is True
    assert sum(k.startswith("Step 31") for k, _ in seeder.cheat) >= 4
