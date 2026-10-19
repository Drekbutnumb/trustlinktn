import hashlib
import io
import os
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from arq import create_pool
from arq.connections import RedisSettings
from botocore.exceptions import ClientError
from PIL import Image
from sqlalchemy import func, select, update

from app.core.config import get_settings
from app.models.claims import Claim, Evidence, Redaction
from app.models.images import Image as IndexedImage
from app.models.system import AuditLog, OutboxJob
from app.models.users import User
from app.services import embeddings, maintenance, outbox
from app.services.evidence_processing import process_evidence
from app.services.redaction import RedactionService
from app.storage import create_s3_client
from tests.db.conftest import TEST_REDIS_DB
from tests.db.test_claims import claim_body, upload
from tests.images import make_image
from tests.signup_flow import clear_signup_jobs

BUYER, SELLER, MOD, STRANGER = "22111111", "98765432", "55123456", "22333333"


@pytest.fixture
def s3():
    return create_s3_client()


async def uploaded(api, headers, data=None, kind="item_photo", mime="image/jpeg"):
    r = await upload(api, headers, kind=kind, data=data or make_image(exif=True), mime=mime)
    assert r.status_code == 200, r.text
    return uuid.UUID(r.json()["id"])


async def make_staff(signup, session, phone=MOD):
    headers, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    return headers


# ---------- outbox ----------


async def test_upload_queues_processing_job(api, signup, session):
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers)
    job = await session.scalar(select(OutboxJob).where(OutboxJob.job_type == "evidence.uploaded"))
    assert job.payload == {"evidence_id": str(ev_id)}


async def test_dispatch_sends_known_jobs_once(api, signup, session):
    headers, _ = await signup(BUYER)
    await clear_signup_jobs(session)
    ev_id = await uploaded(api, headers)
    session.add(OutboxJob(job_type="claim.submitted", payload={"claim_id": "x"}))  # AI analysis
    session.add(OutboxJob(job_type="test.no_handler", payload={}))  # no handler: parked
    await session.commit()

    calls = []

    async def enqueue(function, **kwargs):
        calls.append((function, kwargs))

    assert await outbox.dispatch(session, enqueue) == 2
    await session.commit()
    assert calls == [
        ("process_evidence_job", {"_job_id": calls[0][1]["_job_id"], "evidence_id": str(ev_id)}),
        ("analyze_claim_job", {"_job_id": calls[1][1]["_job_id"], "claim_id": "x"}),
    ]
    assert await outbox.dispatch(session, enqueue) == 0  # already dispatched
    waiting = await session.scalar(
        select(func.count()).where(
            OutboxJob.job_type == "test.no_handler", OutboxJob.dispatched_at.is_(None)
        )
    )
    assert waiting == 1  # waits until a handler is registered, not lost


async def test_dispatch_retries_when_queue_is_down(api, signup, session):
    headers, _ = await signup(BUYER)
    await uploaded(api, headers)

    async def broken(function, **kwargs):
        raise ConnectionError("redis down")

    assert await outbox.dispatch(session, broken) == 0
    await session.commit()
    job = await session.scalar(select(OutboxJob))
    # attempts counts runs handed to the worker; Redis being down isn't one.
    assert job.dispatched_at is None and job.attempts == 0 and "redis down" in job.last_error


async def test_dispatch_into_real_arq_queue_is_deduplicated(api, signup, session, redis):
    headers, _ = await signup(BUYER)
    await clear_signup_jobs(session)
    await uploaded(api, headers)
    s = get_settings()
    pool = await create_pool(
        RedisSettings(
            host=s.redis_host,
            port=s.redis_port,
            password=s.redis_password.get_secret_value(),
            database=TEST_REDIS_DB,
        )
    )
    try:
        assert await outbox.dispatch(session, pool.enqueue_job) == 1
        await session.commit()
        job = await session.scalar(select(OutboxJob))
        # Re-enqueueing the same outbox row run is a no-op (same job id).
        job_id = f"outbox:{job.id}:{job.attempts}"
        assert await pool.enqueue_job("process_evidence_job", _job_id=job_id) is None
        assert len(await pool.queued_jobs()) == 1
    finally:
        await pool.aclose()


# ---------- processing ----------


async def test_process_image(api, signup, session, s3, test_bucket):
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers)
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    ev = await session.get(Evidence, ev_id)
    assert (ev.width, ev.height) == (320, 240)
    assert ev.exif["exif"]["Software"] == "Snapseed" and ev.exif["has_gps"] is True
    assert ev.phash is not None
    # Idempotent: a re-delivered job does nothing.
    assert await process_evidence(session, s3, test_bucket, ev_id) == "ignored"


