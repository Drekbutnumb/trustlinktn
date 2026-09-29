"""Internal AI models (a2): first-use training, predictions + log, direction filter,
accusation detector, help intents, similarity, real labels, the learning loop, the
external AI as teacher (silver labels, agreement, quota saving) and the dashboard API."""

import time
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback, AiModel, AiPrediction, AssistantMessage, DerjaTerm
from app.models.claims import Claim, ClaimType
from app.models.community import Community, ContentReport, Post
from app.models.system import AuditLog, Setting
from app.models.users import User
from app.services.ai import derja, internal, registry, similarity, teacher, training
from app.storage import create_s3_client
from tests.db.test_moderation import file

BUYER, MOD, ADMIN, OTHER = "22110001", "22110002", "22110003", "22110004"
AI = "/api/v1/ai/admin"


@pytest.fixture(autouse=True)
def model_store(test_bucket):
    """Models go to the test bucket; no model or index survives from another test."""
    registry.use_store(bucket=test_bucket)
    registry.reset_caches()
    similarity.reset()
    teacher.reset()
    derja._live = None
    yield
    registry.use_store()
    registry.reset_caches()
    similarity.reset()
    teacher.reset()
    derja._live = None


async def as_role(signup, session, phone: str, role: str) -> tuple[dict, str]:
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code=role))
    await session.commit()
    headers, _ = await signup(phone)  # new token with the role
    return headers, user_id


async def delivery_types(session, role: str | None = None) -> set[str]:
    """Types a delivery report may have: to_delivery ones + "either" ones (like the
    claims service and the moderation form)."""
    rows = (
        await session.execute(
            select(ClaimType.code, ClaimType.reporter_roles).where(
                ClaimType.direction.in_(("to_delivery", "either")), ClaimType.active.is_(True)
            )
        )
    ).all()
    return {c for c, roles in rows if role is None or roles is None or role in roles}


# ---------- the models ----------


async def test_first_use_trains_predicts_and_logs(session, test_bucket):
    target = uuid.uuid4()
    pred = await internal.classify_claim_type(
        session,
        "Khallast 120dt b D17 lel page w ma wsolni chay, ba3d bloquini",
        target_type="claim",
        target_id=target,
    )
    await session.commit()
    assert pred is not None
    assert (pred.model, pred.label) == ("claim_type@v1", "paid_not_received")
    assert 0.5 < pred.confidence <= 1 and next(iter(pred.scores)) == pred.label
    assert pred.explanation and "D17" in pred.explanation  # the user's own words

    row = await session.scalar(select(AiModel).where(AiModel.name == "claim_type"))
    assert row.active and row.version == 1 and row.samples > 400
    m = row.metrics
    assert m["classes"] == 17 and m["samples_seed"] > 400 and m["samples_real"] == 0
    assert 0.4 < m["macro_f1"] <= 1 and m["fingerprint"] and m["per_class"]
    assert row.notes.startswith("first use")
    create_s3_client().head_object(Bucket=test_bucket, Key=row.storage_key)  # stored
    # The starter glossary went into the table at the first training.
    assert await session.scalar(select(func.count()).select_from(DerjaTerm)) > 500

    log = await session.get(AiPrediction, pred.prediction_id)
    assert (log.task, log.source, log.model) == ("claim_type", "internal", "claim_type@v1")
    assert (log.target_type, log.target_id) == ("claim", target)
    assert log.output["label"] == pred.label and log.output["input_preview"].startswith("Khal")

    # Loaded once, then fast (the contract: well under 50 ms; loose bound for CI).
    started = time.perf_counter()
    again = await internal.classify_claim_type(
        session, "Commandit sabbat pointure 42 jani 40", log=False
    )
    assert (time.perf_counter() - started) < 0.25
    assert again.prediction_id is None and again.label == "wrong_variant"


