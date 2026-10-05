"""The reporter hides parts of their own screenshot (CLM-3, build map section 5): the zones the
system already proposes, the reporter's own boxes (kept on the evidence, shares of the image), and
the moderator's decision: adopt or dismiss, nothing published without it."""

import io
import os
import uuid

from PIL import Image
from sqlalchemy import func, select

from app.models.claims import Evidence, Redaction
from app.models.system import AuditLog, Setting
from app.services.evidence_processing import process_evidence
from app.storage import create_s3_client
from tests.db.test_claims import claim_body, upload
from tests.db.test_moderation import staff
from tests.images import make_image

API = "/api/v1"
BUYER, OTHER, SELLER, MOD = "22111111", "22333444", "98765432", "22000999"
ZONE = {"x": 0.125, "y": 0.2, "w": 0.25, "h": 0.25}  # on a 320 x 240 image: x 40, y 48, 80 x 60


async def image(api, headers, seed=3, kind="chat_screenshot") -> uuid.UUID:
    r = await upload(api, headers, kind=kind, data=make_image(seed=seed))
    assert r.status_code == 200, r.text
    return uuid.UUID(r.json()["id"])


def masks_url(ev_id) -> str:
    return f"{API}/evidence/{ev_id}/reporter-masks"


async def file_claim_on(api, headers, ev_id, phone: str) -> str:
    body = claim_body([str(ev_id)], type=None, target={"type": "phone", "value": phone})
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def file_claim(api, headers, ev_id) -> str:
    return await file_claim_on(api, headers, ev_id, SELLER)


# ---------- the reporter's side ----------


