"""AI router (risk levels, teacher / student, silver labels, quota saving) and its
dashboard metrics. Fake local / teacher callables: no network, no trained model."""

import json
import uuid
from collections.abc import Callable
from typing import Any

import pytest
from sqlalchemy import select

from app.models.ai import AiFeedback, AiPrediction
from app.models.system import Setting
from app.services.ai import metrics, router, training
from app.services.ai import teacher as teacher_stats
from app.services.ai.internal import Prediction
from app.services.ai.provider import ProviderResult
from app.services.ai.router import TeacherResult, run_task


@pytest.fixture(autouse=True)
def fresh_caches():
    router.reset()
    teacher_stats.reset()
    yield
    router.reset()
    teacher_stats.reset()


class Fake:
    """A zero-argument async callable that counts its calls; a fresh answer each call."""

    def __init__(self, make: Callable[[], Any] | None = None, error: Exception | None = None):
        self.make, self.error, self.calls = make, error, 0

    async def __call__(self):
        self.calls += 1
        if self.error is not None:
            raise self.error
        return self.make() if self.make else None


def local(label: str = "neutral", confidence: float = 0.95, model: str = "accusation@v1"):
    return Fake(lambda: Prediction(label, confidence, ["kelma"], model, {label: confidence}))


def teacher(label: str | None = "neutral"):
    return Fake(
        lambda: TeacherResult(
            label, data={"label": label}, model="gemini/test", provider="gemini", latency_ms=7
        )
    )


async def set_setting(session, key: str, value: Any) -> None:
    await session.merge(Setting(key=key, value=value))
    await session.commit()


async def feedback(session, signal: str) -> list[dict]:
    return list(
        (
            await session.scalars(
                select(AiFeedback.detail)
                .where(AiFeedback.signal == signal)
                .order_by(AiFeedback.created_at)
            )
        ).all()
    )


async def predictions(session, task: str) -> list[AiPrediction]:
    return list(
        (
            await session.scalars(
                select(AiPrediction)
                .where(AiPrediction.task == task)
                .order_by(AiPrediction.created_at)
            )
        ).all()
    )


# ---------- risk levels ----------


async def test_low_risk_local_acts_and_the_teacher_rechecks_a_sample(session):
    t = teacher("accusation")
    r = await run_task(session, "label_hint", local=local("neutral"), teacher=t, sample=False)
    assert (r.risk, r.engine, r.reason, r.source) == ("low", "local", "low_risk", "internal")
    assert r.answer is r.local and r.label == "neutral" and r.confidence == 0.95
    assert t.calls == 0 and r.teacher is None and r.agreed is None and not r.teacher_called

    r = await run_task(
        session, "label_hint", local=local("neutral"), teacher=t, text="ya 5ouya", sample=True
    )
    assert r.engine == "local" and r.label == "neutral"  # low: the local answer stays
    assert t.calls == 1 and r.sampled and r.teacher_called
    assert r.teacher.label == "accusation" and r.agreed is False
    await session.commit()

    logged = await predictions(session, "label_hint")
    assert [p.source for p in logged] == ["internal", "internal", "external"]
    assert logged[1].output["label"] == "neutral" and logged[1].output["input_preview"]
    assert logged[2].output["data"] == {"label": "accusation"} and logged[2].latency_ms == 7
    assert r.local.prediction_id == logged[1].id and r.teacher.prediction_id == logged[2].id

    (silver,) = await feedback(session, router.TEACHER_SIGNAL)
    assert silver["task"] == "label_hint" and silver["label"] == "accusation"
    assert silver["local_label"] == "neutral" and silver["agree"] is False
    assert "model" not in silver  # no model given: a comparison, not a training example
    routes = await feedback(session, router.ROUTE_SIGNAL)
    assert [(d["engine"], d["sampled"], d["teacher_called"]) for d in routes] == [
        ("local", False, False),
        ("local", True, True),
    ]
    assert routes[1]["teacher_prediction_id"] == str(logged[2].id)


