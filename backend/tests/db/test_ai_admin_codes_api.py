"""The AI admin routes give codes + values next to their English texts (the screens word them):
a model version's note and a retrain's reason, the watcher's hint and briefing facts; and the
prediction log masks phone numbers, not dates."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.ai import AiModel, AiPrediction
from app.models.system import OutboxJob, Setting
from app.models.users import User
from app.services.ai import derja, registry, similarity, teacher, training, watcher

MOD, ADMIN = "22120002", "22120003"
AI = "/api/v1/ai/admin"


@pytest.fixture(autouse=True)
def model_store(test_bucket):
    """Models go to the test bucket; no model survives from another test."""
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
    headers, _ = await signup(phone)  # a new token with the role
    return headers, user_id


async def test_a_version_note_and_a_retrain_reason_come_as_codes(api, signup, session):
    mod, _ = await as_role(signup, session, MOD, "moderator")
    admin, _ = await as_role(signup, session, ADMIN, "admin")
    first = await training.ensure_model(session, "accusation")
    await session.commit()
    assert (first.code, first.params["event"]) == ("first_version", "first_use")
    assert first.row.notes == "first use: first version"  # the English stays as it was

    r = await api.post(f"{AI}/models/accusation/retrain", headers=admin)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["activated"] and body["reason"].startswith("activated: macro-F1")
    assert body["reason_code"] == "activated"
    params = body["reason_params"]
    assert params["event"] == "dashboard" and params["compared_version"] == 1
    assert 0 <= params["macro_f1"] <= 1 and 0 <= params["compared_macro_f1"] <= 1
    assert body["version"]["note_code"] == "activated"
    assert body["version"]["note_params"] == params
    assert "note" not in body["version"]["metrics"]  # the note is not a metric

    # A version that does worse is kept inactive, and says why with the values.
    v2 = await session.scalar(
        select(AiModel).where(AiModel.name == "accusation", AiModel.version == 2)
    )
    v2.metrics = {**v2.metrics, "macro_f1": 1.0}
    await session.commit()
    body = (await api.post(f"{AI}/models/accusation/retrain", headers=admin)).json()
    assert not body["activated"] and body["reason_code"] == "kept_inactive"
    assert body["reason_params"]["compared_macro_f1"] == 1.0
    assert body["reason_params"]["compared_version"] == 2

    # A version trained before codes were stored: its English note is read back.
    v1 = await session.scalar(
        select(AiModel).where(AiModel.name == "accusation", AiModel.version == 1)
    )
    v1.metrics = {k: v for k, v in v1.metrics.items() if k != training.NOTE_KEY}
    v1.notes = "nightly: activated: macro-F1 0.76 vs 0.76 (v1)"
    await session.commit()
    versions = (await api.get(f"{AI}/models/accusation/versions", headers=mod)).json()
    codes = {v["version"]: (v["note_code"], v["note_params"].get("event")) for v in versions}
    assert codes == {
        3: ("kept_inactive", "dashboard"),
        2: ("activated", "dashboard"),
        1: ("activated", "nightly"),
    }
    old = next(v for v in versions if v["version"] == 1)
    assert old["notes"] == "nightly: activated: macro-F1 0.76 vs 0.76 (v1)"
    assert old["note_params"]["compared_version"] == 1


async def test_the_prediction_log_masks_numbers_not_dates(api, signup, session):
    mod, _ = await as_role(signup, session, MOD, "moderator")
    post_id = uuid.uuid4()
    match = {
        "media_id": "01a1146f-c139-7902-9f46-168655f3e06d",
        "fact": "seen_earlier_on",
        "platform": "instagram",
        "handle": "chic.store 98 765 432",
        "first_seen": "2026-09-28",
        "first_seen_at": "2026-09-28T10:22:31.123456+00:00",
    }
    session.add(
        AiPrediction(
            task="community_photo",
            source="rules",
            model="photo_flag@v1",
            target_type="post",
            target_id=post_id,
            output={"code": "photo_seen_elsewhere", "matches": [match], "model": "photo_flag@v1"},
            confidence=1.0,
        )
    )
    await session.commit()
    r = await api.get(f"{AI}/predictions?task=community_photo", headers=mod)
    assert r.status_code == 200, r.text
    [shown] = r.json()["items"][0]["output"]["matches"]
    assert shown["first_seen"] == "2026-09-28"
    assert shown["first_seen_at"] == match["first_seen_at"]
    assert shown["media_id"] == match["media_id"]
    assert shown["handle"] == "chic.store [phone]"


async def test_the_watcher_hint_and_briefing_facts_come_as_codes(api, signup, session, monkeypatch):
    mod, mod_id = await as_role(signup, session, MOD, "moderator")
    session.add(Setting(key="ai_external_enabled", value=False))  # no network in tests
    old = datetime.now(UTC) - timedelta(days=3)
    session.add(OutboxJob(job_type="profile.snapshot", payload={"profile_id": "x"}, created_at=old))
    await session.commit()

    assert (await api.post(f"{AI}/watcher/run", headers=mod)).status_code == 200
    alerts = (await api.get(f"{AI}/watcher?kind=outbox_stuck", headers=mod)).json()["items"]
    detail = alerts[0]["detail"]
    assert detail["hint_code"] == "worker_not_running"
    assert detail["hint_params"] == {"command": watcher.WORKER_COMMAND}
    assert detail["hint"].startswith("is the worker running?")  # the English stays

    asked: dict = {}

    async def ask(session, name, **values):
        asked.update(values, name=name)
        return None  # no provider: the rules answer

    monkeypatch.setattr(watcher.prompts, "ask", ask)
    r = await api.get(f"{AI}/briefing?language=ar", headers=mod)
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["engine"] == "rules" and asked["name"] == "watcher_briefing"
    assert asked["language"].startswith("Arabic")
    codes = [i["code"] for i in b["items"]]
    assert codes[0] == "alerts_attention" and codes[-1] == "last_24h"
    assert b["items"][0]["params"]["kinds"] == ["outbox_stuck"]
    assert len(b["lines"]) == len(b["items"]) and b["lines"][0].endswith("outbox stuck.")
    assert (await api.get(f"{AI}/briefing?language=de", headers=mod)).status_code == 422

    user = await session.get(User, uuid.UUID(mod_id))
    user.language = "en"
    await session.commit()
    await api.get(f"{AI}/briefing", headers=mod)  # no language asked: the account's
    assert asked["language"] == "English"
