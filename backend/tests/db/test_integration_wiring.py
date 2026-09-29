"""Integration glue between modules: admin checks on module settings, /me preferences,
community media cleanup and store-photo embeddings, viewer "reported" flag, batched
lookup facts, claim summary fast-track flags, shared optional sign-in."""

import hashlib
import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select, update

import tests.db.test_community_core as core
from app.api.v1.claims import ClaimSummaryOut
from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.community import ContentReport, Media
from app.models.images import Image
from app.models.users import User
from app.services import embeddings, imaging
from app.services.ai.community_ai import analyze_media
from app.services.community.media import MediaService, cleanup_orphans, media_keys
from app.services.lookup import LookupService, SideFacts
from app.storage import create_s3_client
from tests.db.test_community_core import API, new_post, upload_media
from tests.images import make_image

# Community fixtures shared with the core tests (members, a community, relaxed limits).
member = core.member
community = core.community
relaxed_limits = core.relaxed_limits

# ---------- admin: module settings are checked like core ones ----------


async def test_admin_checks_module_settings(api, member):
    admin, _ = await member(role="admin")

    async def put(key, value):
        return await api.put(f"{API}/admin/settings/{key}", json={"value": value}, headers=admin)

    r = await put("community_new_account_limit_factor", 1.5)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_setting"
    assert (await put("ai_fast_track_threshold", 2)).status_code == 422
    assert (await put("ai_fast_track_threshold", 0.95)).status_code == 200
    r = await put("community_label_words_action", "maybe")
    assert r.status_code == 422 and "block, warn" in r.json()["error"]["message"]
    assert (await put("community_label_words_action", "warn")).status_code == 200
    r = await put("ai_task_risk", {"fast_track": "low", "help_answer": "sometimes"})
    assert r.status_code == 422
    assert (await put("community_media_orphan_hours", 0)).status_code == 422


# ---------- /me preferences ----------


async def test_me_preferences_merge_and_feed(api, member, community):
    user, _ = await member()
    me = (await api.get(f"{API}/me", headers=user)).json()
    assert me["preferences"] == {"personalization": True}
    r = await api.patch(f"{API}/me", json={"preferences": {"personalization": False}}, headers=user)
    assert r.status_code == 200 and r.json()["preferences"]["personalization"] is False
    # Other fields keep the preference (merge, not replace).
    r = await api.patch(f"{API}/me", json={"display_name": "Amira B."}, headers=user)
    assert r.json()["preferences"]["personalization"] is False
    feed = (await api.get(f"{API}/feed", params={"tab": "for_you"}, headers=user)).json()
    assert feed["personalized"] is False


# ---------- community media: cleanup and embeddings ----------


async def test_cleanup_deletes_only_orphan_media(session, member, test_bucket):
    _, uid = await member()
    user_id = uuid.UUID(uid)
    s3 = create_s3_client()
    now = datetime.now(UTC)

    def row(status: str, age: timedelta, **extra) -> Media:
        m = Media(
            uploader_user_id=user_id,
            storage_key="",
            mime="image/jpeg",
            size_bytes=10,
            status=status,
            created_at=now - age,
            **extra,
        )
        m.id = uuid.uuid4()
        m.storage_key = f"media/{m.id}.jpg" if status == "ready" else f"media/{user_id}/{m.id}"
        return m

    old_pending = row("pending_upload", timedelta(hours=30))
    old_rejected = row("rejected", timedelta(hours=30))
    old_ready = row("ready", timedelta(days=8))
    fresh_pending = row("pending_upload", timedelta(hours=2))
    fresh_ready = row("ready", timedelta(days=2))
    rows = [old_pending, old_rejected, old_ready, fresh_pending, fresh_ready]
    session.add_all(rows)
    await session.commit()
    for m in (old_pending, old_ready):
        s3.put_object(Bucket=test_bucket, Key=m.storage_key, Body=b"x")

    assert await cleanup_orphans(session, s3, test_bucket) == 3
    await session.commit()
    left = set(await session.scalars(select(Media.id)))
    assert left == {fresh_pending.id, fresh_ready.id}
    listed = s3.list_objects_v2(Bucket=test_bucket, Prefix="media/").get("Contents", [])
    gone = media_keys(old_pending) | media_keys(old_ready)
    assert not {o["Key"] for o in listed} & gone
    assert await cleanup_orphans(session, s3, test_bucket) == 0