async def test_non_images_are_skipped(api, signup, session, s3, test_bucket):
    headers, _ = await signup(BUYER)
    pdf = b"%PDF-1.4\n" + os.urandom(64)
    ev_id = await uploaded(api, headers, data=pdf, kind="delivery_slip", mime="application/pdf")
    assert await process_evidence(session, s3, test_bucket, ev_id) == "skipped"


# ---------- moderator redaction ----------


@pytest.fixture
async def processed(api, signup, session, s3, test_bucket):
    """A processed image attached to a buyer's claim against SELLER."""
    buyer, _ = await signup(BUYER)
    ids = [await uploaded(api, buyer, kind=k) for k in ("listing_screenshot", "chat_screenshot")]
    ids.append(await uploaded(api, buyer, kind="item_photo"))
    body = claim_body([str(i) for i in ids], target={"type": "phone", "value": SELLER})
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text
    for ev_id in ids:
        await process_evidence(session, s3, test_bucket, ev_id)
    await session.commit()
    return buyer, ids[0]


async def test_moderation_requires_staff(api, processed):
    buyer, ev_id = processed
    assert (await api.get(f"/api/v1/moderation/evidence/{ev_id}", headers=buyer)).status_code == 403


async def test_redact_and_publish(api, processed, signup, session, s3, test_bucket):
    _, ev_id = processed
    mod = await make_staff(signup, session)
    base = f"/api/v1/moderation/evidence/{ev_id}"

    review = (await api.get(base, headers=mod)).json()
    assert review["metadata"]["exif"]["Software"] == "Snapseed"
    assert review["published"] is False and review["published_url"] is None
    assert review["entry_role"] == "claimant" and review["claim_id"]
    assert f"/evidence/{ev_id}" in review["preview_url"]  # the original, for the editor

    r = await api.post(
        f"{base}/redactions",
        json={"kind": "phone", "x": 300, "y": 10, "w": 50, "h": 20},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "invalid_box"
    r = await api.post(
        f"{base}/redactions",
        json={"kind": "phone", "x": 40, "y": 50, "w": 60, "h": 30},
        headers=mod,
    )
    assert r.json()["status"] == "confirmed"

    # A detector suggestion must be decided before publishing.
    suggestion = Redaction(
        evidence_id=ev_id, source="face_detector", kind="face", x=200, y=100, w=40, h=40
    )
    session.add(suggestion)
    await session.commit()
    r = await api.post(f"{base}/publish", headers=mod)
    assert r.json()["error"]["code"] == "unreviewed_redactions"
    r = await api.post(
        f"/api/v1/moderation/redactions/{suggestion.id}/decision",
        json={"status": "rejected"},
        headers=mod,
    )
    assert r.json()["status"] == "rejected"

    assert (await api.post(f"{base}/publish", headers=mod)).status_code == 200
    ev = await session.get(Evidence, ev_id)
    await session.refresh(ev)
    data = s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read()
    out = Image.open(io.BytesIO(data))
    assert max(out.convert("RGB").getpixel((60, 60))) < 20  # confirmed box applied
    assert not out.getexif()  # metadata stripped
    assert (
        await session.scalar(
            select(func.count()).where(AuditLog.action == "evidence.publish_redacted")
        )
        == 1
    )

    # A box drawn after publishing re-renders the published copy at once.
    r = await api.post(
        f"{base}/redactions",
        json={"kind": "address", "x": 200, "y": 150, "w": 60, "h": 40},
        headers=mod,
    )
    assert r.status_code == 200
    data = s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read()
    assert max(Image.open(io.BytesIO(data)).convert("RGB").getpixel((230, 170))) < 20
    audited = select(func.count()).where(AuditLog.action.in_(["redaction.add", "redaction.decide"]))
    assert await session.scalar(audited) == 3


async def test_similar_images_found(api, signup, session, s3, test_bucket):
    image = make_image(seed=42)
    h1, _ = await signup(BUYER)
    h2, _ = await signup(STRANGER)
    first = await uploaded(api, h1, data=image)
    second = await uploaded(api, h2, data=image)
    for ev_id in (first, second):
        await process_evidence(session, s3, test_bucket, ev_id)
    await session.commit()
    mod = await make_staff(signup, session)
    review = (await api.get(f"/api/v1/moderation/evidence/{second}", headers=mod)).json()
    assert review["similar"] == [{"evidence_id": str(first), "distance": 0}]


# ---------- viewing ----------


async def test_view_rules(api, processed, signup, session):
    buyer, ev_id = processed
    url = f"/api/v1/evidence/{ev_id}/view"

    assert (await api.get(f"{url}?variant=original", headers=buyer)).status_code == 200
    r = await api.get(url, headers=buyer)  # no variant: the uploader gets the original
    assert r.status_code == 200 and f"/evidence/{ev_id}" in r.json()["url"]
    stranger, _ = await signup(STRANGER)
    assert (await api.get(url, headers=stranger)).status_code == 404

    seller, _ = await signup(SELLER)  # the respondent
    # Still in moderation: the other party doesn't see the claim, nor its evidence.
    assert (await api.get(url, headers=seller)).status_code == 404
    mod = await make_staff(signup, session)
    mod_id = await session.scalar(select(User.id).where(User.role_code == "moderator"))
    await session.execute(
        update(Claim).values(status="awaiting_response", visibility="public", reviewed_by=mod_id)
    )
    await session.commit()
    r = await api.get(url, headers=seller)  # approved: the reported side sees the original
    assert r.status_code == 200 and f"/evidence/{ev_id}" in r.json()["url"]
    assert (await api.get(url, headers=stranger)).status_code == 404  # nobody else, ever
    r = await api.get(f"{url}?variant=redacted", headers=seller)
    assert r.json()["error"]["code"] == "not_published"  # blurring is optional

    assert (
        await api.post(f"/api/v1/moderation/evidence/{ev_id}/publish", headers=mod)
    ).status_code == 200
    r = await api.get(f"{url}?variant=redacted", headers=seller)
    assert r.status_code == 200 and "redacted/" in r.json()["url"]

    assert (await api.get(f"{url}?variant=original", headers=mod)).status_code == 200
    assert (
        await session.scalar(
            select(func.count()).where(AuditLog.action == "evidence.view_original")
        )
        == 1
    )  # staff access to originals is audited; the uploader's isn't


async def test_publish_reviewed_for_claim(api, signup, session, s3, test_bucket):
    buyer, _ = await signup(BUYER)
    ids = [await uploaded(api, buyer, kind=k) for k in ("listing_screenshot", "chat_screenshot")]
    ids.append(await uploaded(api, buyer, kind="item_photo"))
    pdf = b"%PDF-1.4\n" + os.urandom(64)
    ids.append(await uploaded(api, buyer, data=pdf, kind="delivery_slip", mime="application/pdf"))
    body = claim_body([str(i) for i in ids], target={"type": "phone", "value": SELLER})
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text
    claim_id = uuid.UUID(r.json()["id"])
    for ev_id in ids[:2]:  # ids[2] is still processing
        await process_evidence(session, s3, test_bucket, ev_id)
    suggestion = Redaction(
        evidence_id=ids[0], source="face_detector", kind="face", x=9, y=9, w=40, h=40
    )
    session.add(suggestion)
    await session.commit()
    mod_headers = await make_staff(signup, session)
    mod = await session.scalar(select(User).where(User.role_code == "moderator"))
    svc = RedactionService(session, s3, s3, test_bucket)

    pending = await svc.publish_reviewed_for_claim(claim_id, mod)
    await session.commit()
    assert set(pending) == {ids[0], ids[2]}  # undecided box / not processed yet
    for ev_id in (ids[1], ids[3]):
        ev = await session.get(Evidence, ev_id)
        assert ev.redacted_key is not None
    pdf_ev = await session.get(Evidence, ids[3])
    copy = s3.get_object(Bucket=test_bucket, Key=pdf_ev.redacted_key)
    assert copy["Body"].read() == pdf and copy["ContentType"] == "application/pdf"

    r = await api.post(
        f"/api/v1/moderation/redactions/{suggestion.id}/decision",
        json={"status": "confirmed"},
        headers=mod_headers,
    )
    assert r.status_code == 200
    await process_evidence(session, s3, test_bucket, ids[2])
    await session.commit()
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/evidence/publish", headers=mod_headers
    )
    assert r.json() == {"published": [str(ids[0]), str(ids[2])], "needs_review": []}
    assert await svc.publish_reviewed_for_claim(claim_id, mod) == []  # nothing left
    published = select(func.count()).where(AuditLog.action == "evidence.publish_redacted")
    assert await session.scalar(published) == 4


