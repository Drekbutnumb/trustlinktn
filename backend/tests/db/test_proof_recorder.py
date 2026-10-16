"""The in-app recorder (services/proofs/recorder.py): the server opens a capture session (its
time, a one-time nonce), the browser uploads the video, the server checks the session (fresh,
the same account, used once), keeps the sha256 with its start and end time and marks the file
`captured_in_app`, at evidence level 2 at least while nothing makes it suspect
(services/evidence_strength.py). A buyer films her parcel, a store its packing, with its order."""

import hashlib
import os
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import update

from app.models.claims import Claim, Evidence
from app.models.proofs import CaptureSession
from app.services.ai.checks import Check, ChecksResult
from app.services.evidence_strength import apply_strength_levels
from tests.db.test_claims import claim_body, upload
from tests.db.test_commerce import move, new_order
from tests.images import make_image

OWNER, BUYER, STRANGER = "98765432", "22111111", "22333444"
OUTSIDE = "https://www.instagram.com/robes.lina.tn/"
SESSIONS = "/api/v1/me/proofs/recordings"


@pytest.fixture
async def shop(api, signup, verified_stores):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(owner_id)
    return owner, store


def webm(size: int = 4096) -> bytes:
    """A file that starts like WebM (the EBML header): what Chrome's MediaRecorder writes."""
    return b"\x1a\x45\xdf\xa3" + os.urandom(size)