async def test_the_reporter_keeps_zones_on_their_screenshot(api, signup):
    headers, _ = await signup(BUYER)
    ev_id = await image(api, headers)
    r = await api.post(masks_url(ev_id), json={"boxes": [ZONE]}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json() == {"evidence_id": str(ev_id), "boxes": [ZONE]}
    # replaced, not added to
    other = {"x": 0.5, "y": 0.5, "w": 0.3333333, "h": 0.2}
    r = await api.post(masks_url(ev_id), json={"boxes": [other, ZONE]}, headers=headers)
    assert [b["w"] for b in r.json()["boxes"]] == [0.3333, 0.25]  # shares kept to 4 decimals
    # an empty list clears them
    assert (await api.post(masks_url(ev_id), json={"boxes": []}, headers=headers)).json()[
        "boxes"
    ] == []


async def test_zones_must_stay_inside_the_image_and_within_the_limit(api, signup, session):
    session.add(Setting(key="reporter_masks_max_boxes", value=2))
    await session.commit()
    headers, _ = await signup(BUYER)
    ev_id = await image(api, headers)
    outside = {"x": 0.9, "y": 0.1, "w": 0.2, "h": 0.1}
    r = await api.post(masks_url(ev_id), json={"boxes": [outside]}, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_box"
    edge = {"x": 0.5, "y": 0.5, "w": 0.5, "h": 0.5}  # ends exactly on the edge: fine
    assert (
        await api.post(masks_url(ev_id), json={"boxes": [edge]}, headers=headers)
    ).status_code == 200
    r = await api.post(masks_url(ev_id), json={"boxes": [ZONE] * 3}, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "too_many_boxes"
    r = await api.post(masks_url(ev_id), json={"boxes": [{**ZONE, "w": 0}]}, headers=headers)
    assert r.status_code == 422  # a zone has a size
    assert (await api.post(masks_url(ev_id), json={"boxes": []})).status_code == 401


async def test_only_an_image_that_is_yours_and_not_sent_yet(api, signup):
    headers, _ = await signup(BUYER)
    other, _ = await signup(OTHER)
    ev_id = await image(api, headers)
    r = await api.post(masks_url(ev_id), json={"boxes": [ZONE]}, headers=other)
    assert r.status_code == 404  # someone else's file is unknown to you
    assert (
        await api.get(f"{API}/evidence/{ev_id}/mask-suggestions", headers=other)
    ).status_code == 404

    pdf = await upload(
        api,
        headers,
        kind="delivery_slip",
        data=b"%PDF-1.4\n" + os.urandom(64),
        mime="application/pdf",
    )
    r = await api.post(masks_url(pdf.json()["id"]), json={"boxes": [ZONE]}, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_an_image"

    await api.post(masks_url(ev_id), json={"boxes": [ZONE]}, headers=headers)
    await file_claim(api, headers, ev_id)  # now part of a claim: no more changes by the reporter
    r = await api.post(masks_url(ev_id), json={"boxes": []}, headers=headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "evidence_attached"


async def test_the_zones_already_proposed_are_returned_as_shares(api, signup, session, test_bucket):
    headers, _ = await signup(BUYER)
    ev_id = await image(api, headers)
    url = f"{API}/evidence/{ev_id}/mask-suggestions"
    r = await api.get(url, headers=headers)  # still being read
    assert r.json() == {
        "evidence_id": str(ev_id),
        "processing_status": "pending",
        "suggestions": [],
        "boxes": [],
    }
    await api.post(masks_url(ev_id), json={"boxes": [ZONE]}, headers=headers)
    assert await process_evidence(session, create_s3_client(), test_bucket, ev_id) == "done"
    session.add(
        Redaction(
            evidence_id=ev_id, source="ocr", kind="phone", x=32, y=60, w=160, h=24, confidence=0.9
        )
    )
    session.add(  # a box a moderator already decided is not a suggestion any more
        Redaction(
            evidence_id=ev_id,
            source="face_detector",
            kind="face",
            x=1,
            y=1,
            w=9,
            h=9,
            status="rejected",
        )
    )
    await session.commit()
    body = (await api.get(url, headers=headers)).json()
    assert body["processing_status"] == "done" and body["boxes"] == [ZONE]
    assert body["suggestions"] == [
        {
            "x": 0.1,
            "y": 0.25,
            "w": 0.5,
            "h": 0.1,
            "kind": "phone",
            "source": "ocr",
            "confidence": 0.9,
        }
    ]


# ---------- the moderator's side ----------


async def sent(api, signup, session, bucket):
    """A claim whose screenshot carries the reporter's zone, processed; a moderator."""
    headers, _ = await signup(BUYER)
    ev_id = await image(api, headers)
    await api.post(masks_url(ev_id), json={"boxes": [ZONE]}, headers=headers)
    claim_id = await file_claim(api, headers, ev_id)
    s3 = create_s3_client()
    await process_evidence(session, s3, bucket, ev_id)
    await session.commit()
    mod, _ = await staff(signup, session, MOD)
    return headers, mod, ev_id, claim_id, s3


async def test_the_moderator_sees_the_zones_and_nothing_is_published_without_them(
    api, signup, session, test_bucket
):
    _, mod, ev_id, claim_id, _ = await sent(api, signup, session, test_bucket)
    review = (await api.get(f"{API}/moderation/evidence/{ev_id}", headers=mod)).json()
    assert review["reporter_masks"] == [
        {**ZONE, "px": {"x": 40, "y": 48, "w": 80, "h": 60}, "decision": None}
    ]
    waiting = (await api.get(f"{API}/moderation/evidence/to-review", headers=mod)).json()
    assert [t["suggested_boxes"] for t in waiting if t["evidence"]["id"] == str(ev_id)] == [1]

    # the file is not reviewed while the reporter's zones wait: neither alone nor with its claim
    r = await api.post(f"{API}/moderation/evidence/{ev_id}/publish", headers=mod)
    assert r.status_code == 400 and r.json()["error"]["code"] == "unreviewed_redactions"
    r = await api.post(f"{API}/moderation/claims/{claim_id}/evidence/publish", headers=mod)
    assert r.json() == {"published": [], "needs_review": [str(ev_id)]}


async def test_adopting_the_zones_makes_them_confirmed_boxes(api, signup, session, test_bucket):
    _, mod, ev_id, _, s3 = await sent(api, signup, session, test_bucket)
    base = f"{API}/moderation/evidence/{ev_id}"
    r = await api.post(f"{base}/reporter-masks/decision", json={"decision": "adopt"}, headers=mod)
    assert r.status_code == 200, r.text
    [box] = r.json()["redactions"]
    assert (box["source"], box["kind"], box["status"]) == ("moderator", "other", "confirmed")
    assert (box["x"], box["y"], box["w"], box["h"]) == (40, 48, 80, 60)

    review = (await api.get(base, headers=mod)).json()
    assert [m["decision"] for m in review["reporter_masks"]] == ["adopted"]
    assert len(review["redactions"]) == 1
    # decided: nothing waits any more, and the masked copy carries the box
    assert (await api.post(f"{base}/publish", headers=mod)).status_code == 200
    ev = await session.get(Evidence, ev_id)
    await session.refresh(ev)
    out = Image.open(
        io.BytesIO(s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read())
    )
    assert max(out.convert("RGB").getpixel((80, 78))) < 20  # the zone is black in the copy
    assert (
        await session.scalar(
            select(func.count()).where(AuditLog.action == "redaction.reporter_masks.adopt")
        )
        == 1
    )
    # the same zones cannot be decided twice
    r = await api.post(f"{base}/reporter-masks/decision", json={"decision": "adopt"}, headers=mod)
    assert r.status_code == 400 and r.json()["error"]["code"] == "no_reporter_masks"
    waiting = (await api.get(f"{API}/moderation/evidence/to-review", headers=mod)).json()
    assert str(ev_id) not in [t["evidence"]["id"] for t in waiting]  # published


async def test_dismissing_the_zones_leaves_them_out(api, signup, session, test_bucket):
    _, mod, ev_id, claim_id, _ = await sent(api, signup, session, test_bucket)
    base = f"{API}/moderation/evidence/{ev_id}"
    r = await api.post(f"{base}/reporter-masks/decision", json={"decision": "dismiss"}, headers=mod)
    assert r.status_code == 200 and r.json()["redactions"] == []
    assert await session.scalar(select(func.count()).select_from(Redaction)) == 0
    review = (await api.get(base, headers=mod)).json()
    assert [m["decision"] for m in review["reporter_masks"]] == ["dismissed"]
    r = await api.post(f"{API}/moderation/claims/{claim_id}/evidence/publish", headers=mod)
    assert r.json() == {"published": [str(ev_id)], "needs_review": []}


async def test_only_staff_decide_and_only_when_zones_wait(api, signup, session, test_bucket):
    headers, mod, ev_id, _, _ = await sent(api, signup, session, test_bucket)
    base = f"{API}/moderation/evidence/{ev_id}"
    r = await api.post(
        f"{base}/reporter-masks/decision", json={"decision": "adopt"}, headers=headers
    )
    assert r.status_code == 403  # the reporter is not staff
    # a file without any reporter zone: nothing to decide, and it publishes as before
    other_headers, _ = await signup(OTHER)
    plain = await image(api, other_headers, seed=9)
    await file_claim_on(api, other_headers, plain, "55123123")
    r = await api.post(
        f"{API}/moderation/evidence/{plain}/reporter-masks/decision",
        json={"decision": "adopt"},
        headers=mod,
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "no_reporter_masks"
    review = (await api.get(f"{API}/moderation/evidence/{plain}", headers=mod)).json()
    assert review["reporter_masks"] == []
    await process_evidence(session, create_s3_client(), test_bucket, plain)
    await session.commit()
    assert (
        await api.post(f"{API}/moderation/evidence/{plain}/publish", headers=mod)
    ).status_code == 200
