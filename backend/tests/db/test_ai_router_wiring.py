"""The AI router wired into its call sites (LATE ADDITIONS 2 and 5): the assistant
(help_answer), the claim helper (claim_type_prefill), community accusation flags
(accusation_flag), the fast-track (fast_track), the teacher prompt classify_text, silver
labels in training, and GET /ai/admin/router. A fake Gemini (httpx.MockTransport) and
pinned local models: no network, no trained model."""

import json
import uuid
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.ai import AiFeedback, AiPrediction
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.community import Comment, ContentReport
from app.models.system import Setting
from app.services.ai import checks as ai_checks
from app.services.ai import (
    community_ai,
    derja,
    fasttrack,
    internal,
    prompts,
    provider,
    router,
    teacher,
    training,
)
from tests.db.test_ai_core import set_setting
from tests.db.test_ai_watcher import community, post_row, users
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import staff

BUYER, MOD = "22111111", "22000002"
ASSISTANT = "/api/v1/ai/assistant"
HELPER = "/api/v1/ai/claim-helper"
STORY = "J'ai payé 120 dt le 03/09/2026 par D17 et je n'ai jamais reçu le colis."


@pytest.fixture(autouse=True)
def fresh_router():
    router.reset()
    yield
    router.reset()


class FakeGemini:
    """Gemini behind httpx.MockTransport. reply(system, user) -> JSON answer (dict) or
    an HTTP status (int)."""

    def __init__(self):
        self.reply: Callable[[str, str], Any] = lambda system, user: 503
        self.calls = 0
        self.sent: list[tuple[str, str]] = []  # (system, user)

    def handler(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        system = body["systemInstruction"]["parts"][0]["text"]
        user = body["contents"][0]["parts"][-1]["text"]
        self.calls += 1
        self.sent.append((system, user))
        answer = self.reply(system, user)
        if isinstance(answer, int):
            return httpx.Response(answer, json={"error": "nope"})
        text = json.dumps(answer, ensure_ascii=False)
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}]},
        )


@pytest.fixture
def gemini(monkeypatch):
    fake = FakeGemini()
    keys = {"gemini_api_key": SecretStr("g"), "groq_api_key": SecretStr("")}
    settings = get_settings().model_copy(update={**keys, "openrouter_api_key": SecretStr("")})
    monkeypatch.setattr(provider, "get_settings", lambda: settings)
    provider.use_transport(httpx.MockTransport(fake.handler))
    return fake


def classified(field: str, label: Any, words: list[str] | None = None):
    """A classify_text answer for `field` (the other fields null)."""
    answer: dict[str, Any] = {"claim_type": None, "accusation": None, "help_intent": None}
    answer[field] = label
    if words is not None:
        answer["accusation_words"] = words
    return answer


def pinned(label: str | None, confidence: float = 0.9, model: str = "m@v1"):
    """A fake internal model answering `label` (None: no model)."""

    async def predict(session, text, **kw):
        if label is None:
            return None
        return internal.Prediction(label, confidence, [label], model, {label: confidence})

    return predict


async def rows(session, signal: str) -> list[AiFeedback]:
    return list(
        await session.scalars(
            select(AiFeedback).where(AiFeedback.signal == signal).order_by(AiFeedback.created_at)
        )
    )


async def routes(session, task: str) -> list[dict]:
    return [r.detail for r in await rows(session, router.ROUTE_SIGNAL) if r.detail["task"] == task]


# ---------- the teacher prompt ----------


