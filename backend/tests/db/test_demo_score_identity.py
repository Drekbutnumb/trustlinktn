import uuid

from sqlalchemy import select

from app.demo.score_identity import STORE_NAME, build_score_identity
from app.demo.seed import Seeder
from app.models.ai import WatcherAlert
from app.models.claims import Claim
from app.services.settings import DEFAULTS
from app.storage import create_s3_client

API = "/api/v1"


async def test_coordinated_claims_count_as_one_group(api, session, redis, test_bucket, monkeypatch):
    monkeypatch.setitem(DEFAULTS, "score_ip_max_accounts", 5)
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.demo_carrier()
    await seeder.accounts()
    await build_score_identity(seeder)
    await session.commit()
    assert not seeder.mismatches, seeder.mismatches
    assert any(STORE_NAME in line for line in seeder.report)

    cheat = dict(seeder.cheat)
    rim = cheat["Moderator scene M21: the coordinated claims (score panel)"]
    r = await api.post(f"{API}/dev/login-as", json={"key": "moderator"})
    mod = {"Authorization": f"Bearer {r.json()['access_token']}"}
    body = (await api.get(f"{API}/moderation/claims/{rim}/score", headers=mod)).json()
    b = body["breakdown"]
    assert (b["reviewed"], b["independent_groups"]) == (4, 2)
    coordinated = next(g for g in b["groups"] if rim in g["claim_ids"])
    assert coordinated["reporters"] == 3
    assert coordinated["reasons"] == {"created_together": 1, "similar_photo": 1}
    assert (body["tier"], body["proposed_tier"]) == ("multiple_reports", None)
    assert [h["kind"] for h in b["held_by"]] == ["sybil_filing"]

    claim = await session.get(Claim, uuid.UUID(rim))
    alert = await session.scalar(
        select(WatcherAlert).where(WatcherAlert.subject_id == claim.target_cluster_id)
    )
    assert alert.kind == "sybil_filing" and len(alert.detail["claim_ids"]) == 3

    r = await api.post(
        f"{API}/moderation/scores/{body['cluster_id']}/seller/what-if",
        json={"settings": {"score_ip_max_accounts": 0}},
        headers=mod,
    )
    groups = r.json()["breakdown"]["groups"]
    assert len(groups) == 3 and r.json()["score"] > body["score"]
    assert {code for g in groups for code in g["reasons"]} == {"similar_photo"}

    case = (await api.get(f"{API}/moderation/claims/{rim}", headers=mod)).json()
    assert case["target"]["cluster_id"] == body["cluster_id"]