async def test_claim_type_follows_direction_and_reporter_role(session):
    text = "El colis wsel mkasser w el carton mbalel"
    pred = await internal.classify_claim_type(session, text, direction="to_delivery")
    delivery = await delivery_types(session)
    assert pred.label in delivery and set(pred.scores) <= delivery
    assert abs(sum(pred.scores.values()) - 1) < 0.01  # renormalized on the allowed types

    pred = await internal.classify_claim_type(
        session,
        "El client confirma w ki ja el livreur refusa el colis",
        direction="seller_to_buyer",
    )
    assert pred.label == "refused_on_delivery"
    assert set(pred.scores) == {"refused_on_delivery", "return_manipulation", "fake_listing"}

    pred = await internal.classify_claim_type(
        session,
        "La société ne m'a pas versé l'argent",
        direction="to_delivery",
        reporter_role="buyer",
    )
    assert set(pred.scores) == await delivery_types(session, "buyer")
    assert "cod_not_remitted" not in pred.scores  # a store-only type

    # A deactivated type is never suggested (even by a model trained with it).
    await session.execute(
        update(ClaimType).where(ClaimType.code == "fake_listing").values(active=False)
    )
    await session.commit()
    registry.reset_caches()
    try:
        pred = await internal.classify_claim_type(
            session,
            "Les photos de l'annonce sont prises sur AliExpress",
            direction="buyer_to_seller",
        )
        assert "fake_listing" not in pred.scores
    finally:
        await session.execute(
            update(ClaimType).where(ClaimType.code == "fake_listing").values(active=True)
        )
        await session.commit()


async def test_accusation_detector(session):
    pred = await internal.detect_accusation(
        session, "Rod belkom, hetha nassab w sarrak, ma tochriwch men 3andou"
    )
    assert pred.label == "accusation" and pred.flagged and pred.confidence > 0.6
    assert {"nassab", "sarrak"} & set(pred.explanation)

    pred = await internal.detect_accusation(
        session, "Le colis est arrivé avec 3 jours de retard, voici le suivi"
    )
    assert pred.label == "neutral" and not pred.flagged

    pred = await internal.detect_accusation(session, "ya bhim ma tefhem chay")
    assert pred.label == "insult" and pred.flagged

    # One accusing sentence in a long friendly post still counts.
    pred = await internal.detect_accusation(
        session,
        "Bonjour à tous. J'ai commandé une robe la semaine dernière. La livraison a pris "
        "quatre jours et le livreur était poli. Mais franchement ce vendeur est un escroc "
        "et un voleur.",
    )
    assert pred.flagged and pred.score("accusation") > pred.score("neutral")

    # Arabic script, never seen as written in the seeds.
    pred = await internal.detect_accusation(session, "صاحب الصفحة هذا نصاب و سارق")
    assert pred.label == "accusation"


async def test_help_intent_and_normalizer(session):
    assert (await internal.help_intent(session, "aslema")).label == "greeting"
    pred = await internal.help_intent(session, "kifech na3mel réclamation 3la page?")
    assert pred.label == "file_claim"
    pred = await internal.help_intent(session, "chkoun ychouf les preuves mte3i?")
    assert pred.label == "privacy"
    intents = internal.help_intents()
    assert {"check_store", "file_claim", "delivery", "greeting"} <= set(intents)
    assert all(intents.values())  # every intent has a description
    assert internal.normalize_derja("Ma3andich FLOUSS!!!") == "maaandich flous"
    assert await internal.help_intent(session, "   ") is None  # nothing to classify