async def test_classify_text_prompt_and_teacher(session, gemini):
    gemini.reply = lambda s, u: classified("accusation", "insult", ["7mar", " "])
    got = await teacher.classify(
        session, "accusation", "enti 7mar, call me 22123456", context="a comment"
    )
    await session.commit()
    assert (got.label, got.data["words"], got.provider) == ("insult", ["7mar"], "gemini")
    system, user = gemini.sent[0]
    assert system.startswith(prompts.GUARDRAILS) and "Field asked: accusation" in system
    assert "neutral: " in system and "The text is a comment." in system
    assert "<<<DATA text>>>" in user and "22123456" not in user  # phones never sent
    logged = await session.get(AiPrediction, got.prediction_id)
    assert (logged.task, logged.source) == ("classify_text", "external")

    # Claim types: only the codes that fit; "none fits" is an answer (label None).
    gemini.reply = lambda s, u: classified("claim_type", None)
    got = await teacher.classify(
        session, "claim_type", "colis jamais reçu", context="x", direction="to_delivery"
    )
    assert got is not None and got.label is None
    assert "parcel_lost:" in gemini.sent[-1][0] and "different_product:" not in gemini.sent[-1][0]
    # An unknown code or an HTTP error: unusable (the caller falls back).
    gemini.reply = lambda s, u: classified("help_intent", "hack_the_site")
    assert await teacher.classify(session, "help_intent", "how?", context="x") is None
    gemini.reply = lambda s, u: 500
    assert await teacher.classify(session, "help_intent", "how now?", context="x") is None
    assert await teacher.classify(session, "nope", "text", context="x") is None


# ---------- assistant: help_answer (low risk, no sampled re-check) ----------


async def test_help_answer_local_first_then_teacher(api, session, gemini, monkeypatch):
    gemini.reply = lambda s, u: {
        "answer": "Open your store page and verify it.",
        "action_ids": [],
        "sources": ["verify_store"],
    }
    # Confident local model: it answers, the external AI isn't asked (no sample either).
    monkeypatch.setattr(internal, "help_intent", pinned("tiers", 0.93))
    r = await api.post(ASSISTANT, json={"message": "que veut dire le niveau ?"})
    assert r.json()["engine"] == "internal" and gemini.calls == 0
    (route,) = await routes(session, "help_answer")
    assert (route["engine"], route["reason"], route["sampled"]) == ("local", "low_risk", False)
    assert route["local_label"] == "tiers"

    # Unsure local model: the teacher answers; its topic is compared with the local one.
    monkeypatch.setattr(internal, "help_intent", pinned("tiers", 0.3))
    r = await api.post(ASSISTANT, json={"message": "how do I get the badge on my page?"})
    body = r.json()
    assert body["engine"] == "external" and body["sources"][0]["id"] == "verify_store"
    assert gemini.calls == 1
    route = (await routes(session, "help_answer"))[-1]
    assert (route["engine"], route["reason"], route["local_label"]) == (
        "teacher",
        "no_local_answer",
        None,
    )
    silver = [r.detail for r in await rows(session, router.TEACHER_SIGNAL)]
    learned = [d for d in silver if d.get("model") == "help_intent"]
    assert len(learned) == 1  # one silver label (not two)
    assert (learned[0]["label"], learned[0]["local_label"]) == ("verify_store", "tiers")
    assert (await teacher.agreement(session, "help_intent", 30)).items == 1

    # No local model at all: the router stores the silver label itself.
    monkeypatch.setattr(internal, "help_intent", pinned(None))
    r = await api.post(ASSISTANT, json={"message": "badge on my shop, how?"})
    assert r.json()["engine"] == "external"
    silver = [r.detail for r in await rows(session, router.TEACHER_SIGNAL)]
    learned = [d for d in silver if d.get("model") == "help_intent"]
    assert len(learned) == 2 and learned[1]["task"] == "help_answer"
    assert learned[1]["text"] == "badge on my shop, how?" and learned[1]["local_label"] is None

    # No provider answer and no local answer: rules (as before).
    gemini.reply = lambda s, u: 503
    r = await api.post(ASSISTANT, json={"message": "how do I check a store before buying?"})
    assert r.json()["engine"] == "rules"
    assert (await routes(session, "help_answer"))[-1]["engine"] == "rules"


# ---------- claim helper: claim_type_prefill (low risk) ----------