async def test_sample_rate_setting(session):
    t = teacher()
    await set_setting(session, "ai_teacher_sample_rate", 1)
    assert (await run_task(session, "feed_personalize", local=local(), teacher=t)).sampled
    await set_setting(session, "ai_teacher_sample_rate", 0)
    for _ in range(5):
        assert not (await run_task(session, "feed_personalize", local=local(), teacher=t)).sampled
    assert t.calls == 1


async def test_low_risk_without_local_answer(session):
    t = teacher("help_verify_store")
    r = await run_task(session, "help_answer", local=Fake(), teacher=t)
    assert (r.engine, r.reason, r.answer) == ("teacher", "no_local_answer", r.teacher)
    assert r.agreed is None and r.source == "external"

    r = await run_task(session, "help_answer", local=Fake(), teacher=Fake())
    assert (r.engine, r.reason, r.answer, r.label) == ("rules", "no_answer", None, None)
    r = await run_task(session, "help_answer", local=Fake())
    assert r.engine == "rules" and not r.teacher_called
    await session.commit()
    # the teacher answered alone: stored (silver) without an agreement
    (silver,) = await feedback(session, router.TEACHER_SIGNAL)
    assert silver["local_label"] is None and silver["agree"] is None


async def test_medium_risk_asks_the_teacher_until_the_local_model_is_trusted(session):
    await set_setting(session, "ai_teacher_trust_min_items", 3)
    t = teacher("accusation")
    for _ in range(3):
        r = await run_task(session, "accusation_flag", local=local("accusation"), teacher=t)
        assert (r.engine, r.reason, r.agreed) == ("teacher", "local_not_trusted", True)
        assert r.answer is r.teacher
    await session.commit()
    assert t.calls == 3
    stats = await router.task_agreement(session, "accusation_flag")
    assert (stats.items, stats.agreed, stats.rate) == (3, 3, 1.0)

    router.reset()  # the agreement is cached for a short while
    r = await run_task(session, "accusation_flag", local=local("accusation"), teacher=t)
    assert (r.engine, r.reason, r.teacher_called) == ("local", "local_trusted", False)
    assert t.calls == 3  # quota saved

    # unsure on this item: the teacher is asked
    r = await run_task(session, "accusation_flag", local=local("accusation", 0.6), teacher=t)
    assert r.engine == "teacher" and t.calls == 4
    # teacher unavailable: the local answer is the fallback
    r = await run_task(session, "accusation_flag", local=local("neutral", 0.6), teacher=Fake())
    assert (r.engine, r.reason, r.label) == ("local", "teacher_unavailable", "neutral")
    r = await run_task(session, "accusation_flag", local=Fake(), teacher=Fake())
    assert (r.engine, r.reason) == ("rules", "no_answer")

    # disagreements lower the agreement: 4 / 6 < 0.9 -> ask the teacher again
    for _ in range(2):
        await run_task(session, "accusation_flag", local=local("neutral", 0.6), teacher=t)
    await session.commit()
    router.reset()
    r = await run_task(session, "accusation_flag", local=local("accusation"), teacher=t)
    assert r.engine == "teacher"


async def test_high_risk_never_uses_the_local_model(session):
    r = await run_task(session, "sanction", local=local("x", 0.99), teacher=teacher("y"))
    assert (r.risk, r.engine, r.reason, r.label) == ("high", "teacher", "high_risk", "y")
    assert r.local.label == "x" and r.agreed is False

    r = await run_task(session, "fast_track", local=local("x", 0.99), teacher=Fake())
    assert (r.engine, r.reason, r.answer) == ("rules", "teacher_unavailable", None)
    assert r.local is not None and r.local.prediction_id is not None  # logged anyway
    r = await run_task(session, "outcome", local=local("x", 0.99))
    assert r.engine == "rules" and r.answer is None
    await session.commit()
    assert [p.source for p in await predictions(session, "fast_track")] == ["internal"]


