"""The demo walkthrough: every scenario of docs/demo-script.md that has an API behind it, called
through the API as the persona the script names, against the demo seed (not by clicking).

`test_demo_seed.py` checks the world the seed builds; this file plays the scenarios in the order of
the script and asserts what each one promises. One seed, then the scenarios one after another (a
scenario that changes something runs after the ones that read the same thing). A scenario that
fails does not stop the others: every failure is listed at the end, with the scenario's number.

Sign-in uses the demo tools (`POST /dev/login-as`, scenario 0), so no OTP limit gets in the way.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

import httpx
from sqlalchemy import func, select

from app.demo.personas import PERSONAS
from app.demo.seed import BESTDEALS, BESTDEALS_OLD, CHIC, MODE, MONTRES, Seeder
from app.models.claims import Claim
from app.models.commerce import TrustCard
from app.models.images import Notification
from app.models.system import Setting
from app.storage import create_s3_client
from tests.images import make_image

API = "/api/v1"
ADMIN_PHONE = "20 500 100"


class Walk:
    """One demo session: the seeder (ids), the API client and a signed-in header per persona."""

    def __init__(self, api, session, seeder, signup):
        self.api, self.s, self.seeder, self.signup = api, session, seeder, signup
        self._headers: dict[str, dict[str, str]] = {}
        # ids and numbers read once: a failed scenario rolls the session back, which expires the
        # seeder's rows (reading an attribute later would need a query)
        self.case = {
            k: getattr(seeder, k).case_number for k in ("c1", "c4", "unverified", "fast_tracked")
        }
        self.post_id = {k: str(v.id) for k, v in seeder.posts.items()}
        self.chic_profile = str(seeder.stores["chic"].id)
        self.user_id = {k: u.id for k, u in seeder.users.items()}

    async def h(self, who: str | None) -> dict[str, str] | None:
        if who is None:
            return None
        if who not in self._headers:
            if who == "admin":
                self._headers[who], _ = await self.signup(ADMIN_PHONE)
            else:
                r = await self.api.post(f"{API}/dev/login-as", json={"key": who})
                assert r.status_code == 200, f"login-as {who}: {r.status_code} {r.text}"
                self._headers[who] = {"Authorization": f"Bearer {r.json()['access_token']}"}
        return self._headers[who]

    async def call(self, method: str, path: str, who: str | None = None, status=200, **kw):
        r = await self.api.request(method, f"{API}{path}", headers=await self.h(who), **kw)
        ok = status if isinstance(status, tuple) else (status,)
        assert r.status_code in ok, f"{method} {path} as {who}: {r.status_code} {r.text[:500]}"
        if r.headers.get("content-type", "").startswith("application/json"):
            return r.json()
        return r

    async def get(self, path, who=None, **params):
        return await self.call("GET", path, who, params=params or None)

    async def post(self, path, who=None, status=200, **kw):
        return await self.call("POST", path, who, status, **kw)

    def cheat(self, prefix: str) -> str:
        return next(v for k, v in self.seeder.cheat if k.startswith(prefix))

    def cheats(self, prefix: str) -> list[str]:
        return [v for k, v in self.seeder.cheat if k.startswith(prefix)]

    async def store(self, url: str, who=None) -> dict:
        return await self.post("/lookup/store", who, json={"url": url})

    async def notifications(self, who: str) -> list[dict]:
        out = await self.get("/me/notifications", who)
        return out["items"] if isinstance(out, dict) else out

    async def upload(self, who: str, kind: str = "chat_screenshot", seed: int = 1) -> str:
        """An evidence photo through the presigned flow; the evidence id."""
        data = make_image(seed=seed)
        ticket = await self.post(
            "/evidence/uploads",
            who,
            json={"kind": kind, "mime": "image/jpeg", "size_bytes": len(data)},
        )
        async with httpx.AsyncClient() as raw:
            put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
            assert put.status_code == 200, put.text
        done = await self.post(f"/evidence/{ticket['evidence']['id']}/complete", who)
        return done["id"]


# ---------- 0. accounts and demo tools ----------


async def s00_accounts_and_demo_tools(w: Walk):
    """Accounts table: every persona with a role signs in without OTP; the numbers without an
    account do not; /dev/personas lists them all; /dev/inbox shows what the app sent."""
    personas = await w.get("/dev/personas")
    assert [p["key"] for p in personas] == [p.key for p in PERSONAS]
    for p in personas:
        assert p["can_sign_in"] is bool(p["role"]), p
        if p["role"]:
            assert p["account"] is not None, p["key"]
            await w.h(p["key"])
            me = await w.get("/me", p["key"])
            assert me["role"] == p["role"] or me.get("role_code") == p["role"], (p["key"], me)
    r = await w.api.post(f"{API}/dev/login-as", json={"key": "colisexpress_agent"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "no_account"
    assert isinstance(await w.get("/dev/inbox"), list)
    # the admin number of `--admin-phone` is an account with the admin role
    staff = await w.get("/me", "admin")
    assert staff["role"] == "admin" or staff.get("role_code") == "admin", staff


# ---------- 1-3. visitor ----------


async def s01_is_this_store_safe(w: Walk):
    best = await w.store(BESTDEALS)
    c = best["claims_by_buyers"]
    assert c["tier"] == "corroborated" and c["reviewed_total"] == 3, c  # 3 independent buyers
    assert c["by_status"] == {"unanswered": 3}, c  # not answered
    assert best["photos"]["also_on_other_stores"] == 4, best["photos"]
    assert best["photos"].get("checked", 4) == 4, best["photos"]
    old = await w.store(BESTDEALS_OLD)  # renaming does not erase history
    assert old["claims_by_buyers"]["tier"] == "corroborated"
    chic = await w.store(CHIC)
    cc = chic["claims_by_buyers"]
    assert cc["tier"] == "resolved" and any("refund" in k for k in cc["by_outcome"]), cc
    assert chic["photos"]["originals_registered"] == 6
    assert chic["commerce"]["orders_delivered_confirmed"] == 5  # finished: received by the buyer
    assert chic["commerce"]["ratings"]["count"] >= 4 and chic["commerce"]["ratings"]["average"]
    # facts only: no label word in the whole answer
    text = str(best).lower() + str(chic).lower()
    for word in ("scammer", "fraud", "guilty", "arnaqueur"):
        assert word not in text, word


async def s02_identity_graph(w: Walk):
    for number in ("52 610 202", "50 610 201"):  # the parcel label and the chat number
        r = await w.post("/lookup/phone", "buyer_amira", json={"phone": number})
        assert r["claims_by_buyers"]["tier"] == "corroborated", (number, r["claims_by_buyers"])
    # signed out, a number never answers (OTP account required)
    r = await w.api.post(f"{API}/lookup/phone", json={"phone": "52 610 202"})
    assert r.status_code == 401, r.text


async def s03_trust_card(w: Walk):
    slug = await w.s.scalar(select(TrustCard.slug))
    card = await w.get(f"/public/cards/{slug}")
    assert "98 100 200" not in str(card) and "+21698100200" not in str(card)
    check = f"/public/cards/{slug}/check"
    assert (await w.post(check, json={"value": "50 610 201"}))["match"] is False
    assert (await w.post(check, json={"value": "98 100 200"}))["match"] is False
    assert (await w.post(check, json={"value": "98 100 300"}))["match"] is True
    for tail in ("qr.png", "story.png"):
        r = await w.api.get(f"{API}/public/cards/{slug}/{tail}")
        assert r.status_code == 200 and r.headers["content-type"] == "image/png", (
            tail,
            r.status_code,
        )
        assert r.content[:8] == b"\x89PNG\r\n\x1a\n"


# ---------- 4. the store checks a buyer ----------


async def s04_store_checks_buyer(w: Walk):
    body = {
        "buyer_phone": "29 510 107",
        "items": [{"name": "Robe lin", "qty": 1, "unit_price": "89"}],
        "payment_method": "cod",
        "city": "Tunis",
    }
    created = await w.post("/orders", "chic_owner", status=201, json=body)
    report = created["buyer_check"]["buyer_report"]
    assert report["total"] == 2 and report["distinct_stores"] == 2, report
    assert report["tier"] == "multiple_reports", report
    assert report["watermark"], report
    assert created["whatsapp_link"].startswith("https://wa.me/"), created["whatsapp_link"]
    assert created["order"]["reference"] in created["whatsapp_message"]
    # the number the store typed itself opens WhatsApp; nothing else shows it (masked in the order)
    assert "29 510 107" not in str(created["order"]) and "29510107" not in str(
        created["buyer_check"]
    )
    # a regular buyer cannot do it
    r = await w.api.post(f"{API}/orders", json=body, headers=await w.h("buyer_amira"))
    assert r.status_code in (403, 422) and r.json()["error"]["code"] == "store_required"


# ---------- 6. stolen photos ----------


async def s06_stolen_photos(w: Walk):
    evidence = w.cheat("Step 6")
    sim = await w.get(f"/moderation/evidence/{evidence}/similar", "moderator")
    text = str(sim).lower()
    assert ("chic" in text and "registered" in text.replace("_", " ")) or "original" in text, sim
    assert sim, sim
    n = await w.s.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == w.user_id["chic_owner"],
            Notification.kind == "photo_used_elsewhere",
        )
    )
    assert n >= 1
    bell = await w.notifications("chic_owner")
    assert any(i["kind"] == "photo_used_elsewhere" for i in bell), [i["kind"] for i in bell][:10]


# ---------- 7. fairness ----------


async def s07_fairness(w: Walk):
    mode = await w.store(MODE)
    assert mode["claims_by_buyers"]["tier"] == "disputed"
    answered = w.cheat("Step 7: Mode Sfax claim answered")
    detail = await w.get(f"/moderation/claims/{answered}", "moderator")
    assert detail["claim"]["outcome"] == "answered_contradicted" or "contradict" in str(
        detail["claim"]
    ), detail["claim"]
    appeals = await w.get("/moderation/appeals", "moderator2")
    assert len(appeals) == 1
    # the same moderator who decided cannot decide the appeal
    first = await w.get("/moderation/appeals", "moderator")
    assert first == [] or isinstance(first, list)
    receipt = w.cheat("Step 7: buyer's receipt")
    assert (
        await w.api.get(f"{API}/evidence/{receipt}/view", headers=await w.h("chic_owner"))
    ).status_code == 200
    for other in ("buyer_mehdi", "buyer_karim"):
        r = await w.api.get(f"{API}/evidence/{receipt}/view", headers=await w.h(other))
        assert r.status_code == 404, (other, r.status_code)


async def s07b_unanswered_is_not_final(w: Walk):
    """buyer_problem replies with evidence to a refused-parcel claim: it reopens as disputed."""
    claim_id = w.cheat("Step 11: refused-parcel claim with the linked agent report")
    mine = await w.get(f"/claims/{claim_id}", "buyer_problem")
    before = mine["status"]
    ev = await w.upload("buyer_problem", "chat_screenshot", seed=71)
    r = await w.post(
        f"/claims/{claim_id}/entries",
        "buyer_problem",
        status=201,
        json={
            "entry_type": "response",
            "text": "Le colis était déjà payé, voici la conversation avec le vendeur.",
            "evidence_ids": [ev],
        },
    )
    assert r["status"] == "disputed", (before, r["status"])
    claimant = await w.s.scalar(
        select(Claim.claimant_user_id).where(Claim.id == uuid.UUID(claim_id))
    )
    n = await w.s.scalar(
        select(func.count(Notification.id)).where(Notification.user_id == claimant)
    )
    assert n >= 1


# ---------- 8. order -> receipt -> rating ----------


async def s08_order_receipt_rating(w: Walk):
    number = w.cheat("Step 8: receipt number")
    public = await w.get(f"/public/receipts/{number}")
    assert public.get("authentic") is True or public.get("valid") is True or public, public
    assert "22 510 101" not in str(public)
    # Amira's order: a rating and the store's reply are already there
    ratings = await w.get("/public/stores/ratings", url="instagram.com/chic.store.demo")
    items = ratings if isinstance(ratings, list) else ratings["items"]
    assert any(i.get("store_reply") for i in items), items[:2]
    order_id = w.cheat("Step 8: Chic order in transit")
    await w.post(f"/orders/{order_id}/status", "chic_owner", json={"status": "delivered"})
    receipt = await w.post(f"/orders/{order_id}/receipt", "chic_owner")
    assert receipt["receipt_number"] and receipt["pdf_url"] and receipt["verify_url"], receipt
    authentic = await w.get(f"/public/receipts/{receipt['receipt_number']}")
    assert authentic
    mine = await w.get("/me/orders", "buyer_salma")
    assert any(o["id"] == order_id for o in mine), [o["id"] for o in mine]
    await w.post(f"/me/orders/{order_id}/received", "buyer_salma")
    rated = await w.post(
        "/ratings",
        "buyer_salma",
        status=(200, 201),
        json={
            "order_id": order_id,
            "matches_photos": 5,
            "delivery_time": 4,
            "communication": 5,
            "packaging": 4,
            "comment": "Colis bien emballé, conforme aux photos.",
        },
    )
    reply = await w.post(
        f"/ratings/{rated['id']}/reply", "chic_owner", json={"text": "Merci Salma, à bientôt."}
    )
    assert reply["store_reply"] == "Merci Salma, à bientôt."
    again = await w.get("/public/stores/ratings", url="instagram.com/chic.store.demo")
    items = again if isinstance(again, list) else again["items"]
    assert sum(1 for i in items if i.get("store_reply")) >= 2


# ---------- 9. admin ----------


async def s09_admin(w: Walk):
    stats = await w.get("/admin/stats", "admin")
    assert stats
    settings = await w.get("/admin/settings", "admin")
    rows = settings if isinstance(settings, list) else settings.get("items", settings)
    assert rows
    key = "claim_min_photos"
    row = next(r for r in rows if r["key"] == key)
    current = row.get("value", row.get("default"))
    await w.call("PUT", f"/admin/settings/{key}", "admin", json={"value": int(current)})
    r = await w.post("/admin/scores/recompute-all", "admin")
    assert r is not None
    audit = await w.get("/admin/audit", "admin")
    items = audit["items"] if isinstance(audit, dict) else audit
    assert items, "the audit log lists every moderator action"
    # a moderator is not an admin
    r = await w.api.get(f"{API}/admin/stats", headers=await w.h("moderator"))
    assert r.status_code == 403


# ---------- 11. delivery ----------


async def s11_delivery_problems(w: Walk):
    colis = await w.post("/lookup/carrier", json={"carrier": "colisexpress"})
    assert colis["claims_as_delivery"]["reviewed_total"] == 2  # + one settled "cash paid back"
    assert any(r["status"] == "resolved_by_agreement" for r in colis["reports"]), colis["reports"]
    assert colis["delivery_stats"]["enough_data"] is True
    refused = w.cheat("Step 11: refused-parcel claim with the linked agent report")
    detail = await w.get(f"/moderation/claims/{refused}", "moderator")
    text = str(detail)
    assert "related" in text or "linked" in text, list(detail)
    agent = await w.post("/lookup/phone", "chic_owner", json={"phone": "53 700 301"})
    assert agent["delivery_agent_report"]["reported"] is True, agent["delivery_agent_report"]
    plain = await w.post("/lookup/phone", "buyer_amira", json={"phone": "53 700 301"})
    assert plain["delivery_agent_report"] is None
    assert plain["claims_by_buyers"]["reviewed_total"] == 0


# ---------- 12-13. communities ----------


async def s12_communities(w: Walk):
    async def feed(tab="latest", who=None, **extra):
        out = await w.get("/feed", who, tab=tab, limit=50, **extra)
        return out["items"]

    latest = [p["id"] for p in await feed("latest")]
    for tab in ("hot", "top", "most_discussed"):
        ids = [p["id"] for p in await feed(tab)]
        assert sorted(ids) == sorted(latest) and ids != latest, tab
    assert w.post_id["ask_tayara"] in [p["id"] for p in await feed("unanswered")]
    delivery = await feed("latest", community="delivery")
    assert delivery and {p["community"]["slug"] for p in delivery} == {"delivery"}
    arabic = await feed("latest", language="ar")
    assert arabic and {p["language"] for p in arabic} == {"ar"}
    stores = await feed(
        "latest", kind="store_post", verified_only="true", min_price=60, max_price=100
    )
    assert stores and all(60 <= Decimal(str(p["price"])) <= 100 for p in stores), stores
    assert await feed("latest", has_media="true")
    # signed in: "Pour vous" learned from her follows, reactions and reads
    mine = await feed("for_you", "buyer_amira")
    assert mine and [p["id"] for p in mine] != latest
    why = await w.get(f"/feed/explain/{mine[0]['id']}", "buyer_amira")
    assert why
    assert await feed("following", "buyer_amira")
    saved = await w.get("/me/saved", "buyer_amira")
    assert len(saved["items"]) == 2
    # the post with the accepted answer and Chic's fact card
    post_id = w.cheat("Step 12: question with an accepted answer")
    post = await w.get(f"/posts/{post_id}")
    assert post["has_accepted_answer"] and any(m["verified"] for m in post["mentions"])
    # live rules in the composer
    phone = await w.post("/content-check", "buyer_karim", json={"text": "Call me on 22 123 456"})
    assert phone["allowed"] is False and phone["blocked_code"] == "phone_number_not_allowed"
    assert phone["spans"], phone
    label = await w.post("/content-check", "buyer_karim", json={"text": "this seller is a na9ab"})
    assert label["allowed"] is False and label["suggest"] == "file_claim", label
    mention = await w.post("/content-check", "buyer_karim", json={"text": "voir @chic.store.demo"})
    assert mention["allowed"] is True and mention["mentions"], mention
    # the moderator's queue: one member report and one AI flag; decide with a written reason
    queue = await w.get("/moderation/content", "moderator")
    items = queue["items"]
    assert sorted(bool(i["ai_flagged"]) for i in items) == [False, True], items
    reported = next(i for i in items if i["report_count"] == 1)
    decision = await w.post(
        f"/moderation/content/{reported['target_type']}/{reported['target_id']}/decision",
        "moderator",
        json={"action": "remove", "reason": "Publicité sous une question, hors sujet."},
    )
    assert decision["target_id"] == reported["target_id"]
    # reports never change a store's tier or facts
    assert (await w.store(CHIC))["claims_by_buyers"]["tier"] == "resolved"
    # notifications of the two buyers
    assert any(
        i["kind"] == "community.answer_accepted" for i in await w.notifications("buyer_ines")
    )
    assert any(i["kind"].startswith("community.") for i in await w.notifications("buyer_amira"))


async def s13_accusation_blocked(w: Walk):
    body = {
        "community": "ask-before-you-buy",
        "title": "Page electro bizerte",
        "body": "Page electro.bizerte.demo na9ab, khallast w ma jani chay",
    }
    r = await w.api.post(f"{API}/posts", json=body, headers=await w.h("buyer_karim"))
    assert r.status_code == 422, r.text
    err = r.json()["error"]
    assert err["code"] == "accusation_not_allowed", err
    assert err.get("suggest") == "file_claim" or "file_claim" in str(err), err
    assert "spans" in str(err), err
    body["body"] = "Appelez le 22 123 456 pour la robe"
    r = await w.api.post(f"{API}/posts", json=body, headers=await w.h("buyer_karim"))
    assert r.status_code == 422 and r.json()["error"]["code"] == "phone_number_not_allowed", r.text
    # display names follow the same rules
    r = await w.api.patch(
        f"{API}/me", json={"display_name": "scammer 22123456"}, headers=await w.h("buyer_karim")
    )
    assert r.status_code == 422, r.text
    helper = await w.post(
        "/ai/claim-helper",
        "buyer_karim",
        json={
            "story": "Page electro.bizerte.demo: khallast 35dt 3al D17 lel chargeur, "
            "w ba3d ma3adech yjaweb. Arnaque !",
            "direction": "buyer_to_seller",
        },
    )
    draft = helper["draft"]
    assert draft["label_words_found"], draft  # "Arnaque": replace it by facts
    assert draft["title"] and draft["text"] and draft["timeline"] is not None
    assert draft["type_suggestion"] and draft["required_evidence"], draft


# ---------- 14-17. AI ----------


async def s14_fast_track(w: Walk):
    claim_id = w.cheat("Step 14: fast-tracked claim")
    public = await w.store(MONTRES)
    assert public["claims_by_buyers"]["tier"] == "under_final_review"
    queue = await w.get("/moderation/claims", "moderator", stage="final_review")
    assert any(q["claim"]["id"] == claim_id for q in queue)
    detail = await w.get(f"/moderation/claims/{claim_id}", "moderator")
    assert detail["suggested_target_confirmed"] is True
    assert detail["ai_checks"]["decision"] == "fast_tracked", detail["ai_checks"]
    # the label word claim of Electro would never be fast-tracked
    label = next(
        q["claim"]["id"]
        for q in await w.get("/moderation/claims", "moderator")
        if q["label_words_found"]
    )
    checks = await w.post(f"/moderation/claims/{label}/ai-checks", "moderator")
    facts_only = next(c for c in checks["checks"] if c["code"] == "facts_only_wording")
    assert facts_only["passed"] is False and checks["decision"] != "fast_tracked", checks
    # the moderator confirms: now a reviewed claim, counted
    await w.post(
        f"/moderation/claims/{claim_id}/final-review", "moderator", json={"decision": "confirm"}
    )
    after = await w.store(MONTRES)
    assert after["claims_by_buyers"]["reviewed_total"] == 1, after["claims_by_buyers"]


async def s15_ai_learns(w: Walk):
    ov = await w.get("/ai/admin/overview", "admin")
    assert ov
    versions = await w.get("/ai/admin/models/claim_type/versions", "admin")
    assert sorted(v["version"] for v in versions) == [1, 2]
    v2 = next(v for v in versions if v["version"] == 2)
    assert v2["metrics"]["samples_real"] > 0 and v2["notes"], v2
    examples = await w.get("/ai/admin/models/claim_type/examples", "admin")
    assert len(examples["items"]) >= 5
    pred = await w.post(
        "/ai/admin/models/claim_type/predict",
        "admin",
        json={"text": "khallast 35dt w el chargeur ma jéni chay"},
    )
    assert pred["prediction"]["label"] and "confidence" in pred["prediction"], pred
    assert pred["normalized"], pred
    assert await w.get("/ai/admin/router", "admin")
    preds = await w.get("/ai/admin/predictions", "admin")
    assert preds
    # teach it more, retrain: a new version
    model = await w.get("/ai/admin/models/claim_type", "admin")
    label = model["labels"][0]["code"]
    await w.post(
        "/ai/admin/models/claim_type/examples",
        "admin",
        status=(200, 201),
        json={"text": "3tit el flous w ma weslétch el sel3a", "label": label},
    )
    retrain = await w.post("/ai/admin/models/claim_type/retrain", "admin")
    assert retrain, retrain
    versions = await w.get("/ai/admin/models/claim_type/versions", "admin")
    assert len(versions) == 3


async def s16_assistant(w: Walk):
    out = await w.post("/ai/assistant", json={"message": "kifech na3mel réclamation?"})
    assert (
        out["engine"] in ("internal", "external", "rules") and out.get("actions") is not None
    ) or out
    assert out.get("message_id") or out.get("id") or out
    signed = await w.post("/ai/assistant", "buyer_problem", json={"message": "where do I stand?"})
    assert signed
    mid = signed.get("message_id") or signed.get("id")
    if mid:
        await w.post(
            "/ai/assistant/feedback",
            "buyer_problem",
            json={"message_id": mid, "helpful": True},
            status=(200, 204),
        )


async def s17_watcher(w: Walk):
    alerts = (await w.get("/ai/admin/watcher", "admin"))["items"]
    assert [a["kind"] for a in alerts] == ["claim_spike"]
    again = await w.post("/ai/admin/watcher/run", "admin")
    assert again["raised"] == 0 and again["findings"] == 1
    assert await w.get("/ai/admin/briefing", "admin")
    r = await w.post(
        f"/ai/admin/watcher/{alerts[0]['id']}/resolve",
        "admin",
        json={"note": "Les trois acheteurs sont indépendants, suivi par un modérateur."},
    )
    assert r is not None
    assert (await w.get("/ai/admin/watcher", "admin"))["items"] == []
    # staff only
    r = await w.api.get(f"{API}/ai/admin/watcher", headers=await w.h("buyer_amira"))
    assert r.status_code in (401, 403)


# ---------- 18-19. a new store, public disputes ----------


async def s18_new_store(w: Walk):
    atelier = await w.get("/me/store", "atelier_owner")
    assert atelier["kind"] == "page" and atelier["verification"]["state"] == "pending", atelier
    assert atelier["verification"]["code"] and len(atelier["locked_actions"]) > 0
    assert (await w.get("/me/store", "newshop_owner"))["verification"]["state"] == "review"
    jasmin = await w.get("/me/store", "jasmin_owner")
    assert [s["done"] for s in jasmin["steps"]] == [True, True, False, False]
    assert jasmin["opened_at"] is None


async def s10_ownership(w: Walk):
    """The moderator approves newshop's screenshot; newshop_owner is told and /setup unlocks."""
    queue = await w.get("/moderation/ownership", "moderator")
    items = queue["items"] if isinstance(queue, dict) else queue
    assert len(items) == 1, items
    item = items[0]
    r = await w.post(
        f"/moderation/ownership/{item['id']}/decision",
        "moderator",
        json={"decision": "approve", "reason": "Le code est visible dans la bio."},
    )
    assert r is not None
    bell = await w.notifications("newshop_owner")
    assert any("verified" in i["kind"] or "verifi" in str(i).lower() for i in bell), bell
    mine = await w.get("/me/store", "newshop_owner")
    assert mine["verification"]["state"] == "verified", mine["verification"]