async def test_claim_type_prefill(api, signup, session, gemini, monkeypatch):
    headers, _ = await signup(BUYER)
    draft = {
        "title": "Colis payé jamais reçu",
        "text": "Le 03/09/2026 j'ai payé 120 dt par D17. Je n'ai jamais reçu le colis.",
        "questions": [],
        "type_code": "paid_not_received",
    }
    gemini.reply = lambda s, u: draft
    # No local model: the external AI's type (from the draft call) is used and learned.
    monkeypatch.setattr(internal, "classify_claim_type", pinned(None))
    r = await api.post(HELPER, json={"story": STORY}, headers=headers)
    suggestion = r.json()["draft"]["type_suggestion"]
    assert (suggestion["code"], suggestion["source"]) == ("paid_not_received", "external")
    assert gemini.calls == 1  # no extra call for the type
    (route,) = await routes(session, "claim_type_prefill")
    assert (route["engine"], route["reason"]) == ("teacher", "no_local_answer")
    (silver,) = [r.detail for r in await rows(session, router.TEACHER_SIGNAL)]
    assert (silver["model"], silver["label"], silver["text"]) == (
        "claim_type",
        "paid_not_received",
        STORY,
    )

    # The local model answers: its type is used at once; the draft still comes from the
    # external AI, which saw the local hint: no comparison is stored.
    monkeypatch.setattr(internal, "classify_claim_type", pinned("different_product", 0.7))
    r = await api.post(HELPER, json={"story": STORY + " "}, headers=headers)
    body = r.json()
    assert body["engine"] == "external"
    assert body["draft"]["type_suggestion"]["source"] == "internal"
    assert body["draft"]["type_suggestion"]["code"] == "different_product"
    route = (await routes(session, "claim_type_prefill"))[-1]
    assert (route["engine"], route["teacher_called"]) == ("local", False)
    assert len(await rows(session, router.TEACHER_SIGNAL)) == 1

    # A type the direction doesn't allow is never shown.
    draft["type_code"] = "parcel_lost"
    monkeypatch.setattr(internal, "classify_claim_type", pinned(None))
    r = await api.post(HELPER, json={"story": "autre histoire de colis"}, headers=headers)
    assert r.json()["draft"]["type_suggestion"] is None


# ---------- community: accusation_flag (medium risk) ----------


async def _post_and_comment(signup, session, post_body: str, comment_body: str):
    [author] = await users(signup, 1)
    c = await community(session)
    post = post_row(c, author, body=post_body)
    session.add(post)
    await session.flush()
    comment = Comment(post_id=post.id, author_user_id=author, body=comment_body)
    session.add(comment)
    await session.commit()
    return post, comment


async def ai_reports(session) -> list[tuple[str, str]]:
    return list(
        (
            await session.execute(
                select(ContentReport.target_type, ContentReport.reason_code)
                .where(ContentReport.source == "ai")
                .order_by(ContentReport.created_at)
            )
        ).all()
    )


async def test_accusation_flag_without_teacher_uses_the_local_model(signup, session, monkeypatch):
    post, comment = await _post_and_comment(signup, session, "rahou nassab", "merci")
    monkeypatch.setattr(internal, "detect_accusation", pinned("accusation", 0.93))
    assert await community_ai.analyze_post(session, post.id) == "done"
    monkeypatch.setattr(internal, "detect_accusation", pinned("accusation", 0.5))
    assert await community_ai.analyze_comment(session, comment.id) == "done"
    await session.commit()
    assert await ai_reports(session) == [("post", "accusation")]  # 0.5 < the threshold
    await session.refresh(post)
    flag = post.ai_facts["flags"][0]
    assert (flag["code"], flag["source"], flag["confidence"]) == ("accusation", "internal", 0.93)
    route = (await routes(session, "accusation_flag"))[0]
    assert (route["engine"], route["reason"]) == ("local", "teacher_unavailable")
    # The report's note: one English line, read back as a code + its values.
    note = await session.scalar(select(ContentReport.note).where(ContentReport.source == "ai"))
    assert note.startswith("AI: reads as accusation (0.93)")
    parts = community_ai.ai_note_parts(note)
    assert (parts.code, parts.params["label"], parts.params["confidence"]) == (
        "reads_as",
        "accusation",
        0.93,
    )


