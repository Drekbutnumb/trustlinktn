"""Public disputes (build map PUB-1..10): the public states, the one projection, masking,
the public endpoints, the case number, and the guarantees (PUB-9): no public endpoint ever
returns an original file or its key, a buyer's identity, a delivery agent, a phone-number
target, a seller->buyer claim, a private or pulled-back claim, or unmasked text."""

import json
import re
import types
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.credibility import TrustScore
from app.services import text_masking
from app.services.ai import checks as ai_checks
from app.services.ai import fasttrack
from app.services.moderation import ModerationService
from app.services.public_disputes import public_state
from app.services.trust_score import TrustScoreService
from app.storage import create_s3_client
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids, upload
from tests.db.test_guarantees import (
    label_hits,
    operations,
    param_values,
    phone_leaks,
    phone_pattern,
    seen_of,
)
from tests.db.test_moderation import staff
from tests.images import make_image

API = "/api/v1"
OWNER, BUYER, BUYER_B, STRANGER, MOD = "98765432", "22111111", "22444222", "23456777", "22000888"
SELLER, AGENT, STORE_PHONE_IN_TEXT = "97000333", "55999555", "98100200"
BUYER_NAME = "Amira Ben Salah"
OTHER_STORE = "https://www.facebook.com/other.shop.tn"
PULLED_STORE = "https://www.facebook.com/pulled.shop.tn"
CASE = re.compile(r"^TL-\d{4}-\d{4,}$")
STORY = (
    "Commandée le 12/09, reçue en marron. J'ai écrit sur +216 98 100 200 le jour même; "
    "livrée au 12 rue Ibn Khaldoun, Ariana. Amira a gardé le colis."
)


async def published_unverified(session, claim_id) -> Claim:
    """What the AI pipeline does when every required check passed without a fast-track:
    "Non vérifié" (public, weight 0, waiting for a moderator's final review)."""
    claim = await ModerationService(session, get_crypto()).publish_unverified(
        uuid.UUID(str(claim_id)), 0.7, {"version": "checks@v2", "checks": [], "reasons": []}
    )
    assert claim is not None
    await session.commit()
    return claim


async def file(api, headers, body: dict) -> str:
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def approve(api, mod, claim_id: str) -> dict:
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/approve", json={"target_confirmed": True}, headers=mod
    )
    assert r.status_code == 200, r.text
    return r.json()


