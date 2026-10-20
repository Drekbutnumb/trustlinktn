import uuid

import pytest
from sqlalchemy import select, text

from app.demo.moderation import build_moderation
from app.demo.rules_accounts import STAFF_VIEWS, build_rules_accounts
from app.demo.seed import Seeder
from app.models.ai import WatcherAlert
from app.models.claims import Claim
from app.storage import create_s3_client

pytestmark = pytest.mark.integration
API = "/api/v1"


async def test_rules_scenes_are_in_the_demo(api, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run()
    await session.execute(text("TRUNCATE outbox"))
    await build_moderation(seeder)
    await build_rules_accounts(seeder)
    await session.commit()
    assert not seeder.mismatches, seeder.mismatches

    cheat = dict(seeder.cheat)
    revenge = await session.get(
        Claim, uuid.UUID(cheat["Rules R1: Mode Sfax's claim filed after Mehdi reported it"])
    )
    fact = next(c for c in revenge.ai_checks["checks"] if c["code"] == "filed_after_being_reported")
    assert fact["passed"] is False and fact["weight"] == 0.0
    assert fact["detail_params"]["days"] == 4 and revenge.status == "submitted"

    alert = await session.scalar(select(WatcherAlert).where(WatcherAlert.kind == "staff_access"))
    assert alert is not None and alert.subject_id == seeder.users["moderator2"].id
    assert alert.detail["originals"] == STAFF_VIEWS

    r = await api.post(f"{API}/dev/login-as", json={"key": "moderator2"})
    assert r.status_code == 200, r.text
    mod2 = {"Authorization": f"Bearer {r.json()['access_token']}"}
    closed = cheat["Rules R3: a closed case of moderator (moderator2 needs a reason)"]
    case = (await api.get(f"{API}/moderation/claims/{closed}", headers=mod2)).json()
    assert case["original_access"]["needs_reason"] is True