async def open_session(api, headers, **body) -> dict:
    r = await api.post(SESSIONS, json={"purpose": "unboxing", **body}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def send(api, headers, cs: dict, data: bytes, mime="video/webm;codecs=vp9,opus"):
    r = await api.post(
        f"{SESSIONS}/{cs['id']}/upload",
        json={"nonce": cs["nonce"], "mime": mime, "size_bytes": len(data)},
        headers=headers,
    )
    if r.status_code != 200:
        return r
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    return await api.post(
        f"{SESSIONS}/{cs['id']}/complete", json={"nonce": cs["nonce"]}, headers=headers
    )


async def outside_purchase(api, headers) -> dict:
    r = await api.post("/api/v1/me/proofs", json={"store_url": OUTSIDE}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def test_an_unboxing_video_of_an_order_is_kept_with_the_servers_time(
    api, shop, signup, session
):
    owner, _ = shop
    order = (await new_order(api, owner))["order"]
    buyer, _ = await signup(BUYER)
    cs = await open_session(api, buyer, order_id=order["id"])
    assert cs["kind"] == "unboxing_video" and cs["max_seconds"] == 120
    assert "video/webm" in cs["mimes"] and len(cs["nonce"]) >= 32
    data = webm()
    r = await send(api, buyer, cs, data)
    assert r.status_code == 200, r.text
    done = r.json()
    f = done["file"]
    assert done["purchase"]["order"]["id"] == order["id"]
    assert f["captured_in_app"] is True and f["evidence"]["kind"] == "unboxing_video"
    assert f["evidence"]["mime"] == "video/webm" and f["evidence"]["strength_level"] == 2
    rec = f["recording"]
    assert rec["purpose"] == "unboxing" and rec["sha256"] == hashlib.sha256(data).hexdigest()
    assert rec["started_at"] == cs["started_at"] and rec["stopped_at"] >= rec["started_at"]
    assert rec["fits"] is None  # the worker has not read its length yet
    ev = await session.get(Evidence, uuid.UUID(f["evidence"]["id"]))
    assert ev.captured_in_app and ev.sha256 == hashlib.sha256(data).digest()

    # the same answer when asked again; the session can't take a second file
    again = await api.post(
        f"{SESSIONS}/{cs['id']}/complete", json={"nonce": cs["nonce"]}, headers=buyer
    )
    assert again.json()["file"]["id"] == f["id"]
    r = await api.post(
        f"{SESSIONS}/{cs['id']}/upload",
        json={"nonce": cs["nonce"], "mime": "video/webm", "size_bytes": 10},
        headers=buyer,
    )
    assert (r.status_code, r.json()["error"]["code"]) == (409, "recording_used")
    # a video is private: the store does not see it on its side of the order
    store_side = await api.get(
        f"/api/v1/me/proofs/orders/{order['id']}", params={"side": "store"}, headers=owner
    )
    assert store_side.json()["purchase"] is None


async def test_a_session_is_the_accounts_own_and_needs_its_nonce(api, signup):
    buyer, _ = await signup(BUYER)
    p = await outside_purchase(api, buyer)
    cs = await open_session(api, buyer, purchase_id=p["id"])
    other, _ = await signup(STRANGER)
    r = await send(api, other, cs, webm())
    assert (r.status_code, r.json()["error"]["code"]) == (404, "recording_not_found")
    r = await send(api, buyer, {**cs, "nonce": "x" * 43}, webm())
    assert r.json()["error"]["code"] == "recording_not_found"
    r = await api.post(
        SESSIONS, json={"purpose": "unboxing", "purchase_id": p["id"]}, headers=other
    )
    assert r.json()["error"]["code"] == "purchase_not_found"
    r = await api.post(
        f"{SESSIONS}/{cs['id']}/complete", json={"nonce": cs["nonce"]}, headers=buyer
    )
    assert r.json()["error"]["code"] == "recording_not_uploaded"
    # filmed for a purchase outside: kept in it
    done = (await send(api, buyer, cs, webm())).json()
    assert done["purchase"]["id"] == p["id"] and done["purchase"]["store"]["url"] == OUTSIDE


async def test_a_late_or_old_session_is_refused(api, signup, session):
    buyer, _ = await signup(BUYER)
    p = await outside_purchase(api, buyer)
    late = await open_session(api, buyer, purchase_id=p["id"])
    await session.execute(
        update(CaptureSession)
        .where(CaptureSession.id == uuid.UUID(late["id"]))
        .values(started_at=datetime.now(UTC) - timedelta(seconds=120 + 20 + 5))
    )
    await session.commit()
    r = await send(api, buyer, late, webm())
    assert (r.status_code, r.json()["error"]["code"]) == (409, "recording_too_late")

    old = await open_session(api, buyer, purchase_id=p["id"])
    await session.execute(
        update(CaptureSession)
        .where(CaptureSession.id == uuid.UUID(old["id"]))
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await session.commit()
    r = await send(api, buyer, old, webm())
    assert r.json()["error"]["code"] == "recording_expired"

    fresh = await open_session(api, buyer, purchase_id=p["id"])
    r = await send(api, buyer, fresh, webm(), mime="video/quicktime")
    assert r.json()["error"]["code"] == "invalid_file_type"


async def test_what_opening_a_session_refuses(api, shop, signup):
    owner, _ = shop
    buyer, _ = await signup(BUYER)
    r = await api.post(SESSIONS, json={"purpose": "unboxing"}, headers=buyer)
    assert r.json()["error"]["code"] == "target_required"
    r = await api.post(
        SESSIONS, json={"purpose": "selfie", "order_id": str(uuid.uuid4())}, headers=buyer
    )
    assert r.json()["error"]["code"] == "invalid_purpose"
    order = (await new_order(api, owner))["order"]
    # packing is a store's: a buyer has no store
    r = await api.post(
        SESSIONS, json={"purpose": "packing", "order_id": order["id"]}, headers=buyer
    )
    assert r.json()["error"]["code"] == "no_store"
    other, _ = await signup(STRANGER)
    r = await api.post(
        SESSIONS, json={"purpose": "unboxing", "order_id": order["id"]}, headers=other
    )
    assert r.json()["error"]["code"] == "order_not_found"


async def test_a_store_films_its_packing_with_the_order(api, shop, signup):
    owner, _ = shop
    order = (await new_order(api, owner))["order"]
    body = {"purpose": "packing", "order_id": order["id"]}
    r = await api.post(SESSIONS, json=body, headers=owner)
    assert (r.status_code, r.json()["error"]["code"]) == (409, "order_state_invalid")
    await move(api, owner, order["id"], "confirmed")
    cs = await open_session(api, owner, **body)
    assert cs["kind"] == "packing_video"
    done = (await send(api, owner, cs, webm())).json()
    assert done["purchase"]["side"] == "store" and done["file"]["captured_in_app"]
    kept = (
        await api.get(
            f"/api/v1/me/proofs/orders/{order['id']}", params={"side": "store"}, headers=owner
        )
    ).json()
    assert [f["evidence"]["kind"] for f in kept["purchase"]["files"]] == ["packing_video"]
    # its locker lists it apart from purchases; the picker offers it for a dispute
    store_page = await api.get("/api/v1/me/proofs", params={"side": "store"}, headers=owner)
    assert len(store_page.json()["items"]) == 1
    assert (await api.get("/api/v1/me/proofs", headers=owner)).json()["items"] == []
    picker = (await api.get("/api/v1/me/proofs/files", headers=owner)).json()
    assert [f["purchase"]["side"] for f in picker] == ["store"]
    # the buyer of the order never sees the store's video
    buyer, _ = await signup(BUYER)
    mine = (await api.get(f"/api/v1/me/proofs/orders/{order['id']}", headers=buyer)).json()
    assert mine["purchase"] is None


async def test_bytes_someone_else_sent_are_not_a_live_recording(api, signup):
    data = webm()
    first, _ = await signup(STRANGER)
    r = await upload(api, first, kind="other", data=data, mime="video/webm")
    assert r.status_code == 200, r.text
    buyer, _ = await signup(BUYER)
    cs = await open_session(api, buyer, purchase_id=(await outside_purchase(api, buyer))["id"])
    f = (await send(api, buyer, cs, data)).json()["file"]
    assert f["captured_in_app"] is False and f["evidence"]["strength_level"] == 1
    assert f["evidence"]["reused_elsewhere"] is True


async def test_a_recording_stays_level_two_through_the_checks(api, signup, session):
    buyer, _ = await signup(BUYER)
    p = await outside_purchase(api, buyer)
    cs = await open_session(api, buyer, purchase_id=p["id"])
    video = (await send(api, buyer, cs, webm())).json()["file"]["evidence"]["id"]
    photo = (await upload(api, buyer, kind="item_photo", data=make_image(seed=40))).json()["id"]
    r = await api.post("/api/v1/claims", json=claim_body([photo, video], type=None), headers=buyer)
    assert r.status_code == 201, r.text
    claim = await session.get(Claim, uuid.UUID(r.json()["id"]))

    nothing = ChecksResult(checks=[], confidence=None)
    levels = await apply_strength_levels(session, claim, nothing)
    assert levels[uuid.UUID(video)] == 2 and levels[uuid.UUID(photo)] == 1

    # a check that finds the file reused makes it suspect: no lift
    reused = ChecksResult(
        checks=[Check("evidence_not_reused", False, "seen elsewhere", evidence_ids=[video])],
        confidence=None,
    )
    assert (await apply_strength_levels(session, claim, reused))[uuid.UUID(video)] == 1

    # a video longer than the server's window was filmed before the session opened
    ev = await session.get(Evidence, uuid.UUID(video))
    ev.extracted_fields = {"video": {"duration_seconds": 900.0}}
    await session.flush()
    assert (await apply_strength_levels(session, claim, nothing))[uuid.UUID(video)] == 1
    ev.extracted_fields = {"video": {"duration_seconds": 3.0}}
    await session.flush()
    assert (await apply_strength_levels(session, claim, nothing))[uuid.UUID(video)] == 2
