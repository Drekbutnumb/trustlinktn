import uuid

import pytest

from app.demo.ai_evidence import build_ai_evidence
from app.demo.seed import Seeder
from app.models.claims import Claim
from app.storage import create_s3_client

pytestmark = pytest.mark.ml


def _scene(seeder: Seeder, prefix: str) -> uuid.UUID:
    return uuid.UUID(next(v for k, v in seeder.cheat if k.startswith(prefix)))


async def test_the_ai_evidence_scenes_are_seeded(session, redis, test_bucket, tmp_path):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.demo_carrier()
    await seeder.accounts()
    await build_ai_evidence(seeder, tmp_path)
    await session.commit()
    assert seeder.mismatches == []

    forged = await session.get(Claim, _scene(seeder, "Moderator scene E1"))
    checks = {c["code"]: c for c in forged.ai_checks["checks"]}
    signs = checks["screenshot_signs"]
    assert signs["passed"] is False and len(signs["evidence_ids"]) == 2
    assert checks["required_evidence"]["passed"] is True
    poisoned = await session.get(Claim, _scene(seeder, "Moderator scene E2"))
    checks = {c["code"]: c for c in poisoned.ai_checks["checks"]}
    assert checks["no_instruction_text"]["passed"] is False
    assert len(checks["no_instruction_text"]["evidence_ids"]) == 1
    assert poisoned.claim_type_code is None
    with_pdf = await session.get(Claim, _scene(seeder, "Moderator scene E3"))
    checks = {c["code"]: c for c in with_pdf.ai_checks["checks"]}
    amount = checks["amount_in_evidence"]
    assert amount["passed"] is True
    cited = list(amount["data"]["cited"].values())
    assert any(w.startswith("p0w") for c in cited for w in c["words"])
    assert sorted(f.name for f in tmp_path.glob("*.jpg")) == [
        "1-conversation-horloge.jpg",
        "2-recu-d17.jpg",
    ]
