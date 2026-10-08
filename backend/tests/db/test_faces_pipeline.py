"""The face detector in the evidence pipeline: the settings rows reach it (services/faces.py).

No real face photo lives in the repo: the engines are stood in for, the plumbing is real (the
pipeline reads the rows, the suggestions land as `face_detector` redactions for a moderator)."""

import pytest
from sqlalchemy import select

from app.models.claims import Redaction
from app.models.system import Setting
from app.services import faces
from app.services.evidence_processing import process_evidence
from app.services.imaging import Box
from app.storage import create_s3_client
from tests.db.test_evidence_pipeline import BUYER, uploaded


@pytest.fixture
def s3():
    return create_s3_client()


@pytest.fixture(autouse=True)
def fresh_params(monkeypatch):
    monkeypatch.setattr(faces, "_current", None)


async def suggestions(session, ev_id):
    rows = await session.scalars(
        select(Redaction)
        .where(Redaction.evidence_id == ev_id, Redaction.kind == "face")
        .execution_options(populate_existing=True)
    )
    return [(r.source, r.x, r.y, r.w, r.h, r.confidence, r.status) for r in rows]


async def test_yunet_by_default_and_its_boxes_become_suggestions(
    api, signup, session, s3, test_bucket, monkeypatch
):
    seen = []

    def yunet(detector, shown, max_side):
        seen.append((shown.size, max_side))
        return [Box(5, 6, 70, 80, 0.88)]

    monkeypatch.setattr(faces, "_detect_yunet", yunet)
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers)
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    assert seen == [((320, 240), 1920)]
    assert await suggestions(session, ev_id) == [("face_detector", 5, 6, 70, 80, 0.88, "suggested")]
    assert faces.current_params().engine == "yunet"


async def test_the_settings_rows_reach_the_detector(
    api, signup, session, s3, test_bucket, monkeypatch
):
    for key, value in {
        "image_face_detector": "haar",
        "image_face_score_min": 0.9,
        "image_face_max_side": 800,
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()
    monkeypatch.setattr(faces, "_detect_haar", lambda shown: [Box(10, 20, 30, 40)])
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers)
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    assert await suggestions(session, ev_id) == [
        ("face_detector", 10, 20, 30, 40, None, "suggested")
    ]
    p = faces.current_params()
    assert (p.engine, p.score_min, p.max_side) == ("haar", 0.9, 800)