async def test_unknown_task_is_high_and_the_risk_map_is_a_setting(session):
    assert await router.task_risk(session, "brand_new_task") == "high"
    assert await router.task_risk(session, "claim_type_prefill") == "low"
    await set_setting(session, "ai_task_risk", {"brand_new_task": "low", "odd": "whatever"})
    assert await router.task_risk(session, "brand_new_task") == "low"
    assert await router.task_risk(session, "odd") == "high"  # invalid value: safe side
    assert await router.task_risk(session, "claim_type_prefill") == "high"  # not in the map
    r = await run_task(session, "brand_new_task", local=local(), teacher=teacher(), sample=False)
    assert r.engine == "local"


async def test_failing_callables_never_break_the_caller(session):
    boom = Fake(error=RuntimeError("model file missing"))
    down = Fake(error=TimeoutError())
    for task in ("label_hint", "evidence_summary", "fast_track"):
        r = await run_task(session, task, local=boom, teacher=down)
        assert r.engine == "rules" and r.answer is None and r.local is None
    await session.commit()
    assert len(await feedback(session, router.ROUTE_SIGNAL)) == 3


async def test_answers_already_logged_are_not_logged_twice(session):
    local_id, teacher_id = uuid.uuid4(), uuid.uuid4()

    def pred():
        p = Prediction("neutral", 0.5, [], "accusation@v1")
        p.prediction_id = local_id
        return p

    def ext():
        return TeacherResult("neutral", model="gemini/test", prediction_id=teacher_id)

    r = await run_task(session, "evidence_summary", local=Fake(pred), teacher=Fake(ext))
    assert r.engine == "teacher" and r.agreed is True
    await session.commit()
    assert await predictions(session, "evidence_summary") == []
    (route,) = await feedback(session, router.ROUTE_SIGNAL)
    assert route["local_prediction_id"] == str(local_id)
    assert route["teacher_prediction_id"] == str(teacher_id)


async def test_silver_labels_feed_the_internal_model(session):
    claim_id = uuid.uuid4()
    text = "5allast 120 dt 3al colis w ma wsel chay"
    r = await run_task(
        session,
        "claim_type_record",
        local=local("paid_not_received", 0.7, "claim_type@v1"),
        teacher=teacher("paid_not_received"),
        model="claim_type",
        text=text,
        target_type="claim",
        target_id=claim_id,
    )
    assert r.engine == "teacher" and r.agreed is True
    # a label the model can't learn: compared, never a training example
    await run_task(
        session,
        "claim_type_record",
        local=local("paid_not_received", 0.7, "claim_type@v1"),
        teacher=teacher("not_a_claim_type"),
        model="claim_type",
        text=text,
    )
    await session.commit()
    good, odd = await feedback(session, router.TEACHER_SIGNAL)
    assert good["model"] == "claim_type" and good["text"] == text and good["agree"] is True
    assert "model" not in odd and "text" not in odd and odd["agree"] is False
    assert router.TEACHER_SIGNAL == training.TEACHER_SIGNAL
    assert await training.count_labels(session, "claim_type") == (0, 1)
    stats = await teacher_stats.agreement(session, "claim_type", 14)  # a2's model numbers
    assert (stats.items, stats.agreed) == (1, 1)
    row = await session.scalar(
        select(AiFeedback).where(
            AiFeedback.signal == router.TEACHER_SIGNAL, AiFeedback.target_id == claim_id
        )
    )
    assert row is not None and row.target_type == "claim"