async def test_accusation_flag_teacher_wins_and_teaches(signup, session, gemini, monkeypatch):
    post, comment = await _post_and_comment(signup, session, "rahou nassab", "enti 7mar")
    # The local model reads an accusation; the teacher reads the post as neutral: the
    # teacher's answer is used (no flag) and becomes a silver label for the post.
    monkeypatch.setattr(internal, "detect_accusation", pinned("accusation", 0.93))
    gemini.reply = lambda s, u: classified("accusation", "neutral")
    await community_ai.analyze_post(session, post.id)
    # The comment: local neutral, the teacher reads an insult -> an AI report.
    monkeypatch.setattr(internal, "detect_accusation", pinned("neutral", 0.6))
    gemini.reply = lambda s, u: classified("accusation", "insult", ["7mar"])
    await community_ai.analyze_comment(session, comment.id)
    await session.commit()

    assert await ai_reports(session) == [("comment", "offensive")]
    await session.refresh(post)
    await session.refresh(comment)
    assert post.ai_facts is None and post.status == "visible"
    flag = comment.ai_facts["flags"][0]
    assert (flag["code"], flag["source"], flag["explanation"], flag["confidence"]) == (
        "insult",
        "external",
        ["7mar"],
        None,
    )
    assert "a comment under a post" in gemini.sent[-1][0]
    note = await session.scalar(select(ContentReport.note).where(ContentReport.source == "ai"))
    assert note == "AI: reads as insult (external AI); words: 7mar"
    assert community_ai.ai_note_parts(note).params == {
        "label": "insult",
        "confidence": None,
        "words": ["7mar"],
    }
    silver = {
        (r.target_type, r.detail["label"], r.detail["local_label"], r.detail["agree"])
        for r in await rows(session, router.TEACHER_SIGNAL)
    }
    assert silver == {
        ("post", "neutral", "accusation", False),
        ("comment", "insult", "neutral", False),
    }
    assert [r["engine"] for r in await routes(session, "accusation_flag")] == ["teacher"] * 2


async def test_accusation_flag_trusted_local_model_saves_the_call(
    signup, session, gemini, monkeypatch
):
    post, _ = await _post_and_comment(signup, session, "rahou nassab", "merci")
    for _ in range(20):  # the local model agreed with the teacher lately
        await router.record_comparison(
            session,
            "accusation_flag",
            local=internal.Prediction("neutral", 0.95, [], "accusation@v1"),
            teacher=router.TeacherResult("neutral"),
        )
    await session.commit()
    monkeypatch.setattr(internal, "detect_accusation", pinned("accusation", 0.95))
    gemini.reply = lambda s, u: classified("accusation", "neutral")
    await community_ai.analyze_post(session, post.id)
    await session.commit()
    assert gemini.calls == 0 and await ai_reports(session) == [("post", "accusation")]
    route = (await routes(session, "accusation_flag"))[-1]
    assert (route["engine"], route["reason"], route["teacher_called"]) == (
        "local",
        "local_trusted",
        False,
    )


# ---------- fast-track (high risk) ----------


def pin_checks(monkeypatch, effective_type: str | None = "different_product"):
    async def pinned_checks(session, claim, crypto):
        return ai_checks.ChecksResult(
            checks=[ai_checks.Check(c, True, "pinned", weight=1.0) for c in ai_checks.CODES],
            confidence=1.0,
            effective_type=claim.claim_type_code or effective_type,
        )

    monkeypatch.setattr(fasttrack, "run_checks", pinned_checks)


async def new_claim(api, headers, n: int, **extra) -> uuid.UUID:
    """A claim against the n-th seller number (one active claim per target)."""
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": f"9876543{n}"}, **extra)
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return uuid.UUID(r.json()["id"])


async def read_by_teacher(session, claim_id: uuid.UUID, skip: int = 0) -> None:
    """The external vision model read the claim's images (all but `skip` of them)."""
    evidence = list(
        await session.scalars(
            select(Evidence)
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .where(ClaimEntry.claim_id == claim_id)
            .order_by(Evidence.created_at)
        )
    )
    for ev in evidence[skip:]:
        ev.extracted_fields = {
            "reading": {
                "preferred": "external",
                "external": {"text": "read", "provider": "gemini", "model": "flash"},
            }
        }
    await session.commit()


async def analyze(session, claim_id) -> str:
    result = await fasttrack.analyze_claim(session, claim_id, get_crypto(), wait=False)
    await session.commit()
    return result