async def test_evidence_to_review_list(api, processed, signup, session):
    buyer, ev_id = processed
    claim = await session.scalar(select(Claim))
    mod = await make_staff(signup, session)
    items = (await api.get("/api/v1/moderation/evidence/to-review", headers=mod)).json()
    assert len(items) == 3
    first = items[0]
    assert first["claim_id"] == str(claim.id) and first["claim_status"] == "submitted"
    assert first["entry_role"] == "claimant" and first["entry_type"] == "opening"
    assert first["suggested_boxes"] == 0
    assert first["evidence"]["shared_with_other_party"] is False

    r = await api.post(f"/api/v1/moderation/claims/{claim.id}/evidence/publish", headers=mod)
    assert len(r.json()["published"]) == 3
    assert (await api.get("/api/v1/moderation/evidence/to-review", headers=mod)).json() == []
    r = await api.get(f"/api/v1/evidence/{ev_id}/view?variant=redacted", headers=buyer)
    assert r.status_code == 200


async def test_moderator_who_is_a_party_is_treated_as_a_party(api, processed, signup, session):
    _, ev_id = processed
    respondent_mod = await make_staff(signup, session, phone=SELLER)  # owns the target number
    base = f"/api/v1/moderation/evidence/{ev_id}"
    for r in (
        await api.get(base, headers=respondent_mod),
        await api.get(f"{base}/similar", headers=respondent_mod),
        await api.post(f"{base}/publish", headers=respondent_mod),
    ):
        assert r.status_code == 403 and r.json()["error"]["code"] == "conflict_of_interest"
    # As a party, not staff: nothing before the claim is approved.
    r = await api.get(f"/api/v1/evidence/{ev_id}/view?variant=original", headers=respondent_mod)
    assert r.status_code == 404
    listed = await api.get("/api/v1/moderation/evidence/to-review", headers=respondent_mod)
    assert listed.json() == []