async def test_similar_posts(api, signup, session):
    _, user_id = await signup(BUYER)
    community = Community(slug="shoes", name="Shoes")
    session.add(community)
    await session.flush()

    def post(title: str, kind: str = "store_post", price: str | None = "150", **kw) -> Post:
        p = Post(
            community_id=community.id,
            author_user_id=user_id,
            kind=kind,
            title=title,
            body=kw.pop("body", ""),
            price=Decimal(price) if price is not None else None,
            **kw,
        )
        session.add(p)
        return p

    nike1 = post("Sabbat Nike Air Force blanc pointure 42", body="Original, livraison partout")
    nike2 = post("Nike Air Force 1 blanche taille 41", price="180")
    post("Robe de soirée rouge longue")
    post("Casque bluetooth JBL")
    hidden = post("Nike Air Force blanc 42 promo", status="hidden")
    talk = post("Nike Air Force blanc, des avis?", kind="discussion", price=None)
    await session.commit()

    found = await internal.similar(session, "posts", "nike air force blanc 43", limit=5)
    ids = [f.id for f in found]
    assert set(ids[:3]) == {nike1.id, nike2.id, talk.id} and hidden.id not in ids
    assert all(0 < f.score <= 1 for f in found) and found == sorted(found, key=lambda f: -f.score)

    found = await internal.similar(
        session, "posts", "nike air force blanc", post_kind="store_post", exclude_id=nike1.id
    )
    assert [f.id for f in found] == [nike2.id]
    assert found[0].meta["price"] == 180.0 and found[0].meta["post_kind"] == "store_post"
    assert await internal.similar(session, "posts", "frigo") == []

    # A new post changes the index (rebuilt on the next search).
    nike3 = post("Nike Air Force blanc neuve")
    await session.commit()
    found = await internal.similar(session, "posts", "nike air force blanc", post_kind="store_post")
    assert nike3.id in [f.id for f in found]


async def test_similar_claims(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    found = await internal.similar(
        session, "claims", "I received a plastic bag instead of the leather bag in the photos"
    )
    assert [str(f.id) for f in found] == [claim_id]
    assert found[0].meta["status"] == "submitted" and found[0].meta["direction"]
    again = await internal.similar(
        session, "claims", "Bag not as shown, plastic bag", exclude_id=uuid.UUID(claim_id)
    )
    assert again == []


# ---------- learning from real labels ----------


async def test_real_labels_feed_training(api, signup, session):
    buyer, buyer_id = await signup(BUYER)
    claim_id = await file(api, buyer, type=None, title="Paid by D17, nothing came")
    # A moderator classifies the free-form claim.
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(claim_type_code="paid_not_received", classified_by="moderator")
    )
    # Community content: removed for accusation / kept after a report.
    community = Community(slug="general", name="General")
    session.add(community)
    await session.flush()
    accusing = Post(
        community_id=community.id,
        author_user_id=buyer_id,
        kind="discussion",
        title="Rod belkom",
        body="Hal page hethi kollha 7allaba",
    )
    fine = Post(
        community_id=community.id,
        author_user_id=buyer_id,
        kind="discussion",
        title="Delivery took 5 days",
        body="Parcel arrived late but fine",
    )
    session.add_all([accusing, fine])
    await session.flush()
    session.add_all(
        [
            ContentReport(
                target_type="post",
                target_id=accusing.id,
                reason_code="accusation",
                status="actioned",
            ),
            ContentReport(
                target_type="post", target_id=fine.id, reason_code="accusation", status="dismissed"
            ),
        ]
    )
    # The assistant: a helpful answer for "check_store".
    conv, asked = uuid.uuid4(), datetime.now(UTC) - timedelta(minutes=5)
    question = AssistantMessage(
        conversation_id=conv,
        role="user",
        content="nthabbet fi page Tayara kifech?",
        created_at=asked,
    )
    answer = AssistantMessage(
        conversation_id=conv,
        role="assistant",
        content="Paste the link...",
        meta={"intent": "check_store", "engine": "internal"},
        created_at=asked + timedelta(seconds=1),
    )
    session.add_all([question, answer])
    await session.flush()
    session.add(
        AiFeedback(
            signal="assistant_helpful",
            target_type="assistant_message",
            target_id=answer.id,
            detail={"helpful": True, "intent": "check_store"},
        )
    )
    await session.commit()

    claims = await training.real_samples(session, "claim_type")
    assert any(label == "paid_not_received" and "D17" in text for text, label in claims)
    samples = await training.real_samples(session, "accusation")
    content = {t.splitlines()[0]: label for t, label in samples}
    assert content == {"Rod belkom": "accusation", "Delivery took 5 days": "neutral"}
    assert await training.real_samples(session, "help_intent") == [
        ("nthabbet fi page Tayara kifech?", "check_store")
    ]

    result = await training.train_model(session, "claim_type", notes="test")
    await session.commit()
    assert result.row.metrics["samples_real"] == 1 and result.activated
    assert result.row.version == 1 and result.reason == "first version"