async def write(api, headers, claim_id: str, entry_type: str, text: str, kinds=("item_photo",)):
    ids = await evidence_ids(api, headers, *kinds)
    r = await api.post(
        f"{API}/claims/{claim_id}/entries",
        json={"entry_type": entry_type, "text": text, "evidence_ids": ids},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


@dataclass
class World:
    h: dict[str, dict]
    users: dict[str, str]
    store: object
    claims: dict[str, str] = field(default_factory=dict)
    cases: dict[str, str] = field(default_factory=dict)
    real_proof: str = ""  # the store claim's P1 (a real image)


async def build(api, signup, session, verified_stores) -> World:
    h, users = {}, {}
    for name, phone, extra in (
        ("owner", OWNER, {}),
        ("buyer", BUYER, {"full_name": BUYER_NAME}),
        ("buyer_b", BUYER_B, {"full_name": "Karim Trabelsi"}),
        ("stranger", STRANGER, {}),
    ):
        h[name], users[name] = await signup(phone, **extra)
    h["mod"], users["mod"] = await staff(signup, session, MOD)
    store = await verified_stores.add(uuid.UUID(users["owner"]))
    w = World(h, users, store)

    # Buyer -> the verified store: P1 a real image (masked copy later), a storyline.
    r = await upload(api, h["buyer"], "listing_screenshot", data=make_image(seed=7))
    assert r.status_code == 200, r.text
    w.real_proof = r.json()["id"]
    ids = [w.real_proof, *await evidence_ids(api, h["buyer"], "item_photo", "chat_screenshot")]
    w.claims["store"] = await file(
        api,
        h["buyer"],
        claim_body(
            ids,
            title="Robe reçue dans une autre couleur",
            text=STORY,
            target={"type": "profile", "value": store.url},
            timeline=[{"at": "2026-09-12T10:00", "event": "Message au 98 100 200, sans réponse"}],
        ),
    )
    # Buyer -> a seller's phone number (lookup-only, never a public thread).
    w.claims["phone"] = await file(
        api,
        h["buyer"],
        claim_body(
            await evidence_ids(api, h["buyer"], *DIFFERENT_PRODUCT),
            title="Sac payé à un numéro",
            target={"type": "phone", "value": SELLER},
        ),
    )
    # The store -> a buyer (seller->buyer: private).
    w.claims["s2b"] = await file(
        api,
        h["owner"],
        {
            "title": "Colis refusé à la porte",
            "type": "refused_on_delivery",
            "direction": "seller_to_buyer",
            "target": {"type": "phone", "value": BUYER_B},
            "incident_date": date.today().isoformat(),
            "text": "Commande confirmée par message puis refusée à la livraison.",
            "evidence_ids": await evidence_ids(api, h["owner"], "chat_screenshot", "delivery_slip"),
        },
    )
    # Buyer B -> a delivery agent's number (never public) and -> the company (public).
    w.claims["agent"] = await file(
        api,
        h["buyer_b"],
        {
            "title": "Tentative de livraison sans appel",
            "type": "fake_delivery_attempt",
            "direction": "to_delivery",
            "carrier_code": "intigo",
            "target": {"type": "phone", "value": AGENT},
            "incident_date": date.today().isoformat(),
            "text": "Le suivi indique une tentative; aucun appel ce jour-là.",
            "evidence_ids": await evidence_ids(
                api, h["buyer_b"], "call_log", "tracking_screenshot"
            ),
        },
    )
    w.claims["company"] = await file(
        api,
        h["buyer_b"],
        {
            "title": "Colis abîmé à la livraison",
            "type": "parcel_damaged",
            "direction": "to_delivery",
            "carrier_code": "intigo",
            "target": {"type": "carrier", "value": "intigo"},
            "incident_date": date.today().isoformat(),
            "amount": "45.000",
            "text": "Carton écrasé, vase cassé à l'ouverture devant le livreur.",
            "evidence_ids": await evidence_ids(api, h["buyer_b"], "item_photo"),
        },
    )
    # Buyer B -> another store, never reviewed (private).
    w.claims["private"] = await file(
        api,
        h["buyer_b"],
        claim_body(
            await evidence_ids(api, h["buyer_b"], *DIFFERENT_PRODUCT),
            title="Montre jamais envoyée",
            target={"type": "profile", "value": OTHER_STORE},
        ),
    )
    # Buyer -> a third store: published "Non vérifié", then pulled back.
    w.claims["pulled"] = await file(
        api,
        h["buyer"],
        claim_body(
            await evidence_ids(api, h["buyer"], *DIFFERENT_PRODUCT),
            title="Parfum différent de l'annonce",
            target={"type": "profile", "value": PULLED_STORE},
        ),
    )
    for key in ("store", "phone", "s2b", "agent", "company"):
        await approve(api, h["mod"], w.claims[key])
    await published_unverified(session, w.claims["pulled"])
    r = await api.post(
        f"{API}/moderation/claims/{w.claims['pulled']}/final-review",
        json={"decision": "pull_back", "reason": "The store in the chat is another one."},
        headers=h["mod"],
    )
    assert r.status_code == 200, r.text
    for key, claim_id in w.claims.items():
        claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
        if claim.case_number:
            w.cases[key] = claim.case_number

    # The thread: the store answers (names / numbers masked), the buyer's rebuttal uses
    # a label word (it stays private, the author is told).
    await write(
        api,
        h["owner"],
        w.claims["store"],
        "response",
        "Madame Amira, la robe est le modèle lin beige; appelez le 22 111 111.",
        kinds=("tracking_screenshot",),
    )
    await write(
        api, h["buyer"], w.claims["store"], "rebuttal", "Ce vendeur est un menteur, voici la photo."
    )
    return w


async def get(api, url, headers=None, **params):
    return await api.get(url, params=params, headers=headers or {})


# ---------- states (PUB-2) ----------


def pinned_checks(required_pass: bool, confidence: float):
    """The evidence checks, pinned: the required ones pass or not; confidence as given."""

    async def run(session, claim, crypto):
        required = {
            "target_in_evidence",
            "required_evidence",
            "evidence_not_reused",
            "reporter_in_good_standing",
            "facts_only_wording",
        }
        checks = [
            ai_checks.Check(code, required_pass if code in required else False, "pinned", [], 1.0)
            for code in ai_checks.CODES
        ]
        return ai_checks.ChecksResult(checks, confidence, effective_type="different_product")

    return run


async def test_public_states_follow_the_checks_and_the_moderator(
    api, signup, session, verified_stores, monkeypatch
):
    """Every claim starts private (no established reporters). Required checks passed but no
    fast-track -> Non vérifié (public, weight 0, a case number); a required check failed ->
    private; a moderator's final review -> Vérifié (counts) or pulled back (private)."""
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER)  # a brand-new account files like anyone else
    mod, _ = await staff(signup, session, MOD)
    body = claim_body(
        await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
        target={"type": "profile", "value": store.url},
    )
    r = await api.post(f"{API}/claims", json=body, headers=buyer)
    assert (r.json()["visibility"], r.json()["public_state"]) == ("private", None)
    claim_id = uuid.UUID(r.json()["id"])

    monkeypatch.setattr(fasttrack, "run_checks", pinned_checks(True, 0.5))
    assert await fasttrack.analyze_claim(session, claim_id, get_crypto(), wait=False) == (
        "published_unverified"
    )
    await session.commit()
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert public_state(claim) == "unverified" and CASE.match(claim.case_number)
    assert (claim.status, claim.visibility, claim.fast_tracked_at) == (
        "awaiting_response",
        "public",
        None,
    )
    assert claim.ai_checks["decision"] == "published_unverified"
    mine = (await api.get(f"{API}/claims/{claim_id}", headers=buyer)).json()
    assert (mine["public_state"], mine["case_number"]) == ("unverified", claim.case_number)
    # The reported store can read and answer at once.
    theirs = (await api.get(f"{API}/claims/{claim_id}", headers=owner)).json()
    assert theirs["content_hidden"] is False and theirs["public_state"] == "unverified"

    # Weight 0: lookups and the score count it as under review, never as reviewed.
    side = (await api.post(f"{API}/lookup/store", json={"url": store.url})).json()
    side = side["claims_by_buyers"]
    assert (side["under_review"], side["reviewed_total"], side["tier"]) == (1, 0, "under_review")
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    assert (row.tier, row.score) == ("under_review", 0.0)
    page = (await get(api, f"{API}/public/disputes", state="unverified")).json()
    assert [d["case_number"] for d in page["items"]] == [claim.case_number]
    assert page["items"][0]["public_state"] == "unverified"

    # The moderator's final review: confirm -> Vérifié, counts.
    queue = (await api.get(f"{API}/moderation/claims?stage=final_review", headers=mod)).json()
    assert [q["claim"]["id"] for q in queue] == [str(claim_id)]
    assert queue[0]["claim"]["public_state"] == "unverified"
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/final-review",
        json={"decision": "confirm"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert r.json()["public_state"] == "verified"
    thread = (await get(api, f"{API}/public/disputes/{claim.case_number}")).json()
    assert thread["public_state"] == "verified" and thread["verified_at"]
    await TrustScoreService(session).recompute_for_claim(claim_id)
    await session.commit()
    side = (await api.post(f"{API}/lookup/store", json={"url": store.url})).json()
    assert side["claims_by_buyers"]["reviewed_total"] == 1

    # A required check failed: private, no case number, nothing public.
    other = claim_body(
        await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
        target={"type": "profile", "value": OTHER_STORE},
    )
    weak = uuid.UUID(await file(api, buyer, other))
    monkeypatch.setattr(fasttrack, "run_checks", pinned_checks(False, 0.95))
    assert await fasttrack.analyze_claim(session, weak, get_crypto(), wait=False) == "checked"
    await session.commit()
    claim = await session.get(Claim, weak, populate_existing=True)
    assert (claim.status, public_state(claim), claim.case_number) == ("submitted", None, None)

    # Fast-track conditions met -> Revue finale; pulled back -> private again, unlisted.
    monkeypatch.setattr(fasttrack, "run_checks", pinned_checks(True, 1.0))
    assert await fasttrack.analyze_claim(session, weak, get_crypto(), wait=False) == "fast_tracked"
    await session.commit()
    claim = await session.get(Claim, weak, populate_existing=True)
    assert public_state(claim) == "final_review"
    case = claim.case_number
    assert (await get(api, f"{API}/public/disputes/{case}")).json()["public_state"] == (
        "final_review"
    )
    r = await api.post(
        f"{API}/moderation/claims/{weak}/final-review",
        json={"decision": "pull_back", "reason": "The store in the chat is another one."},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert r.json()["public_state"] is None and r.json()["case_number"] is None
    assert (await get(api, f"{API}/public/disputes/{case}")).status_code == 404
    feed = (await get(api, f"{API}/public/disputes")).json()["items"]
    assert case not in [d["case_number"] for d in feed]


async def test_publishing_unverified_can_be_turned_off(api, signup, session, verified_stores):
    from app.models.system import Setting

    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER)
    claim_id = await file(
        api,
        buyer,
        claim_body(
            await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
            target={"type": "profile", "value": store.url},
        ),
    )
    session.add(Setting(key="claims_publish_unverified", value=False))
    await session.commit()
    svc = ModerationService(session, get_crypto())
    assert await svc.publish_unverified(uuid.UUID(claim_id), 0.7, {"checks": []}) is None


# ---------- the projection, masking, files, lists (PUB-1, 3..8, 10) ----------


async def test_public_thread_is_masked_and_anonymous(api, signup, session, verified_stores):
    w = await build(api, signup, session, verified_stores)
    assert set(w.cases) == {"store", "company", "pulled"}  # only stores and companies
    assert all(CASE.match(c) for c in w.cases.values())
    case = w.cases["store"]
    url = f"{API}/public/disputes/{case}"

    guest = (await get(api, url)).json()
    assert (guest["viewer_role"], guest["claim_id"]) == ("guest", None)
    assert guest["claimant"] == {"kind": "buyer", "member_since": datetime.now(UTC).year}
    resp = guest["respondent"]
    assert (resp["kind"], resp["profile_id"], resp["owner_verified"]) == (
        "store",
        str(w.store.id),
        True,
    )
    assert resp["handle"] == w.store.current_handle and resp["verification_kind"] == "social"
    assert (guest["public_state"], guest["status"], guest["answered"]) == (
        "verified",
        "disputed",
        True,
    )
    # Masked: numbers, addresses, the buyer's name; the store's name kept.
    story = guest["story"]
    assert "98 100 200" not in story["text"] and "Ibn Khaldoun" not in story["text"]
    assert "Amira" not in story["text"] and story["text"].count("•••") == 3
    assert [m["kind"] for m in story["masks"]] == ["phone", "address", "name"]
    for m in story["masks"]:
        assert story["text"][m["start"] : m["end"]] == "•••"
    assert guest["title"] == {
        "text": "Robe reçue dans une autre couleur",
        "masks": [],
        "withheld": False,
    }
    assert guest["timeline"][0]["text"]["text"] == "Message au •••, sans réponse"
    # Entries: the opening, the store's answer (masked), the rebuttal (label word: withheld).
    opening, answer, rebuttal = guest["entries"]
    assert [e["side"] for e in guest["entries"]] == ["claimant", "respondent", "claimant"]
    assert answer["text"]["text"] == "Madame •••, la robe est le modèle lin beige; appelez le •••."
    assert (rebuttal["text"]["text"], rebuttal["text"]["withheld"]) == (None, True)
    assert opening["proofs"] == [1, 2, 3] and answer["proofs"] == [4]
    assert [f["number"] for f in guest["files"]] == [1, 2, 3, 4, 5]
    assert all(f["status"] == "awaiting_masking" and f["url"] is None for f in guest["files"])
    assert (guest["claimant_side"]["entries"], guest["claimant_side"]["proofs"]) == (2, 4)
    assert (guest["respondent_side"]["entries"], guest["respondent_side"]["proofs"]) == (1, 1)
    assert guest["last_move"]["kind"] == "rebuttal"
    # The buyer replied last: the store's turn, with its clock (the band shows it).
    assert guest["turn_holder"] == "respondent" and guest["turn_deadline"] is not None

    # The reader's role: a party gets its claim id (Originaux / Vue publique).
    for who, role in (("stranger", "public"), ("buyer", "reporter"), ("owner", "store")):
        body = (await get(api, url, w.h[who])).json()
        assert body["viewer_role"] == role
        assert body["claim_id"] == (w.claims["store"] if role != "public" else None)
    # The author is told what stays private.
    mine = (await api.get(f"{API}/claims/{w.claims['store']}", headers=w.h["buyer"])).json()
    withheld = await session.scalar(
        select(ClaimEntry.id).where(
            ClaimEntry.claim_id == uuid.UUID(w.claims["store"]),
            ClaimEntry.entry_type == "rebuttal",
        )
    )
    assert mine["public_withheld_entry_ids"] == [str(withheld)]
    assert mine["public_title_withheld"] is False and mine["case_number"] == case
    # The parties' thread names the store as the public sees it; no appeal before a decision.
    assert mine["target"] == {
        "kind": "store",
        "name": resp["name"],
        "platform": resp["platform"],
        "slug": resp["slug"],
        "owner_verified": True,
    }
    assert (mine["appeal_until"], mine["appealed"]) == (None, False)

    # Unknown, private and pulled-back claims: 404 (the same answer).
    for missing in ("TL-2000-0001", w.cases["pulled"], "x" * 10):
        assert (await get(api, f"{API}/public/disputes/{missing}")).status_code == 404


async def test_masked_copies_only_after_a_moderator(
    api, signup, session, verified_stores, test_bucket
):
    """Files: public only as the masked copy a moderator confirmed (redacted_key +
    redaction_published_at); never the original, never a copy equal to it."""
    w = await build(api, signup, session, verified_stores)
    case = w.cases["store"]
    proof = f"{API}/public/disputes/{case}/evidence/1"
    assert (await get(api, proof)).json()["error"]["code"] == "not_public"
    # A "reviewed" row pointing at the original (old test helper shape): still never served.
    await session.execute(
        update(Evidence)
        .where(Evidence.id == uuid.UUID(w.real_proof))
        .values(redacted_key=Evidence.storage_key, redaction_published_at=datetime.now(UTC))
    )
    await session.commit()
    assert (await get(api, proof)).status_code == 404
    await session.execute(
        update(Evidence)
        .where(Evidence.id == uuid.UUID(w.real_proof))
        .values(redacted_key=None, redaction_published_at=None, processing_status="done")
    )
    await session.commit()

    r = await api.post(f"{API}/moderation/evidence/{w.real_proof}/publish", headers=w.h["mod"])
    assert r.status_code == 200, r.text
    ev = await session.get(Evidence, uuid.UUID(w.real_proof), populate_existing=True)
    s3 = create_s3_client()
    masked = s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read()
    original = s3.get_object(Bucket=test_bucket, Key=ev.storage_key)["Body"].read()
    r = await get(api, proof)
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert r.content == masked != original
    thread = (await get(api, f"{API}/public/disputes/{case}")).json()
    first = thread["files"][0]
    assert (first["status"], first["url"]) == ("masked", proof)
    assert (await get(api, f"{API}/public/disputes/{case}/evidence/99")).status_code == 404


async def test_feed_tabs_filters_and_lists(api, signup, session, verified_stores):
    w = await build(api, signup, session, verified_stores)
    store_case, company_case = w.cases["store"], w.cases["company"]

    async def cases(url=f"{API}/public/disputes", **params) -> list[str]:
        r = await get(api, url, **params)
        assert r.status_code == 200, r.text
        return [d["case_number"] for d in r.json()["items"]]

    assert sorted(await cases()) == sorted([store_case, company_case])
    assert await cases(tab="unanswered") == [company_case]
    assert sorted(await cases(tab="open")) == sorted([store_case, company_case])
    assert await cases(tab="resolved") == []
    assert await cases(against="company") == [company_case]
    assert await cases(against="store") == [store_case]
    assert await cases(platform="instagram") == [store_case]
    assert await cases(type="parcel_damaged") == [company_case]
    assert await cases(state="final_review") == []
    assert sorted(await cases(state="verified")) == sorted([store_case, company_case])
    # Newest activity first; the cursor pages without repeats.
    first = (await get(api, f"{API}/public/disputes", limit=1)).json()
    assert first["items"][0]["case_number"] == store_case  # the rebuttal is the last move
    second = (await get(api, f"{API}/public/disputes", limit=1, cursor=first["next_cursor"])).json()
    assert [d["case_number"] for d in second["items"]] == [company_case]
    assert second["next_cursor"] is None
    bad = await get(api, f"{API}/public/disputes", cursor="not-a-cursor")
    assert bad.json()["error"]["code"] == "invalid_cursor"
    assert (await get(api, f"{API}/public/disputes", tab="nope")).status_code == 422

    # The card's extras: the claim's first proofs (masked copies only), the store's first words
    # (masked), and "mine" for a party only.
    store_card = first["items"][0]
    assert [p["number"] for p in store_card["proofs"]] == [1, 2, 3]
    assert all(p["url"] is None or "/evidence/" in p["url"] for p in store_card["proofs"])
    assert store_card["reply"]["text"]["text"].startswith("Madame •••")
    assert "98 100 200" not in str(store_card) and store_card["reply"]["proofs"] == 1
    assert store_card["mine"] is None  # a guest
    for who, mine in (("buyer", "reporter"), ("owner", "store"), ("stranger", None)):
        items = (await get(api, f"{API}/public/disputes", w.h[who])).json()["items"]
        assert next(d for d in items if d["case_number"] == store_case)["mine"] == mine

    company = (await get(api, f"{API}/public/disputes")).json()["items"]
    card = next(d for d in company if d["case_number"] == company_case)
    assert (
        card["respondent"]["kind"] == "company" and card["respondent"]["carrier_code"] == "intigo"
    )
    assert card["respondent"]["name"] == "Intigo" and card["amount"] == "45.000"

    # A store's and a company's public disputes (PUB-10).
    assert await cases(f"{API}/public/stores/{w.store.id}/disputes") == [store_case]
    assert await cases(f"{API}/public/companies/intigo/disputes") == [company_case]
    assert await cases(f"{API}/public/companies/aramex/disputes") == []
    assert (await get(api, f"{API}/public/stores/{uuid.uuid4()}/disputes")).status_code == 404
    assert (await get(api, f"{API}/public/companies/nope/disputes")).status_code == 404


async def test_preview_of_the_public_text(api, signup, session, verified_stores):
    w = await build(api, signup, session, verified_stores)
    url = f"{API}/claims/public-preview"
    body = {
        "title": "Robe différente",
        "text": "Je suis Amira, appelez-moi au 22 111 111 ou amira@mail.tn.",
        "timeline": ["La boutique est un arnaqueur"],
    }
    r = await api.post(url, json=body, headers=w.h["buyer"])
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["text"]["text"] == "Je suis •••, appelez-moi au ••• ou •••."
    assert p["masked_kinds"] == ["name", "phone", "email"]
    assert p["timeline"][0]["withheld"] is True and p["timeline"][0]["label_words"] == ["arnaqueur"]
    start, end = p["timeline"][0]["label_spans"][0]
    assert body["timeline"][0][start:end] == "arnaqueur"
    assert p["public_thread"] is None
    # An entry in a claim: both parties' names are masked, the store's handle kept.
    handle = w.store.current_handle
    r = await api.post(
        url,
        json={"text": f"{handle} a remboursé Amira Ben Salah.", "claim_id": w.claims["store"]},
        headers=w.h["owner"],
    )
    assert r.json()["text"]["text"] == f"{handle} a remboursé •••."
    assert r.json()["public_thread"] is True
    r = await api.post(
        url, json={"text": "x", "claim_id": w.claims["store"]}, headers=w.h["stranger"]
    )
    assert r.status_code == 404
    assert (await api.post(url, json={"text": "x"})).status_code == 401


async def test_ai_labelled_names_are_masked_too(api, signup, session, verified_stores, monkeypatch):
    """With a provider on, the names it labels are kept on the claim and masked; a name
    it invents (not in the texts) is ignored."""

    async def ask(session, name, **kw):
        assert name == "public_names" and "<<<DATA" in kw["texts"]
        return types.SimpleNamespace(data={"names": ["Sami", "Nobody Here"]})

    monkeypatch.setattr(text_masking.ai_prompts, "ask", ask)
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER)
    mod, _ = await staff(signup, session, MOD)
    claim_id = await file(
        api,
        buyer,
        claim_body(
            await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
            text="Le livreur (Sami) a dit de voir avec la boutique, rien depuis.",
            target={"type": "profile", "value": store.url},
        ),
    )
    case = (await approve(api, mod, claim_id))["case_number"]
    claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
    assert claim.public_names == ["Sami"]
    story = (await get(api, f"{API}/public/disputes/{case}")).json()["story"]
    assert story["text"] == "Le livreur (•••) a dit de voir avec la boutique, rien depuis."