async def test_uploaded_bytes_are_frozen(api, signup, session, s3, test_bucket):
    headers, _ = await signup(BUYER)
    data = make_image(seed=3)
    r = await api.post(
        "/api/v1/evidence/uploads",
        json={"kind": "item_photo", "mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    ticket = r.json()
    url, put_headers = ticket["upload_url"], ticket["headers"]
    async with httpx.AsyncClient() as raw:
        assert (await raw.put(url, content=data, headers=put_headers)).status_code == 200
        r = await api.post(f"/api/v1/evidence/{ticket['evidence']['id']}/complete", headers=headers)
        body = r.json()
        assert body["viewable"] is True and body["shared_with_other_party"] is False
        ev = await session.get(Evidence, uuid.UUID(body["id"]))
        assert ev.storage_key == f"evidence/{ev.id}"
        with pytest.raises(ClientError):  # the upload key is gone
            s3.head_object(Bucket=test_bucket, Key=f"raw/{ev.uploader_user_id}/{ev.id}")
        # The upload URL is still valid for a while, but a swapped file is never read.
        swap = bytes(len(data))
        assert (await raw.put(url, content=swap, headers=put_headers)).status_code == 200
    stored = s3.get_object(Bucket=test_bucket, Key=ev.storage_key)["Body"].read()
    assert hashlib.sha256(stored).digest() == ev.sha256 == hashlib.sha256(data).digest()


async def test_processing_survives_missing_image_model(
    api, signup, session, s3, test_bucket, monkeypatch
):
    def offline():
        raise OSError("no cached model and no internet")

    monkeypatch.setattr(embeddings, "_model", offline)
    monkeypatch.setattr(embeddings, "_failed_at", None)
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers)
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    image = await session.scalar(select(IndexedImage).where(IndexedImage.evidence_id == ev_id))
    assert image.status == "indexed" and image.phash is not None and image.embedding is None


# ---------- scheduled jobs ----------


async def test_close_unanswered(api, processed, session):
    claim = await session.scalar(select(Claim))
    await session.execute(
        update(Claim)
        .where(Claim.id == claim.id)
        .values(
            status="awaiting_response",
            visibility="public",
            response_deadline=datetime.now(UTC) - timedelta(minutes=1),
        )
    )
    await session.commit()
    assert await maintenance.close_unanswered(session) == 1
    await session.commit()
    await session.refresh(claim)
    assert (claim.status, claim.outcome_code) == ("unanswered", "unanswered")
    assert (
        await session.scalar(select(func.count()).where(OutboxJob.job_type == "claim.closed")) == 1
    )


async def test_expire_pending_uploads(api, signup, session, s3, test_bucket):
    headers, _ = await signup(BUYER)
    r = await api.post(
        "/api/v1/evidence/uploads",
        json={"kind": "item_photo", "mime": "image/jpeg", "size_bytes": 100},
        headers=headers,
    )
    ev_id = r.json()["evidence"]["id"]
    await session.execute(
        update(Evidence)
        .where(Evidence.id == ev_id)
        .values(created_at=datetime.now(UTC) - timedelta(hours=25))
    )
    await session.commit()
    assert await maintenance.expire_pending_uploads(session, s3, test_bucket) == 1
    await session.commit()
    ev = await session.get(Evidence, ev_id)
    await session.refresh(ev)
    assert ev.status == "rejected"