async def test_teacher_result_from_provider():
    pid = uuid.uuid4()
    res = ProviderResult(
        text='{"type_code": "paid_not_received"}',
        data={"type_code": "paid_not_received"},
        provider="gemini",
        model="gemini-x",
        cached=True,
        latency_ms=12,
        prediction_id=pid,
    )
    t = TeacherResult.from_provider(res, "paid_not_received")
    assert (t.label, t.model, t.provider, t.latency_ms, t.prediction_id) == (
        "paid_not_received",
        "gemini/gemini-x",
        "gemini",
        12,
        pid,
    )
    assert t.data == {"type_code": "paid_not_received"}
    plain = ProviderResult(
        text="hello", data=None, provider="groq", model="m", cached=False, latency_ms=3
    )
    assert TeacherResult.from_provider(plain, None).data == "hello"
    assert await router.given(t)() is t


async def test_answers_at_hand_are_routed_without_new_calls(session):
    pred = Prediction("paid_not_received", 0.8, [], "claim_type@v1")
    ext = TeacherResult("paid_not_received", model="gemini/test")
    r = await run_task(
        session,
        "claim_type_prefill",
        local=router.given(pred),
        teacher=router.given(ext),
        sample=True,  # the teacher's answer is free here: always compare
    )
    assert (r.engine, r.answer, r.teacher, r.agreed) == ("local", pred, ext, True)


# ---------- metrics ----------


async def test_metrics_overview(session):
    await set_setting(session, "ai_teacher_trust_min_items", 2)
    await run_task(session, "label_hint", local=local("neutral"), teacher=teacher(), sample=True)
    await run_task(
        session, "label_hint", local=local("neutral"), teacher=teacher("insult"), sample=True
    )
    await run_task(session, "label_hint", local=local("neutral"), teacher=teacher(), sample=False)
    for _ in range(2):
        await run_task(
            session, "accusation_flag", local=local("accusation"), teacher=teacher("accusation")
        )
    await run_task(session, "sanction", local=local("x"), teacher=Fake())
    await session.commit()

    ov = await metrics.overview(session, 14)
    by_task = {m.task: m for m in ov.tasks}
    assert set(await router.risk_map(session)) <= set(by_task)  # configured tasks, even idle
    assert ov.tasks[0].risk == "low" and ov.tasks[-1].risk == "high"
    assert by_task["feed_personalize"].calls == 0
    assert by_task["feed_personalize"].local_share is None

    hint = by_task["label_hint"]
    assert (hint.calls, hint.local, hint.teacher, hint.rules) == (3, 3, 0, 0)
    assert (hint.teacher_calls, hint.saved_calls, hint.local_share) == (2, 1, 1.0)
    assert (hint.compared, hint.agreed, hint.agreement) == (2, 1, 0.5)
    assert hint.local_trusted is False  # only medium tasks have the gate

    flag = by_task["accusation_flag"]
    assert (flag.calls, flag.teacher, flag.local_share, flag.agreement) == (2, 2, 0.0, 1.0)
    assert flag.local_trusted is True  # 2 items >= min 2, agreement 1.0

    sanction = by_task["sanction"]
    assert (sanction.rules, sanction.teacher_calls, sanction.compared) == (1, 1, 0)
    assert by_task["evidence_summary"].local_trusted is False

    assert (ov.totals.calls, ov.totals.local, ov.totals.teacher, ov.totals.rules) == (6, 3, 2, 1)
    assert ov.totals.teacher_calls == 5 and ov.totals.compared == 4
    assert ov.settings["ai_teacher_sample_rate"] == 0.2
    assert len(ov.daily) == 14 and ov.daily[-1].calls == 6 and ov.daily[0].calls == 0
    assert ov.daily[-1].compared == 4 and ov.daily[-1].agreement == 0.75
    json.dumps(ov.as_dict())  # ready for an API response

    (only,) = await metrics.task_metrics(session, 14, task="label_hint")
    assert only.calls == 3
    series = await metrics.daily(session, 7, task="accusation_flag")
    assert len(series) == 7 and series[-1].teacher == 2 and series[-1].local_share == 0.0
    assert [p.day for p in series] == sorted(p.day for p in series)