async def test_store_photo_embedding_finds_a_similar_original(
    api, member, session, verified_stores, community, monkeypatch, test_bucket
):
    """The request matches sha256 + pHash only; the worker adds the image embedding
    and matches again, so a different file of the same product photo is found too."""
    _, victim_id = await member()
    copier, copier_id = await member()
    victim_store = await verified_stores.add(uuid.UUID(victim_id))
    copier_store = await verified_stores.add(uuid.UUID(copier_id))
    vector = [1.0] + [0.0] * 511
    original = imaging.open_image(make_image(seed=21, size=(640, 480)))
    session.add(
        Image(
            source="original",
            status="indexed",
            profile_id=victim_store.id,
            owner_user_id=uuid.UUID(victim_id),
            sha256=hashlib.sha256(b"another file").digest(),
            phash=imaging.phash64(original),
            width=640,
            height=480,
            embedding=vector,
            embedding_model="test",
        )
    )
    await session.commit()

    media = (await upload_media(api, copier, make_image(seed=99, size=(640, 480)))).json()
    post = await new_post(
        api,
        copier,
        kind="store_post",
        title="Brand new bag",
        price="45",
        media_ids=[media["id"]],
        store_profile_id=str(copier_store.id),
    )
    assert post["media"][0]["facts"] is None  # not the same file, pHash far

    monkeypatch.setattr(embeddings, "enabled", lambda: True)
    monkeypatch.setattr(embeddings, "embed", lambda img: vector)
    svc = MediaService(session, None, create_s3_client(), None, test_bucket)
    media_id = uuid.UUID(media["id"])
    assert await svc.embed_store_photo(media_id) == "embedded"
    row = await session.get(Media, media_id)
    image = await session.get(Image, row.image_id)
    assert image.embedding is not None
    fact = row.facts["registered_original_of"]
    assert fact["handle"] == victim_store.current_handle and fact["match"] == "similar"
    assert await analyze_media(session, media_id) == "done"
    await session.commit()
    report = await session.scalar(
        select(ContentReport).where(ContentReport.target_id == uuid.UUID(post["id"]))
    )
    assert report is not None and report.source == "ai" and report.reason_code == "scam_ad"
    # Already embedded: nothing to do again.
    assert await svc.embed_store_photo(media_id) == "skipped"


# ---------- viewer flag: already reported ----------


async def test_viewer_sees_what_they_reported(api, member, community):
    author, _ = await member()
    reader, _ = await member()
    post = await new_post(api, author)
    assert post["viewer"]["reported"] is False
    r = await api.post(
        f"{API}/content-reports",
        json={"target_type": "post", "target_id": post["id"], "reason": "spam"},
        headers=reader,
    )
    assert r.status_code in (200, 201), r.text
    seen = (await api.get(f"{API}/posts/{post['id']}", headers=reader)).json()
    assert seen["viewer"]["reported"] is True
    assert (await api.get(f"{API}/posts/{post['id']}", headers=author)).json()["viewer"][
        "reported"
    ] is False
    feed = (await api.get(f"{API}/feed", params={"tab": "latest"}, headers=reader)).json()
    assert feed["items"][0]["viewer"]["reported"] is True


# ---------- batched lookup facts ----------


async def test_side_facts_many_matches_single_lookups(session, redis):
    lookup = LookupService(session, redis, get_crypto())
    unknown = uuid.uuid4()
    many = await lookup.side_facts_many([None, unknown, unknown], "buyer_to_seller")
    assert list(many) == [unknown]
    assert many[unknown] == SideFacts() == await lookup._facts(unknown, "buyer_to_seller")
    assert await lookup._facts(None, "buyer_to_seller") == SideFacts()


# ---------- claim summaries say when a claim was fast-tracked ----------