async def test_fast_track_needs_the_teacher_when_it_saw_the_evidence(
    api, signup, session, gemini, monkeypatch
):
    buyer, _ = await signup(BUYER)
    pin_checks(monkeypatch)
    # the router of the classification only: the reasoning brief (its own teacher call) is
    # tested in test_ai_brief.py
    await set_setting(session, "ai_claim_brief_external", False)
    gemini.reply = lambda s, u: classified("claim_type", "paid_not_received")

    # 1. The external AI never read this claim's evidence: the checks decide (+ the
    #    moderator's final review), as without a provider.
    plain = await new_claim(api, buyer, 1)
    assert await analyze(session, plain) == "fast_tracked"
    claim = await session.get(Claim, plain, populate_existing=True)
    assert claim.ai_checks["route"] == {
        "engine": "rules",
        "reason": "teacher_unavailable",
        "teacher_label": None,
    }

    # 2. It read every image and the reporter picked the type: the teacher agrees.
    read = await new_claim(api, buyer, 2)
    await read_by_teacher(session, read)
    assert await analyze(session, read) == "fast_tracked"
    claim = await session.get(Claim, read, populate_existing=True)
    assert claim.ai_checks["route"]["engine"] == "teacher"
    assert claim.ai_checks["route"]["teacher_label"] == fasttrack.FAST_TRACK
    assert gemini.calls == 0  # the type was the reporter's: nothing to ask

    # 3. No type given: the teacher reads another type than the local model -> no
    #    fast-track (no "Revue finale"), with the reason; its required checks passed, so it
    #    is public as "Non vérifié" (the type is optional, a moderator classifies it).
    untyped = await new_claim(api, buyer, 3, type=None)
    await read_by_teacher(session, untyped)
    assert await analyze(session, untyped) == "published_unverified"
    claim = await session.get(Claim, untyped, populate_existing=True)
    assert claim.fast_tracked_at is None and claim.unverified_published_at is not None
    assert claim.ai_checks["reasons"] == [
        "the external AI reads the claim type as paid_not_received"
    ]
    assert claim.ai_checks["reason_codes"] == [
        {"code": "teacher_reads_type", "params": {"type": "paid_not_received"}}
    ]
    teacher_row = await session.scalar(
        select(AiPrediction)
        .where(AiPrediction.task == "fast_track", AiPrediction.target_id == untyped)
        .order_by(AiPrediction.created_at.desc())
    )
    assert teacher_row.output["data"]["reason_codes"] == claim.ai_checks["reason_codes"]
    assert "Field asked: claim_type" in gemini.sent[-1][0]
    # ... and when it reads the same type, the claim goes ahead.
    gemini.reply = lambda s, u: classified("claim_type", "different_product")
    agreed = await new_claim(api, buyer, 4, type=None, title="Wrong bag again")
    await read_by_teacher(session, agreed)
    assert await analyze(session, agreed) == "fast_tracked"

    # 4. An image the external AI didn't read: no fast-track, with the reason (the
    #    required checks passed: public as "Non vérifié", the AI never gates publishing).
    partly = await new_claim(api, buyer, 5)
    await read_by_teacher(session, partly, skip=1)
    assert await analyze(session, partly) == "published_unverified"
    claim = await session.get(Claim, partly, populate_existing=True)
    assert claim.ai_checks["reasons"] == ["1 image(s) not read by the external AI"]
    assert claim.ai_checks["reason_codes"] == [
        {"code": "teacher_unread_images", "params": {"count": 1}}
    ]
    mod, _ = await staff(signup, session, MOD)
    case = (await api.get(f"/api/v1/moderation/claims/{partly}", headers=mod)).json()
    assert case["ai_checks"]["reasons"] == ["1 image(s) not read by the external AI"]
    assert case["ai_checks"]["reason_codes"] == [
        {"code": "teacher_unread_images", "params": {"count": 1}}
    ]
    assert case["ai_checks"]["route"]["reason"] == "high_risk"

    # 5. The fast-track is off: the teacher isn't asked anything and its answer isn't
    #    counted as a disagreement (the passed checks still publish it as "Non vérifié").
    await session.merge(Setting(key="ai_fast_track_enabled", value=False))
    await session.commit()
    calls = gemini.calls
    other, _ = await signup("22333333")  # (claims per reporter are rate limited)
    off = await new_claim(api, other, 6, type=None, title="Bag not as shown, again")
    await read_by_teacher(session, off)
    assert await analyze(session, off) == "published_unverified" and gemini.calls == calls
    route = (await routes(session, "fast_track"))[-1]
    assert (route["engine"], route["teacher_label"], route["agree"]) == ("teacher", None, None)

    decided = [r["engine"] for r in await routes(session, "fast_track")]
    assert decided == ["rules"] + ["teacher"] * 5
    logged = list(
        await session.scalars(select(AiPrediction.source).where(AiPrediction.task == "fast_track"))
    )
    assert logged == ["external"] * 5  # the local side is the claim_checks row