async def test_warm_and_nightly_jobs(engine, session):
    def factory() -> AsyncSession:
        return AsyncSession(engine, expire_on_commit=False)

    ctx = {"session_factory": factory}
    warmed = await training.warm_models_job(ctx)
    assert set(warmed) == {"claim_type", "accusation", "help_intent"}
    assert set(warmed.values()) == {"first version"}, warmed
    assert (await training.warm_models_job(ctx)) == {n: "already active" for n in warmed}

    nightly = await training.retrain_models_job(ctx)  # nothing new since v1
    assert nightly == {n: "no new data since the active version" for n in warmed}

    # The new version must win whatever the new holdout split gives (tested elsewhere).
    session.add(Setting(key="ai_activation_tolerance", value=1.0))
    session.add(
        AiFeedback(
            signal=training.EXAMPLE_SIGNAL,
            target_type="ai_model",
            detail={
                "model": "accusation",
                "text": "hethi page mta3 7allaba",
                "label": "accusation",
            },
        )
    )
    await session.commit()
    nightly = await training.retrain_models_job(ctx)
    assert nightly["accusation"].startswith("activated: macro-F1")
    assert nightly["claim_type"] == "no new data since the active version"
    versions = await registry.versions(session, "accusation")
    assert [v.version for v in versions] == [2, 1] and versions[0].active
    assert versions[0].metrics["samples_real"] == 1


# ---------- the dashboard API ----------


async def test_dashboard_access_and_overview(api, signup, session):
    user, _ = await signup(OTHER)
    mod, _ = await as_role(signup, session, MOD, "moderator")
    assert (await api.get(f"{AI}/overview", headers=user)).status_code == 403
    assert (await api.get(f"{AI}/overview")).status_code == 401

    r = await api.get(f"{AI}/overview", headers=mod)
    assert r.status_code == 200, r.text
    body = r.json()
    assert [m["name"] for m in body["models"]] == ["claim_type", "accusation", "help_intent"]
    assert all(m["status"] == "not_trained" and m["active"] is None for m in body["models"])
    assert body["fast_track"]["fast_tracked"] == 0 and body["fast_track"]["threshold"] == 0.9
    assert body["glossary"]["seed_terms"] > 500
    assert body["providers"] is None or "providers" in body["providers"]

    claim_type = next(m for m in body["models"] if m["name"] == "claim_type")
    assert len(claim_type["labels"]) == 17 and claim_type["labels"][0]["description"]

    r = await api.get(f"{AI}/models/nope", headers=mod)
    assert r.status_code == 404 and r.json()["error"]["code"] == "model_not_found"