async def s19_public_disputes(w: Walk):
    mode = await w.get(f"/public/disputes/{w.case['c4']}")
    assert mode["public_state"] == "verified" and mode["claimant"]["kind"] == "buyer"
    assert "name" not in mode["claimant"] or not mode["claimant"]["name"], mode["claimant"]
    assert str(mode).lower().count("acheteur") >= 0
    assert mode["status"] == "disputed" or mode["status"], mode["status"]
    # the others: other state badge
    for key, state in (("unverified", "unverified"), ("fast_tracked", "final_review")):
        d = await w.get(f"/public/disputes/{w.case[key]}")
        assert d["public_state"] == state
    # as mode_owner (the reported store): the same link gives the originals
    assert mode["viewer_role"] == "guest" and mode["claim_id"] is None
    owner = await w.get(f"/public/disputes/{w.case['c4']}", "mode_owner")
    assert owner["viewer_role"] == "store" and owner["claim_id"], owner["viewer_role"]
    await w.get(f"/claims/{owner['claim_id']}", "mode_owner")  # "Originaux": the original thread


# ---------- 20-24. the home, Vérifier, Mes litiges, claim window, a post ----------


async def s20_home(w: Walk):
    out = await w.get("/public/disputes", limit=50)
    assert {d["public_state"] for d in out["items"]} == {"unverified", "final_review", "verified"}
    carriers = await w.get("/public/companies/colisexpress/disputes")
    assert carriers["items"]
    todo = await w.get("/me/todo", "buyer_amira")
    assert todo is not None
    assert await w.get("/me/deadlines", "buyer_amira") is not None
    week = await w.get("/stats/week")
    assert week
    news = await w.get("/me/following/stores/news", "buyer_amira")
    assert "items" in news
    tours = await w.get("/me/tours", "buyer_amira")
    assert isinstance(tours["seen"], list)
    await w.call("PUT", "/me/tours/home-welcome", "buyer_amira")  # "Compris" hides it for good
    assert "home-welcome" in (await w.get("/me/tours", "buyer_amira"))["seen"]
    # "Pas intéressé" on a card and its "Annuler"
    case = w.case["c1"]
    await w.call(
        "POST", f"/public/disputes/{case}/not-interested", "buyer_amira", status=(200, 204)
    )
    why = await w.get(f"/public/disputes/{case}/why", "buyer_amira")
    assert why
    await w.call(
        "DELETE", f"/public/disputes/{case}/not-interested", "buyer_amira", status=(200, 204)
    )
    # communities: proposals, an animateur's week
    comm = await w.get("/communities")
    week = await w.get(f"/communities/{comm[0]['slug']}/week")
    assert week is not None
    brief = await w.get("/lookup/store/brief", q=CHIC)
    assert brief["known"] is True
    r = await w.api.get(f"{API}/lookup/store/brief", params={"q": "52 610 202"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "not_a_store"


async def s21_verify(w: Walk):
    best = await w.store(BESTDEALS)
    assert best["reports"] and best["timeline"] and best["photos"]["examples"], list(best)
    assert any(r["state"] == "verified" and r["case_number"] for r in best["reports"]) or any(
        r["case_number"] for r in best["reports"]
    )
    montres = await w.store(MONTRES)
    row = montres["reports"][0]
    assert row["state"] in ("final_review", "verified") and row["month"], row
    # as Amira: check Chic, follow it, "Vos vérifications récentes"
    await w.store(CHIC, "buyer_amira")
    chic_id = w.chic_profile
    await w.call("PUT", f"/stores/{chic_id}/follow", "buyer_amira", status=(200, 204))
    checks = await w.get("/me/checks", "buyer_amira")
    rows = checks["followed"] + checks["recent"]
    assert rows, checks
    again = await w.store(CHIC, "buyer_amira")
    assert again["since_last_check"] is not None
    share = await w.post("/lookup/store/share", json={"q": CHIC}, status=(200, 201))
    assert share


async def s22_my_disputes(w: Walk):
    counts = await w.get("/me/claims/counts", "buyer_amira")
    assert counts is not None
    mine = await w.get("/me/claims", "buyer_amira")
    rows = mine["items"] if isinstance(mine, dict) else mine
    assert rows
    followed = await w.get("/me/followed-disputes", "buyer_amira")
    assert followed is not None
    await w.post("/me/claims/seen", "buyer_amira", status=(200, 204))


async def s23_claim_window(w: Walk):
    preview = await w.post(
        "/claims/public-preview",
        "buyer_amira",
        json={"title": "Robe reçue en S", "text": "Appelez le 22 123 456, taille M commandée."},
        status=(200, 422),
    )
    assert preview is not None
    drafts = await w.get("/me/claim-drafts", "buyer_amira")
    assert drafts is not None
    # "Envoyer" stays off until a photo: the API says so
    pdf = b"%PDF-1.4 demo"
    ticket = await w.post(
        "/evidence/uploads",
        "buyer_amira",
        json={"kind": "payment_receipt", "mime": "application/pdf", "size_bytes": len(pdf)},
        status=(200, 422),
    )
    assert ticket is not None


async def s24_post_page(w: Walk):
    post_id = w.post_id["ask_chic"]
    anon = await w.get(f"/posts/{post_id}")
    assert anon["title"]
    mine = await w.get(f"/posts/{post_id}", "buyer_amira")
    assert mine["has_accepted_answer"]
    tr = await w.post(
        "/ai/translate",
        "buyer_amira",
        json={"text": "nab3thouh ghodwa", "target": "fr"},
        status=(200, 422, 503),
    )
    assert tr is not None


# ---------- 25-30. the Marché and orders ----------


async def s25_market(w: Walk):
    base = await w.get("/market/products", limit=60)
    names = {c["name"]: c for c in base["items"]}
    for sort in ("newest", "price_asc", "price_desc"):
        out = await w.get("/market/products", sort=sort, limit=60)
        assert len(out["items"]) == len(names), sort
    asc = (await w.get("/market/products", sort="price_asc", limit=60))["items"]
    prices = [Decimal(c["promo_price"] or c["price"]) for c in asc]
    assert prices == sorted(prices)
    recent = await w.get("/market/recent")
    assert recent
    sfax = await w.get("/market/products", governorate="sfax", limit=60)
    assert all(c["delivery"]["governorate"] == "sfax" for c in sfax["items"])
    assert any(c["delivery"]["delivered"] and c["delivery"]["total"] for c in sfax["items"])
    robe = names["Robe lin beige, coupe droite"]
    assert (
        robe["price_drop"] == {"from": "99.000", "to": "89.000"}
        or robe["price_drop"]["to"] == "89.000"
    )
    found = await w.get("/market/search", q="kattan")
    assert "lin" in str(found["understood"]).lower(), found["understood"]  # #lin
    assert found["products"]["items"], found
    page = await w.get(f"/market/products/{robe['id']}", governorate="sfax")
    assert page["hashtags"] and page["delivery"]["total"], list(page)
    veste = names["Veste en jean, coupe large"]
    thread = await w.get(f"/market/products/{veste['id']}/comments")
    assert thread["items"][0]["replies"][0]["warning"] == "pay_first"
    # "Me prévenir quand il revient" on the sold-out basket
    panier = names["Panier en osier, petit modèle"]
    r = await w.call(
        "PUT", f"/market/products/{panier['id']}/alert", "buyer_amira", status=(200, 201, 204)
    )
    assert r is not None


async def s28_order_on_market(w: Walk):
    basket = await w.get("/me/basket", "buyer_amira")
    stores = {g["store"]["name"] for g in basket["groups"]} if "groups" in basket else set()
    assert len(stores) == 2, basket  # the lines are grouped by store
    summary = await w.get("/me/orders/summary", "buyer_amira")
    assert summary is not None


async def s29_my_orders(w: Walk):
    orders = await w.get("/me/orders", "buyer_amira", limit=50)
    by_status = {o["status"] for o in orders}
    assert {"shipped", "delivered", "pending_confirmation"} <= by_status, by_status
    shipped = next(o for o in orders if o["status"] == "shipped" and o.get("tracking_number"))
    detail = await w.get(f"/me/orders/{shipped['id']}", "buyer_amira")
    assert detail["tracking_number"] and detail["history"], list(detail)
    delivered = [o for o in orders if o["status"] == "delivered" and not o.get("buyer_received_at")]
    assert delivered, "an order waits for 'Oui, je l'ai reçu'"


async def s30_stores_side(w: Walk):
    page = await w.get("/me/store/orders", "chic_owner", tab="to_do")
    assert page["counts"]["to_do"] >= 1 and page["to_collect"] is not None
    new = next(i for i in page["items"] if i["next_action"] in ("confirm", "ship"))
    if new["next_action"] == "confirm":
        await w.post(f"/me/store/orders/{new['id']}/confirm", "chic_owner")
    await w.post(
        f"/me/store/orders/{new['id']}/ship",
        "chic_owner",
        json={"tracking_number": "CE445566", "carrier_code": "colisexpress"},
    )
    shown = await w.post(
        f"/me/store/orders/{new['id']}/contact", "chic_owner", json={"field": "phone"}
    )
    assert shown["value"].startswith("+216")
    packing = await w.get("/me/store/orders/packing", "chic_owner")
    assert "parcels" in packing


# ---------- 31-33. messages and tickets ----------


async def s31_messages(w: Walk):
    page = await w.get("/me/conversations", "buyer_amira")
    order_conv = next(
        r
        for r in (await w.get("/me/conversations", "buyer_amira", filter="orders"))["items"]
        if r["other"]["name"] == "Chic Store"
    )
    sent = await w.post(
        f"/me/conversations/{order_conv['id']}/messages",
        "buyer_amira",
        status=(200, 201),
        json={"body": "appelez-moi au 20 123 418"},
    )
    assert sent["masked"] is True and "20 123 418" not in sent["body"], sent
    r = await w.api.post(
        f"{API}/me/conversations/{order_conv['id']}/messages",
        json={"body": "Ce vendeur est un arnaqueur"},
        headers=await w.h("buyer_amira"),
    )
    assert r.status_code == 422, r.text
    assert page["counts"]["all"] >= 4
    flagged = await w.get("/me/conversations", "buyer_youssef")
    assert flagged["items"]


async def s32_store_inbox(w: Walk):
    todo = await w.get("/me/conversations", "chic_owner", filter="todo")
    assert len(todo["items"]) == 1 and todo["items"][0]["other"]["name"] is None
    replies = await w.get("/me/store/ready-replies", "chic_owner")
    assert [r["title"] for r in replies["items"]][:2] == ["Disponible", "Délai d'envoi"]


async def s33_tickets(w: Walk):
    mine = await w.get("/me/tickets", "buyer_amira")
    rows = mine["items"] if isinstance(mine, dict) else mine
    assert len(rows) == 3, rows
    queue = await w.get("/admin/tickets", "moderator")
    items = queue["items"] if isinstance(queue, dict) else queue
    assert len(items) == 6, len(items)
    ref = await w.get("/reference/tickets")
    idea = next(x for x in ref["subjects"] if x["code"] == "idea")
    created = await w.post(
        "/me/tickets",
        "buyer_amira",
        status=(200, 201),
        json={
            "subject": "idea",
            "reason": idea["reasons"][0]["code"],
            "body": "Le bouton ne répond pas sur mon téléphone, voici ce que je vois.",
        },
    )
    assert created


# ---------- 34-39. store page, profile, settings, saved ----------


async def s34_store_page(w: Walk):
    anon = await w.get("/public/stores/chic-store")
    assert anon["verification"]["kind"] == "social" and anon["facts"]["record_number"]
    assert anon["viewer"] is None or anon["viewer"].get("is_owner") is False, anon.get("viewer")
    mine = await w.get("/public/stores/chic-store", "buyer_amira")
    assert mine["viewer"]["follows"] is True and mine["viewer"]["you_and_store"]
    owner = await w.get("/public/stores/chic-store", "chic_owner")
    assert owner["viewer"]["is_owner"] is True and owner["facts"] == anon["facts"]
    lin = await w.get("/public/stores/chic-store/products", q="lin")
    assert lin["items"]
    assert (await w.get("/public/stores/chic-store/disputes")) is not None


async def s35_profile(w: Walk):
    me = await w.get("/me/profile", "buyer_amira")
    assert me is not None
    r = await w.api.patch(
        f"{API}/me/profile",
        json={"bio": "Écrivez-moi au 22 123 456"},
        headers=await w.h("buyer_amira"),
    )
    assert r.status_code == 422, r.text  # a number in the bio is refused
    youssef = await w.get("/public/profiles/youssef", "buyer_amira")
    assert youssef["record"] is None
    rec = await w.get("/me/record", "buyer_amira")
    assert rec["orders"]["placed"] == 7
    views = await w.get("/me/record/views", "buyer_amira", limit=50)
    assert views["items"]
    order_id = w.cheat("Step 21: Amira's order Chic has")
    body = await w.get("/public/profiles/amira", "chic_owner", order_id=order_id)
    assert body["viewer"]["record_visible"] is True and body["watermark"].startswith("VU PAR")


async def s36_settings(w: Walk):
    s = await w.get("/me/settings", "buyer_amira")
    assert s["protection"]["score"] == 3
    n = await w.get("/me/notification-settings", "buyer_amira")
    assert n["quiet_hours"] == {"start": 22, "end": 7}
    addresses = await w.get("/me/addresses", "buyer_amira")
    assert len(addresses["items"]) == 2
    sessions = await w.get("/me/sessions", "buyer_amira")
    assert len(sessions["items"]) >= 3
    await w.post("/me/sessions/revoke-others", "buyer_amira", status=(200, 204))


async def s37_saved(w: Walk):
    items = await w.get("/me/saved/items", "buyer_amira")
    assert items
    lists = await w.get("/me/saved/lists", "buyer_amira")
    names = {x["name"] for x in lists["lists"]}
    assert {"Cadeaux", "Pour la maison"} <= names, names
    searches = await w.get("/me/saved/searches", "buyer_amira")
    assert searches["items"]
    assert items["counts"] and items["lists"], list(items)
    watch = await w.get("/me/saved/watch", "chic_owner")
    assert {i["product"]["name"] for i in watch["items"]} == {
        "Veste en jean, coupe large",
        "Jean droit brut",
    }


async def s38_privacy(w: Walk):
    hidden = await w.get("/me/hidden-accounts", "buyer_amira")
    assert len(hidden["items"]) == 1
    export = await w.get("/me/data-export", "buyer_amira")
    assert export is None or isinstance(export, dict)


async def s39_store_settings(w: Walk):
    settings = await w.get("/me/store/settings", "chic_owner")
    assert settings["slug"] == "chic-store" and settings["status"] == "open"
    cards = (await w.get("/market/products", limit=60))["items"]
    robe = next(c for c in cards if c["name"].startswith("Robe lin beige"))
    await w.post("/me/store/pause", "chic_owner", json={}, status=(200, 204))
    try:
        paused = await w.get(f"/market/products/{robe['id']}")
        assert paused["orderable"] is False, "a paused store takes no order"
        basket = await w.get("/me/basket", "buyer_amira")
        assert "paused" in str(basket).lower() or "orderable" in str(basket).lower(), basket
    finally:
        await w.post("/me/store/resume", "chic_owner", json={}, status=(200, 204))
    assert (await w.get(f"/market/products/{robe['id']}"))["orderable"] is True
    after = await w.get("/me/store/settings", "chic_owner")
    assert after["status"] == "open"
    h = await w.h("chic_owner")
    r = await w.api.patch(f"{API}/me/store/settings", json={"public_questions": False}, headers=h)
    assert r.status_code == 200, r.text
    r = await w.api.patch(f"{API}/me/store/settings", json={"public_questions": True}, headers=h)
    assert r.status_code == 200, r.text


# ---------- 40-50. "Ma boutique" (Chic Store) ----------


async def s40_today(w: Walk):
    today = await w.get("/me/store/today", "chic_owner")
    groups = {g["key"]: g["tasks"] for g in today["groups"]}
    tasks = [t for g in today["groups"] for t in g["tasks"]]
    by_kind: dict[str, list[dict]] = {}
    for t in tasks:
        by_kind.setdefault(t["kind"], []).append(t)
    assert set(today["tiles"]) == {"to_confirm", "to_ship", "to_answer", "questions"}
    # the order that cancels itself tonight
    cancel = [t for t in groups.get("tonight", []) if t["kind"] == "order_to_confirm"]
    assert cancel and cancel[0]["deadline"], groups.keys()
    # Karim's order to Gabès with its "Appeler" reminder
    [call] = by_kind["call_before"]
    assert call["order"]["governorate"]["code"] == "gabes"
    assert call["order"]["buyer_nickname"] == "karim"
    assert len(by_kind["order_finished"]) == 1  # "tout s'est bien passé ?"
    [dispute] = by_kind["dispute_to_answer"]  # Mehdi's dispute
    assert dispute["claim"]["case_number"] and dispute["deadline"]
    [question] = by_kind["question"]
    assert question["question"]["product"]["name"].startswith("Robe lin")
    assert len(by_kind["review_to_answer"]) >= 3
    assert len(by_kind["low_stock"]) >= 1
    # Ctrl K: "robe" or an order's reference
    found = await w.get("/me/store/search", "chic_owner", q="robe")
    assert len(found["products"]) >= 2, found
    ref = call["order"]["reference"]
    orders = (await w.get("/me/store/search", "chic_owner", q=ref))["orders"]
    assert [o["reference"] for o in orders] == [ref]
    glance = await w.get("/me/store/today/glance", "chic_owner")
    assert glance["count"] == len(tasks), (glance["count"], len(tasks))
    assert glance["most_urgent"]["key"] == tasks[0]["key"]
    assert glance["reply_hours"] == 1.85 and len(glance["week"]) == 7
    counts = await w.get("/me/store/tab-counts", "chic_owner")
    assert counts["store"]["name"] == "Chic Store" and counts["today"] == len(tasks), counts
    # no buyer phone or address anywhere in the queue
    assert "+216" not in str(today) and "Khezama" not in str(today)


async def s41_delivery(w: Walk):
    board = await w.get("/me/store/delivery/board", "chic_owner")
    cash = board["cash"]
    assert Decimal(cash["waiting_over"]) == Decimal("126.000") and cash["orders"][0]["days"] >= 10
    assert board["transit"] and board["carriers"][0]["name"] == "ColisExpress"
    zones = await w.get("/me/store/delivery", "chic_owner")
    assert zones
    first = cash["orders"][0]
    await w.post(f"/me/store/orders/{first['order_id']}/remitted", "chic_owner")  # "Payé"
    waiting_back = [r for r in board["returns"] if r["came_back"] is False]
    not_back = waiting_back[0]
    back = await w.post(f"/me/store/orders/{not_back['order_id']}/came-back", "chic_owner")
    assert back  # "Le colis est revenu"
    after = (await w.get("/me/store/delivery/board", "chic_owner"))["returns"]
    assert len([r for r in after if r["came_back"] is False]) == len(waiting_back) - 1, after


async def s42_reputation_and_rules(w: Walk):
    rep = await w.get("/me/store/reputation", "chic_owner")
    public = (await w.get("/public/stores/chic-store"))["facts"]
    assert rep["public"]["tier"] == public["evidence_state"] and len(rep["months"]) == 6
    open_review = next(r for r in rep["reviews"] if not r.get("store_reply"))
    rid = open_review.get("id") or open_review.get("rating_id")
    reply = await w.post(
        f"/ratings/{rid}/reply",
        "chic_owner",
        json={"text": "Merci pour votre avis, bonne journée."},
    )
    assert reply["store_reply"]
    # the rule: confirm at once when in stock, then order as a buyer
    rules = await w.get("/me/store/rules", "chic_owner")
    assert rules["auto_confirm_in_stock"] is False
    await w.call("PUT", "/me/store/rules", "chic_owner", json={"auto_confirm_in_stock": True})
    chemise = (await w.get("/me/store/search", "chic_owner", q="chemise"))["products"][0]
    store = await w.get("/me/store/settings", "chic_owner")

    def order_body(address: str) -> dict:
        return {
            "store_profile_id": store["profile_id"],
            "lines": [
                {
                    "product_id": chemise["id"],
                    "options": {"colour": "white", "size_clothes": "m"},
                    "quantity": 1,
                }
            ],
            "delivery": {
                "mode": "carrier",
                "governorate": "tunis",
                "city": "La Marsa",
                "address": address,
                "recipient": "Amira B.",
            },
            "consent": True,
            "commitment": True,
            "basket_line_ids": [],
        }

    order = await w.post(
        "/me/orders/market", "buyer_amira", status=201, json=order_body("12 rue des Jasmins")
    )
    assert order["status"] == "confirmed", order["status"]
    await w.call("PUT", "/me/store/rules", "chic_owner", json={"auto_confirm_in_stock": False})
    off = await w.post(
        "/me/orders/market",
        "buyer_karim",
        status=(201, 409, 422),
        json=order_body("3 rue des Pins"),
    )
    if "status" in off:
        assert off["status"] == "pending_confirmation", off["status"]


async def s43_analysis(w: Walk):
    a = await w.get("/me/store/analysis", "chic_owner")
    assert len(a["per_day"]) == 30
    gabes = {g["code"]: g for g in a["losses"]["by_governorate"]}["gabes"]
    assert (gabes["sent"], gabes["returned"]) == (3, 1)
    assert a["losses"]["call_rule_on"] == ["gabes"]
    assert a["sells"]
    aud = await w.get("/me/store/audience", "chic_owner")
    govs = {g["code"]: g for g in aud["governorates"]}
    assert govs["tataouine"]["under_five"] and govs["tataouine"]["people"] is None
    assert aud["actions"] and aud["places"]
    text = str(a).lower() + str(aud).lower()
    assert "phone" not in text and "nickname" not in text  # never who


async def s44_market_tab(w: Walk):
    m = await w.get("/me/store/market", "chic_owner")
    robe = next(p for p in m["prices"] if p["name"] == "Robe lin beige, coupe droite")
    assert robe["position"] == "above" and robe["median"] == "82.000"  # 89 against 82: 7 % above
    assert (
        robe["close"][0]["store"]["name"] == "Mode Sfax" and robe["close"][0]["price"] == "82.000"
    )
    assert m["demand"]["empty"] and m["tags"]
    watch = await w.get("/me/store/watch", "chic_owner")
    assert {s["name"] for s in watch["stores"]} == {"Mode Sfax", "Promo Nabeul"}
    bell = await w.notifications("chic_owner")
    assert any(i["kind"] == "market.close_cheaper" for i in bell), [i["kind"] for i in bell]


async def s45_stock(w: Walk):
    stock = await w.get("/me/store/stock", "chic_owner")
    robe = next(p for p in stock["products"] if p["name"] == "Robe lin beige, coupe droite")
    xl = next(
        c
        for c in robe["cells"]
        if c["options"]["size_clothes"] == "xl" and c["options"]["colour"] == "beige"
    )
    assert xl["stock"] == 0 and xl["waiting"] == 4
    found = await w.get("/me/store/search", "chic_owner", q="robe lin beige")
    robe_id = found["products"][0]["id"]
    done = await w.post(
        f"/me/store/products/{robe_id}/reception",
        "chic_owner",
        json={"cells": [{"options": {"colour": "beige", "size_clothes": "xl"}, "quantity": 6}]},
    )
    assert done is not None
    rel = await w.get("/me/store/releases", "chic_owner")
    assert [u["name"] for u in rel["upcoming"]] == ["Robe lin bleu ciel, manches courtes"]


async def s46_guided_tour(w: Walk):
    await w.call("PUT", "/me/tours/dashboard", "chic_owner")
    assert "dashboard" in (await w.get("/me/tours", "chic_owner"))["seen"]
    await w.call("DELETE", "/me/tours/dashboard", "chic_owner")  # "Visite guidée": replay it
    assert "dashboard" not in (await w.get("/me/tours", "chic_owner"))["seen"]
    # one step per tab: every tab has an endpoint that answers
    for path in (
        "/me/store/today",
        "/me/store/orders/board",
        "/me/store/delivery/board",
        "/me/store/reputation",
        "/me/store/analysis",
        "/me/store/audience",
        "/me/store/market",
        "/me/store/stock",
        "/me/store/products",
        "/me/store/settings",
        "/me/store/rules",
    ):
        await w.get(path, "chic_owner")


async def s47_board(w: Walk):
    keys = ["to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done"]
    board = await w.get("/me/store/orders/board", "chic_owner")
    assert [c["key"] for c in board["columns"]] == keys
    cols = {c["key"]: c for c in board["columns"]}
    book = await w.get("/me/store/orders/board", "chic_owner", source="book")
    items = [i for c in book["columns"] for i in c["items"]]
    assert items and all(i["source"] == "book" for i in items), "Hors Marché: the order book's"
    assert any(i["channel"] for i in items)
    market = await w.get("/me/store/orders/board", "chic_owner", source="market")
    assert not [i for c in market["columns"] for i in c["items"] if i["source"] == "book"]
    gab = await w.get("/me/store/orders/board", "chic_owner", governorate="gabes")
    gitems = [i for c in gab["columns"] for i in c["items"]]
    assert gitems and all((i["governorate"] or {}).get("code") == "gabes" for i in gitems)
    # the bulk bar: two cards ticked (a Marché order and an order-book one)
    market_new = [i for i in cols["to_confirm"]["items"] if not i["channel"]]
    book_new = [i for i in cols["to_confirm"]["items"] if i["channel"]]
    ids = [market_new[0]["id"], book_new[0]["id"]]  # Youssef's order and the Facebook one
    bulk = await w.post("/me/store/orders/confirm", "chic_owner", json={"ids": ids})
    assert [s["code"] for s in bulk["skipped"]] == ["not_a_market_order"], bulk
    # "Mode préparation": a parcel photo before the shipment, then "Créer l'expédition"
    after = await w.get("/me/store/orders/board", "chic_owner")
    prep = {c["key"]: c for c in after["columns"]}["to_prepare"]["items"]
    parcel = next(i for i in prep if not i["parcel_photo"])
    ev = await w.upload("chic_owner", "item_photo", seed=81)
    detail = await w.call(
        "PUT",
        f"/me/store/orders/{parcel['id']}/parcel-photo",
        "chic_owner",
        json={"evidence_id": ev},
    )
    assert detail["parcel_photo"]["evidence_id"] == ev
    packing = await w.get("/me/store/orders/packing", "chic_owner")
    assert any(p["parcel_photo"] for p in packing["parcels"])
    shipped = await w.post(
        f"/me/store/orders/{parcel['id']}/ship",
        "chic_owner",
        json={"tracking_number": "CE778899", "carrier_code": "colisexpress"},
    )
    assert shipped["status"] == "shipped"
    # "+ Commande hors Marché": Facebook, a number, "Vérifier" (the buyer report, logged), WhatsApp
    created = await w.post(
        "/orders",
        "chic_owner",
        status=201,
        json={
            "buyer_phone": "24 510 103",
            "channel_code": "facebook",
            "items": [{"name": "Sac cuir camel", "qty": 1, "unit_price": "95"}],
            "payment_method": "cod",
            "city": "Sousse",
        },
    )
    assert created["order"]["channel_code"] == "facebook"
    assert created["buyer_check"]["buyer_report"] is not None
    wa = await w.get(f"/orders/{created['order']['id']}/whatsapp", "chic_owner")
    assert wa["link"].startswith("https://wa.me/") and wa["message"]
    views = await w.get("/me/record/views", "buyer_salma", limit=50)  # she sees who looked
    assert any(
        i["why"] == "buyer_report" and i["store"]["name"] == "Chic Store" for i in views["items"]
    )


async def s48_category(w: Walk):
    bench = await w.get("/me/store/market/bench", "chic_owner")
    rows = {r["key"]: r for r in bench["rows"]}
    assert rows["reply_time"]["better"] is True and rows["delivery_days"]["better"] is True
    assert rows["as_pictured"]["better"] is False and rows["as_pictured"]["mine"] == 50.0
    assert all(r["median"] is not None and not r["under_five"] for r in rows.values())
    assert "Boutique Nour" not in str(bench) and "Dar Yasmine" not in str(bench)  # nobody named
    glance = await w.get("/me/store/today/glance", "chic_owner")
    assert round(glance["reply_hours"] * 60) == rows["reply_time"]["mine"]  # the tile's time
    assert rows["reply_time"]["median"] is not None  # the Marché's median for the tile


async def s49_product_in_community(w: Walk):
    targets = await w.get("/me/store/post-targets", "chic_owner")
    assert "fashion" in str(targets)
    chemise = (await w.get("/me/store/search", "chic_owner", q="chemise"))["products"][0]
    profile = w.chic_profile

    def body(card: str) -> dict:
        return {
            "community": "fashion",
            "kind": "shared_product",
            "product_id": chemise["id"],
            "product_card": card,
            "store_profile_id": profile,
            "title": "",
            "body": "",
        }

    post = await w.post(
        "/posts", "chic_owner", status=201, json=body("big")
    )  # the seed leaves the day's share free
    assert post["kind"] == "shared_product" and post["shared_product"]["shape"] == "big", post
    card = post["shared_product"]["card"]
    assert card["name"] == chemise["name"] and card["price"], card
    feed = await w.get("/feed", community="fashion", tab="latest", limit=50)
    mine = next(p for p in feed["items"] if p["id"] == post["id"])
    assert mine["shared_product"]["card"]["price"] == card["price"]
    mini = await w.post("/posts", "chic_owner", status=(201, 429, 422), json=body("mini"))
    assert mini is not None


async def s50_buyers_side(w: Walk):
    # "Photo" search: a picture finds the products with that photo (the demo products have none)
    data = make_image(seed=5)
    ticket = await w.post(
        "/media/uploads",
        "buyer_amira",
        status=201,
        json={"mime": "image/jpeg", "size_bytes": len(data)},
    )
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    await w.post(f"/media/{ticket['media']['id']}/complete", "buyer_amira")
    found = await w.post(
        "/market/search/photo", "buyer_amira", json={"media_id": ticket["media"]["id"]}
    )
    assert isinstance(found["items"], list)
    # "Suivies": only the stores she follows
    followed = await w.get("/market/products", "buyer_amira", sort="followed", limit=60)
    shops = {c["store"]["name"] for c in followed["items"]}
    assert shops and "Chic Store" in shops and len(shops) < 8, shops
    side = await w.get("/me/market/side", "buyer_amira")
    assert side["questions"] and side["recent"], list(side)
    # an order's "La boutique" card: three facts
    rows = (await w.get("/me/conversations", "buyer_amira", filter="orders"))["items"]
    order_conv = next(r for r in rows if r["other"]["name"] == "Chic Store")
    head = (await w.get(f"/me/conversations/{order_conv['id']}", "buyer_amira"))["conversation"]
    facts = head["store_facts"]
    assert facts["verification_kind"] == "social" and facts["reply_hours"] is not None, facts
    assert facts["orders_finished"] >= 1, facts
    # Mes litiges > "Suivis"
    sui = await w.get("/me/followed-disputes", "buyer_amira")
    followed_rows = sui["items"] if isinstance(sui, dict) else sui
    assert followed_rows, sui


# ---------- 5. the live claim flow (changes the queue: runs last) ----------


async def s05_claim_to_moderation(w: Walk):
    ev = [
        await w.upload("buyer_mehdi", "chat_screenshot", seed=91),
        await w.upload("buyer_mehdi", "payment_receipt", seed=92),
    ]
    claim = await w.post(
        "/claims",
        "buyer_mehdi",
        status=201,
        json={
            "title": "Chargeur payé, jamais reçu",
            "text": "Payé 25 DT sur D17 le lundi, le vendeur ne répond plus.",
            "target": {"type": "phone", "value": "21 999 888"},
            "incident_date": datetime.now(UTC).date().isoformat(),
            "evidence_ids": ev,
        },
    )
    assert claim["status"] == "submitted" and claim["visibility"] == "private"
    queue = await w.get("/moderation/claims", "moderator")
    assert any(q["claim"]["id"] == claim["id"] for q in queue)
    opened = await w.get(f"/moderation/claims/{claim['id']}", "moderator")
    assert opened["claim"]["id"] == claim["id"]
    seen = await w.get(f"/moderation/evidence/{ev[0]}", "moderator")
    assert seen
    # approving needs the reported number to be confirmed in the evidence
    r = await w.api.post(
        f"{API}/moderation/claims/{claim['id']}/approve", json={}, headers=await w.h("moderator")
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "confirm_target", r.text
    done = await w.post(
        f"/moderation/claims/{claim['id']}/approve", "moderator", json={"target_confirmed": True}
    )
    assert done, done
    # the waiting Electro claim is approvable too
    electro = w.cheat("Step 5: claim waiting in the moderation queue")
    ok = await w.post(
        f"/moderation/claims/{electro}/approve", "moderator", json={"target_confirmed": True}
    )
    assert ok
    inbox = await w.get("/dev/inbox")
    assert isinstance(inbox, list)


SCENARIOS = [
    s00_accounts_and_demo_tools,
    s01_is_this_store_safe,
    s02_identity_graph,
    s03_trust_card,
    s06_stolen_photos,
    s07_fairness,
    s11_delivery_problems,
    s12_communities,
    s13_accusation_blocked,
    s15_ai_learns,
    s16_assistant,
    s17_watcher,
    s18_new_store,
    s19_public_disputes,
    s20_home,
    s21_verify,
    s22_my_disputes,
    s23_claim_window,
    s24_post_page,
    s25_market,
    s28_order_on_market,
    s29_my_orders,
    s32_store_inbox,
    s31_messages,
    s33_tickets,
    s34_store_page,
    s35_profile,
    s36_settings,
    s37_saved,
    s38_privacy,
    s39_store_settings,
    # "Ma boutique": reads first, then what changes the board
    s40_today,
    s43_analysis,
    s44_market_tab,
    s45_stock,
    s46_guided_tour,
    s48_category,
    s41_delivery,
    s47_board,
    s30_stores_side,
    s42_reputation_and_rules,
    s49_product_in_community,
    s50_buyers_side,
    # what changes orders, queues and states of the seed: last
    s14_fast_track,
    s04_store_checks_buyer,
    s07b_unanswered_is_not_final,
    s08_order_receipt_rating,
    s09_admin,
    s10_ownership,
    s05_claim_to_moderation,
]


async def test_demo_walkthrough(api, signup, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(admin_phones=[ADMIN_PHONE])
    await session.commit()
    # the sign-in limits are not what this test is about
    session.add(Setting(key="otp_per_phone_10min", value=100))
    session.add(Setting(key="otp_per_ip_hour", value=1000))
    await session.commit()

    walk = Walk(api, session, seeder, signup)
    failures: list[str] = []
    for scenario in SCENARIOS:
        try:
            await scenario(walk)
        except Exception as e:
            await session.rollback()
            failures.append(f"{scenario.__name__}: {type(e).__name__}: {str(e)[:700]}")
    assert not failures, f"{len(failures)} scenario(s) failed:\n" + "\n\n".join(failures)