# ---------- silver labels in training ----------


async def test_router_silver_labels_train_and_gold_wins(signup, session):
    post, comment = await _post_and_comment(signup, session, "rahou nassab ya jme3a", "merci")
    for target_type, target_id, text in (
        ("post", post.id, f"{post.title}\n{post.body}"),
        ("comment", comment.id, "enti 7mar ya sahbi"),
    ):
        await router.record_comparison(
            session,
            "accusation_flag",
            local=None,
            teacher=router.TeacherResult("insult"),
            model="accusation",
            text=text,
            target_type=target_type,
            target_id=target_id,
        )
    await session.commit()
    glossary = await derja.load_glossary(session)
    samples, _ = await training.dataset(session, "accusation", glossary)
    silver = {s.text: s for s in samples if s.source == "silver"}
    assert set(silver) == {f"{post.title}\n{post.body}", "enti 7mar ya sahbi"}
    gold_weight = 2.0  # ai_real_label_weight
    assert all(s.weight == gold_weight * 0.5 and s.label == "insult" for s in silver.values())

    # A moderator decides on the post: gold wins over the teacher's label for it.
    [reporter] = await users(signup, 1)
    session.add(
        ContentReport(
            reporter_user_id=reporter,
            target_type="post",
            target_id=post.id,
            reason_code="accusation",
            status="actioned",
            source="user",
        )
    )
    await session.commit()
    samples, _ = await training.dataset(session, "accusation", glossary)
    by_text = {s.text: (s.source, s.label) for s in samples if s.source != "seed"}
    assert by_text[f"{post.title}\n{post.body}"] == ("real", "accusation")
    assert by_text["enti 7mar ya sahbi"] == ("silver", "insult")


# ---------- dashboard: GET /ai/admin/router ----------


async def test_router_dashboard(api, signup, session):
    async def local():
        return internal.Prediction("neutral", 0.95, [], "accusation@v1")

    await router.run_task(session, "label_hint", local=local, sample=False)
    await router.run_task(
        session,
        "accusation_flag",
        local=local,
        teacher=router.given(router.TeacherResult("insult", provider="gemini")),
    )
    await session.commit()
    mod, _ = await staff(signup, session, MOD)
    buyer, _ = await signup(BUYER)
    url = "/api/v1/ai/admin/router"
    assert (await api.get(url, headers=buyer)).status_code == 403
    assert (await api.get(url, params={"days": 0}, headers=mod)).status_code == 422
    r = await api.get(url, params={"days": 7}, headers=mod)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["days"] == 7 and len(body["daily"]) == 7
    assert body["daily"][-1]["calls"] == 2 and body["daily"][0]["calls"] == 0
    tasks = {t["task"]: t for t in body["tasks"]}
    assert tasks["label_hint"]["risk"] == "low" and tasks["label_hint"]["engines"]["local"] == 1
    flag = tasks["accusation_flag"]
    assert (flag["risk"], flag["engines"]["teacher"], flag["compared"], flag["agreement"]) == (
        "medium",
        1,
        1,
        0.0,
    )
    assert tasks["fast_track"]["calls"] == 0 and tasks["fast_track"]["local_share"] is None
    assert body["totals"]["task"] == "all" and body["totals"]["calls"] == 2
    assert body["totals"]["saved_calls"] == 1
    assert body["settings"]["ai_teacher_sample_rate"] == 0.2
    assert [t["risk"] for t in body["tasks"]] == sorted(
        (t["risk"] for t in body["tasks"]), key=["low", "medium", "high"].index
    )