async def test_dashboard_retrain_activate_and_playground(api, signup, session):
    mod, _ = await as_role(signup, session, MOD, "moderator")
    admin, admin_id = await as_role(signup, session, ADMIN, "admin")

    # Playground on a never-trained model: trained on first use, then logged.
    r = await api.post(
        f"{AI}/models/accusation/predict", json={"text": "hetha nassab!"}, headers=mod
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["prediction"]["label"] == "accusation" and body["version"] == 1
    assert body["normalized"] == "hetha nassab" and body["prediction"]["prediction_id"]
    assert body["prediction"]["scores"][0]["label"] == "accusation"

    assert (await api.post(f"{AI}/models/accusation/retrain", headers=mod)).status_code == 403
    r = await api.post(f"{AI}/models/accusation/retrain", headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["activated"] and r.json()["version"]["version"] == 2
    assert r.json()["version"]["trained_by"] == admin_id

    # A version that does worse than the active one is kept inactive.
    v2 = await session.scalar(
        select(AiModel).where(AiModel.name == "accusation", AiModel.version == 2)
    )
    v2.metrics = {**v2.metrics, "macro_f1": 1.0}
    await session.commit()
    r = await api.post(f"{AI}/models/accusation/retrain", headers=admin)
    assert not r.json()["activated"] and r.json()["reason"].startswith("kept inactive")
    assert r.json()["version"]["metrics"]["compared_with"] == {"version": 2, "macro_f1": 1.0}

    r = await api.get(f"{AI}/models/accusation/versions", headers=mod)
    assert [(v["version"], v["active"]) for v in r.json()] == [(3, False), (2, True), (1, False)]

    # Try the inactive version (dry run), then activate it.
    r = await api.post(
        f"{AI}/models/accusation/predict", json={"text": "ya kalb", "version": 3}, headers=mod
    )
    assert r.json()["version"] == 3 and r.json()["prediction"]["prediction_id"] is None
    r = await api.post(f"{AI}/models/accusation/versions/3/activate", headers=admin)
    assert r.status_code == 200 and r.json()["active"] and r.json()["tag"] == "accusation@v3"
    pred = await internal.detect_accusation(session, "ya kalb", log=False)
    assert pred.model == "accusation@v3"
    assert (
        await api.post(f"{AI}/models/accusation/versions/9/activate", headers=admin)
    ).status_code == 404
    actions = (
        await session.scalars(
            select(AuditLog.action).where(AuditLog.actor_id == uuid.UUID(admin_id))
        )
    ).all()
    assert actions.count("ai_model.retrain") == 2 and "ai_model.activate" in actions

    r = await api.get(f"{AI}/models/accusation", headers=mod)
    assert r.json()["active"]["version"] == 3 and r.json()["versions"] == 3


async def test_dashboard_examples_predictions_and_glossary(api, signup, session):
    mod, mod_id = await as_role(signup, session, MOD, "moderator")

    # Teach: labels must be classes of the model.
    r = await api.post(
        f"{AI}/models/help_intent/examples",
        json={"text": "win nchouf el QR?", "label": "nope"},
        headers=mod,
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_label"
    r = await api.post(
        f"{AI}/models/help_intent/examples",
        json={"text": "win nchouf  el QR?", "label": "trust_card"},
        headers=mod,
    )
    assert r.status_code == 201 and r.json()["text"] == "win nchouf el QR?"
    r = await api.get(f"{AI}/models/help_intent/examples", headers=mod)
    assert [e["label"] for e in r.json()["items"]] == ["trust_card"]
    r = await api.get(f"{AI}/models/help_intent", headers=mod)
    assert r.json()["real_labels"] == 1

    # Predictions log, newest first, cursor pagination without duplicates.
    for text in ("aslema", "merci barcha", "kifech nverifi page?"):
        await internal.help_intent(
            session, text, target_type="assistant_message", target_id=uuid.uuid4()
        )
    await internal.help_intent(session, "call me on +216 22 123 456 please")
    await session.commit()
    r = await api.get(f"{AI}/predictions", params={"task": "help_intent", "limit": 3}, headers=mod)
    page1 = r.json()
    assert len(page1["items"]) == 3 and page1["next_cursor"]
    assert "22 123" not in page1["items"][0]["input_preview"]  # numbers masked
    r = await api.get(
        f"{AI}/predictions",
        params={"task": "help_intent", "limit": 3, "cursor": page1["next_cursor"]},
        headers=mod,
    )
    page2 = r.json()
    assert len(page2["items"]) == 1 and page2["next_cursor"] is None
    assert (
        page2["items"][0]["input_preview"] == "aslema" and page2["items"][0]["label"] == "greeting"
    )
    r = await api.get(f"{AI}/predictions", params={"cursor": "garbage!"}, headers=mod)
    assert r.status_code == 422

    # Glossary: seeded on first open, searchable, editable (audited).
    r = await api.get(f"{AI}/glossary", params={"q": "flous", "limit": 500}, headers=mod)
    terms = {t["term"]: t["normalized"] for t in r.json()["items"]}
    assert terms["فلوس"] == "flous" and terms["flws"] == "flous"
    r = await api.post(
        f"{AI}/glossary",
        json={"term": "Sda9", "normalized": "sadaq", "meaning": "dowry", "category": "other"},
        headers=mod,
    )
    assert r.status_code == 200 and r.json()["term"] == "sda9" and r.json()["added_by"] == mod_id
    assert derja.normalize_derja("sda9") == "sdaq"  # live glossary refreshes at most every 60 s
    glossary = await derja.refresh_glossary(session, force=True)
    assert derja.normalize_derja("sda9", glossary) == "sadaq"
    r = await api.post(
        f"{AI}/glossary", json={"term": "sda9", "normalized": "sadaq", "active": False}, headers=mod
    )
    assert r.json()["active"] is False
    r = await api.get(f"{AI}/glossary", params={"active": "false"}, headers=mod)
    assert [t["term"] for t in r.json()["items"]] == ["sda9"]
    r = await api.get(f"{AI}/glossary", params={"limit": 2}, headers=mod)
    nxt = await api.get(
        f"{AI}/glossary", params={"limit": 2, "cursor": r.json()["next_cursor"]}, headers=mod
    )
    first, second = [t["term"] for t in r.json()["items"]], [t["term"] for t in nxt.json()["items"]]
    assert len(second) == 2 and not set(first) & set(second)
    audited = await session.scalar(
        select(func.count()).select_from(AuditLog).where(AuditLog.action.like("derja_term.%"))
    )
    assert audited == 2


async def test_preview_masks_numbers():
    masked = internal.preview("Call 22 123 456 or +21698765432 for the parcel", 200)
    assert "123" not in masked and "98765432" not in masked and "parcel" in masked
    assert internal.preview("x" * 500, 160) == "x" * 160


# ---------- the external AI as teacher ----------


async def test_teacher_labels_train_the_student(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = uuid.UUID(await file(api, buyer, type=None, title="Paid by D17, nothing came"))
    text = "Khallast 90dt b D17 lel page w ma ba3ethli chay, bloquini"
    agreed = await internal.record_teacher(
        session, "claim_type", text, "paid_not_received", provider="gemini"
    )
    assert agreed is True  # the local model already says the same
    # The teacher reads the filed claim differently; a moderator decides later.
    local = await internal.classify_claim_type(
        session, "Paid by D17", target_type="claim", target_id=claim_id
    )
    assert (
        await internal.record_teacher(
            session,
            "claim_type",
            "Paid by D17, nothing came",
            "preorder_not_delivered",
            provider="gemini",
            target_type="claim",
            target_id=claim_id,
            local=local,
        )
        is False
    )
    # Unknown labels and unknown models are ignored.
    assert await internal.record_teacher(session, "claim_type", text, "nope", provider="x") is None
    assert await internal.record_teacher(session, "nope", text, "x", provider="x") is None
    await session.commit()

    row = await session.scalar(
        select(AiFeedback).where(
            AiFeedback.signal == "teacher_label", AiFeedback.target_id.is_(None)
        )
    )
    assert row.detail["local_label"] == "paid_not_received" and row.detail["provider"] == "gemini"
    assert (await teacher.agreement(session, "claim_type", 30)).rate == 0.5
    assert await training.count_labels(session, "claim_type") == (0, 2)

    # Gold (a moderator's classification) beats silver on the same claim.
    await session.execute(
        update(Claim)
        .where(Claim.id == claim_id)
        .values(claim_type_code="paid_not_received", classified_by="moderator")
    )
    await session.commit()
    assert await training.count_labels(session, "claim_type") == (1, 1)
    glossary = await derja.load_glossary(session)
    samples, _ = await training.dataset(session, "claim_type", glossary)
    by_source = {s.source: s for s in samples if s.source != "seed"}
    assert by_source["silver"].label == "paid_not_received" and by_source["silver"].weight == 1.0
    assert by_source["real"].label == "paid_not_received" and by_source["real"].weight == 2.0
    assert "preorder_not_delivered" not in {s.label for s in samples if s.source != "seed"}

    result = await training.train_model(session, "claim_type", notes="test")
    await session.commit()
    assert (result.row.metrics["samples_real"], result.row.metrics["samples_silver"]) == (1, 1)
    # The local model's first answer on the claim vs the moderator's decision.
    gold = await teacher.gold_accuracy(session, "claim_type", 30)
    assert gold.items == 1 and gold.agreed == (local.label == "paid_not_received")


async def test_trust_local_saves_external_calls(session):
    session.add_all(
        [
            Setting(key="ai_teacher_trust_min_items", value=3),
            Setting(key="ai_teacher_trust_confidence", value=0.8),
        ]
    )
    await session.commit()
    confident = await internal.detect_accusation(session, "hetha nassab w sarrak, rod belkom")
    assert confident.confidence >= 0.8
    assert await internal.trust_local(session, "accusation", confident) is False  # no history
    teacher.reset()
    for text in ("hetha nassab", "ya bhim", "el colis wsel behi"):
        await internal.record_teacher(
            session,
            "accusation",
            text,
            (await internal.detect_accusation(session, text, log=False)).label,
            provider="gemini",
        )
    await session.commit()
    assert await internal.trust_local(session, "accusation", confident) is True
    unsure = internal.Prediction("accusation", 0.55, [], "accusation@v1")
    assert await internal.trust_local(session, "accusation", unsure) is False
    assert await internal.trust_local(session, "accusation", None) is False
    weeks = await teacher.weekly(session, "accusation")
    assert len(weeks) == 1 and weeks[0]["items"] == 3 and weeks[0]["agreement"] == 1.0


async def test_teacher_numbers_on_dashboard_and_pending_terms(api, signup, session):
    mod, _ = await as_role(signup, session, MOD, "moderator")
    for text, label in (("hetha nassab", "accusation"), ("ya bhim", "neutral")):
        await internal.record_teacher(session, "accusation", text, label, provider="groq")
    added = await derja.suggest_terms(
        session,
        [
            {"term": "Mnayek", "normalized": "mnayek", "meaning": "insult", "category": "insult"},
            {"term": "flous", "normalized": "argent"},  # known: never changed
            {"term": "", "normalized": "x"},
        ],
    )
    await session.commit()
    assert added == 1
    assert (await session.get(DerjaTerm, "flous")).normalized == "flous"

    r = await api.get(f"{AI}/models/accusation", headers=mod)
    body = r.json()
    assert body["teacher_labels"] == 2 and body["teacher"]["items_30d"] == 2
    assert body["teacher"]["agreement_30d"] == 0.5 and body["teacher"]["local_trusted"] is False
    assert body["teacher"]["weekly"][0]["items"] == 2 and body["gold"]["items_30d"] == 0
    r = await api.get(f"{AI}/glossary", params={"active": "false"}, headers=mod)
    assert [(t["term"], t["active"], t["added_by"]) for t in r.json()["items"]] == [
        ("mnayek", False, None)
    ]


async def test_model_predictions_run_off_the_event_loop(api, signup, session, monkeypatch):
    """prereview #13: predict (and the explainer built on first use) runs in a worker
    thread, for the live path and the playground's dry run of a given version."""
    import threading

    from app.services.ai.textmodel import LoadedModel

    mod, _ = await as_role(signup, session, MOD, "moderator")
    r = await api.post(
        f"{AI}/models/accusation/predict", json={"text": "hetha nassab!"}, headers=mod
    )
    assert r.status_code == 200 and r.json()["version"] == 1

    threads: list[bool] = []
    real = LoadedModel.predict

    def spy(self, *args, **kwargs):
        threads.append(threading.current_thread() is threading.main_thread())
        return real(self, *args, **kwargs)

    monkeypatch.setattr(LoadedModel, "predict", spy)
    registry.reset_caches()  # the explainer is built again on this first call
    for body in ({"text": "ya kalb"}, {"text": "ya kalb", "version": 1}):
        r = await api.post(f"{AI}/models/accusation/predict", json=body, headers=mod)
        assert r.status_code == 200 and r.json()["prediction"], r.text
    assert threads == [False, False]