def test_claim_summary_fast_track_flags():
    base = {
        "id": uuid.uuid4(),
        "title": "Paid by D17, parcel never sent",
        "direction": "buyer_to_seller",
        "status": "awaiting_response",
        "visibility": "public",
        "incident_date": date(2026, 9, 1),
        "currency": "TND",
        "created_at": datetime.now(UTC),
    }
    fast = ClaimSummaryOut.of(Claim(**base, fast_tracked_at=datetime.now(UTC)))
    assert fast.fast_tracked and fast.final_review_pending
    confirmed = ClaimSummaryOut.of(
        Claim(**base, fast_tracked_at=datetime.now(UTC), reviewed_by=uuid.uuid4())
    )
    assert confirmed.fast_tracked and not confirmed.final_review_pending
    plain = ClaimSummaryOut.of(Claim(**base))
    assert not plain.fast_tracked and not plain.final_review_pending


# ---------- shared optional sign-in ----------


async def test_optional_sign_in_is_shared(api, member, community, session):
    """Community pages and the assistant use the same optional sign-in (app.api.deps):
    no token = signed out, a bad token = 401, a suspended account still reads."""
    bad = {"Authorization": "Bearer not-a-token"}
    chat = f"{API}/ai/assistant/conversations/{uuid.uuid4()}"
    assert (await api.get(f"{API}/communities")).status_code == 200
    assert (await api.get(f"{API}/communities", headers=bad)).status_code == 401
    assert (await api.get(chat, headers=bad)).status_code == 401
    user, uid = await member()
    await session.execute(update(User).where(User.id == uuid.UUID(uid)).values(status="suspended"))
    await session.commit()
    assert (await api.get(f"{API}/communities", headers=user)).status_code == 200
    assert (await api.get(chat, headers=user)).status_code == 404  # signed in, no such chat


# ---------- staff view of a claim: active staff only ----------


async def test_suspended_moderator_loses_the_staff_view(api, signup, session):
    from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

    buyer, _ = await signup("22111111")
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=buyer)
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    mod, mod_id = await signup("22999999")
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    mod, _ = await signup("22999999")  # new token with the role
    assert (await api.get(f"{API}/claims/{claim_id}", headers=mod)).status_code == 200
    await session.execute(update(User).where(User.id == mod_id).values(status="suspended"))
    await session.commit()
    r = await api.get(f"{API}/claims/{claim_id}", headers=mod)
    assert r.status_code == 404


# ---------- staff evidence review shows what was read ----------


async def test_staff_evidence_review_shows_the_reading(api, signup, session):
    from app.models.claims import Evidence
    from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

    buyer, _ = await signup("22111111")
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=buyer)
    assert r.status_code == 201, r.text
    ev = await session.get(Evidence, uuid.UUID(ids[2]))
    ev.ocr_text = "Chat with +216 98 765 432\npaid 150 DT on 12/09/2026"
    ev.extracted_fields = {
        "ocr": {"engine": "rapid", "words": []},
        "reading": {
            "external": {
                "provider": "gemini",
                "model": "gemini-flash-latest",
                "description": "A chat screenshot.",
            }
        },
    }
    await session.commit()
    mod, mod_id = await signup("22999999")
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    mod, _ = await signup("22999999")

    r = await api.get(f"{API}/moderation/evidence/{ids[2]}", headers=mod)
    assert r.status_code == 200, r.text
    reading = r.json()["reading"]
    assert reading["sources"] == ["ocr/rapid", "gemini/gemini-flash-latest"]
    assert reading["description"] == "A chat screenshot."
    assert "+21698765432" in reading["phones"] and "2026-09-12" in reading["dates"]
    assert any(a["value"] == "150.000" for a in reading["amounts"])
    other = (await api.get(f"{API}/moderation/evidence/{ids[0]}", headers=mod)).json()
    assert other["reading"] is None  # nothing read (yet)


# ---------- composer hints (low-risk local AI) ----------