# ---------- guarantees (PUB-9) ----------


async def test_no_public_dispute_route_leaks(api, signup, session, verified_stores):
    """Walk every public dispute route (signed out, a stranger, another store) with the
    world's real case numbers: never an original file or its key, a buyer's identity, a
    delivery agent, a phone target, a seller->buyer claim, a private or pulled-back claim,
    an id, a label word or a full phone number."""
    w = await build(api, signup, session, verified_stores)
    other_store, other_id = await signup("55123666")
    await verified_stores.add(uuid.UUID(other_id))

    claims = {k: await session.get(Claim, uuid.UUID(v)) for k, v in w.claims.items()}
    evidence = list(await session.scalars(select(Evidence)))
    entries = list(await session.scalars(select(ClaimEntry)))
    from app.models.users import User

    buyers = [await session.get(User, uuid.UUID(w.users[k])) for k in ("buyer", "buyer_b")]
    markers = [str(c.id) for c in claims.values()]
    markers += [str(c.target_identifier_id) for c in claims.values()]
    markers += [str(c.target_cluster_id) for c in claims.values()]
    markers += [str(e.id) for e in evidence] + [e.storage_key for e in evidence]
    markers += [str(e.id) for e in entries] + ["redacted/"]
    markers += [w.users[k] for k in ("buyer", "buyer_b", "owner", "mod")]
    markers += [u.nickname for u in buyers] + ["Amira", "Karim", "Trabelsi", "example.test"]
    markers += ["Ibn Khaldoun", "menteur"]  # an address, a label word (unmasked text)
    markers += [claims[k].title for k in ("phone", "s2b", "agent", "private", "pulled")] + [
        "other.shop.tn",
        "pulled.shop.tn",
    ]
    known = phone_pattern([BUYER, BUYER_B, SELLER, AGENT, STORE_PHONE_IN_TEXT, OWNER])

    ids = {
        "case_number": [w.cases["store"], w.cases["company"], w.cases["pulled"]],
        "number": ["1", "4"],
        "profile_id": [str(w.store.id)],
        # a store page's own route also accepts a profile id in place of the short name
        "slug": [str(w.store.id), "no-such-store"],
        "code": ["intigo"],
    }
    routes = [
        (path, op)
        for method, path, op in await operations(api)
        if method == "GET"
        and (
            path.startswith(f"{API}/public/disputes")
            or (
                path.endswith("/disputes")
                and path.startswith((f"{API}/public/stores/", f"{API}/public/companies/"))
            )
        )
    ]
    # feed, one dispute, its masked proofs, "why it is in the feed" (HOME-6), a store's (by profile
    # id, and on its page by short name) and a company's disputes
    assert len(routes) == 7, [p for p, _ in routes]
    seen = []
    for headers in (None, w.h["stranger"], other_store):
        for path, op in routes:
            names = [p["name"] for p in op.get("parameters", []) if p["in"] == "path"]
            combos = [{}]
            for n in names:
                combos = [{**c, n: v} for c in combos for v in param_values(path, n, ids)]
            for combo in combos:
                r = await api.get(path.format(**combo), headers=headers or {})
                seen.append(seen_of(f"GET {path}", r))
    assert {s.route for s in seen if s.status == 200} >= {f"GET {p}" for p, _ in routes} - {
        f"GET {API}/public/disputes/{{case_number}}/evidence/{{number}}"
    }
    assert [s.url for s in seen if s.status >= 500] == []
    for s in seen:
        raw = json.dumps(s.data, ensure_ascii=False) if s.data is not None else s.text
        assert [m for m in markers if m and m in raw] == [], s.url
        assert phone_leaks(raw, s.data, known) == [], s.url
        assert label_hits(s.data) == [], s.url
        if isinstance(s.data, dict) and "viewer_role" in s.data:
            assert s.data["claim_id"] is None  # not a party: never the uuid


@pytest.mark.parametrize("state", ["unverified", "final_review", "verified"])
async def test_state_filter_values(api, state):
    r = await api.get(f"{API}/public/disputes", params={"state": state})
    assert r.status_code == 200 and r.json() == {"items": [], "next_cursor": None}


async def test_trust_score_row_for_unverified_only(api, signup, session, verified_stores):
    """A store with only a "Non vérifié" dispute: tier under_review, score 0 (never a level)."""
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER)
    claim_id = await file(
        api,
        buyer,
        claim_body(
            await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
            target={"type": "profile", "value": store.url},
        ),
    )
    await published_unverified(session, claim_id)
    await TrustScoreService(session).recompute_for_claim(uuid.UUID(claim_id))
    await session.commit()
    row = await session.scalar(select(TrustScore).where(TrustScore.side == "seller"))
    assert (row.tier, row.score) == ("under_review", 0.0)