async def test_composer_hints_suggest_community_and_answered_posts(api, member, session):
    from app.models.ai import AiFeedback, AiPrediction

    admin, _ = await member(role="admin")
    for slug, name in (("fashion", "Fashion"), ("delivery", "Delivery")):
        r = await api.post(f"{API}/communities", json={"slug": slug, "name": name}, headers=admin)
        assert r.status_code == 201, r.text
    author, _ = await member()
    helper, _ = await member()
    q = await new_post(
        api,
        author,
        community="delivery",
        kind="question",
        title="Livreur ma rajja3ch flous el COD",
        body="El livreur mta3 colis ma rajja3ch el flous mta3 el commande, chnoua na3mel?",
    )
    r = await api.post(
        f"{API}/posts/{q['id']}/comments",
        json={"body": "Ab3ath reclamation lel sharika w 7ot el bon de livraison."},
        headers=helper,
    )
    assert r.status_code == 201, r.text
    await new_post(
        api, author, community="fashion", title="Taille Nike 42", body="Nike taille petit?"
    )

    user, _ = await member()
    r = await api.post(
        f"{API}/community/composer-hints",
        json={"title": "Livreur ma rajja3ch el flous", "body": "COD mta3 commande"},
        headers=user,
    )
    assert r.status_code == 200, r.text
    hints = r.json()
    assert hints["engine"] == "local"
    assert hints["communities"][0]["community"]["slug"] == "delivery"
    assert hints["similar"][0]["id"] == q["id"] and hints["similar"][0]["counts"]["comments"] == 1
    tasks = set(await session.scalars(select(AiPrediction.task)))
    assert {"community_suggest", "similar_question"} <= tasks
    assert await session.scalar(select(AiFeedback.id).where(AiFeedback.signal == "ai_route"))

    short = await api.post(f"{API}/community/composer-hints", json={"title": "hi"}, headers=user)
    assert short.json() == {"communities": [], "similar": [], "engine": "rules"}
    signed_out = await api.post(f"{API}/community/composer-hints", json={"title": "x"})
    assert signed_out.status_code == 401


def test_case_view_shows_who_answered_the_fast_track_question():
    from app.api.v1.moderation_claims import AiChecksOut

    checks = {"version": "checks@v1", "checks": [], "confidence": 0.95}
    assert AiChecksOut.of(Claim(ai_checks=checks)).route is None
    route = {"engine": "teacher", "reason": "high_risk", "teacher_label": "ok"}
    routed = {**checks, "route": route}
    out = AiChecksOut.of(Claim(ai_checks=routed))
    assert out.route.engine == "teacher" and out.route.teacher_label == "ok"


async def test_low_risk_local_tasks_are_counted(api, member, community, session):
    """Label hints while typing and the personalized feed are AI tasks the local side
    answers at once; each call is logged for the dashboard (router ai_route rows)."""
    from app.models.ai import AiFeedback, AiPrediction

    user, _ = await member()
    r = await api.post(
        f"{API}/content-check", json={"text": "this seller is a na9ab"}, headers=user
    )
    assert r.status_code == 200 and r.json()["label_words"]
    feed = (await api.get(f"{API}/feed", params={"tab": "for_you"}, headers=user)).json()
    assert feed["personalized"] is True
    await api.get(f"{API}/feed", params={"tab": "for_you"})  # signed out: plain hot, no log
    tasks = list(await session.scalars(select(AiPrediction.task).order_by(AiPrediction.task)))
    assert tasks == ["feed_personalize", "label_hint"]
    routes = list(
        await session.scalars(select(AiFeedback.detail).where(AiFeedback.signal == "ai_route"))
    )
    assert {d["task"] for d in routes} == {"feed_personalize", "label_hint"}
    assert all(d["engine"] == "local" for d in routes)


async def test_evidence_reading_is_staff_only(api, signup, session):
    """The AI reading of a file (description, phones, amounts...) is for staff: the
    uploader's own views never carry it, and the staff route refuses everyone else."""
    from app.models.claims import Evidence
    from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

    buyer, _ = await signup("22111111")
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=buyer)
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    ev = await session.get(Evidence, uuid.UUID(ids[2]))
    ev.ocr_text = "Chat with +216 98 765 432"
    ev.extracted_fields = {
        "reading": {
            "external": {"provider": "gemini", "model": "m", "description": "A secret chat."},
            "merged": {"phones": ["+21698765432"], "handles": [], "links": [], "dates": []},
        }
    }
    await session.commit()

    own = await api.get(f"{API}/claims/{claim_id}", headers=buyer)
    assert own.status_code == 200, own.text
    assert "reading" not in own.text and "A secret chat." not in own.text
    assert "98765432" not in own.text
    staff_route = f"{API}/moderation/evidence/{ids[2]}"
    assert (await api.get(staff_route, headers=buyer)).status_code == 403
    assert (await api.get(staff_route)).status_code == 401
