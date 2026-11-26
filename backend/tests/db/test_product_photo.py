import io

import pytest
from PIL import Image

from app.demo import art
from app.models.claims import Evidence
from app.services.evidence_processing import process_evidence
from app.storage import create_s3_client
from tests.db.test_claims import BUYER, claim_body, upload

pytestmark = pytest.mark.ml


@pytest.fixture
def s3():
    return create_s3_client()


CHAT = [("me", "Bonjour, la robe existe en M ?"), ("them", "Oui 69 DT"), ("me", "OK merci")]


def jpeg_of(path: str) -> bytes:
    buf = io.BytesIO()
    Image.open(path).convert("RGB").save(buf, format="JPEG", quality=90)
    return buf.getvalue()


async def processed(api, session, s3, bucket, headers, kind, data):
    r = await upload(api, headers, kind, data=data)
    assert r.status_code == 200, r.text
    ev_id = r.json()["id"]
    import uuid

    assert await process_evidence(session, s3, bucket, uuid.UUID(ev_id)) == "done"
    await session.commit()
    return ev_id


async def test_a_screenshot_as_the_photo_of_the_item_is_refused(
    api,
    signup,
    session,
    s3,
    test_bucket,
):
    headers, _ = await signup(BUYER)
    chat = await processed(
        api, session, s3, test_bucket, headers, "chat_screenshot", art.chat_screenshot("L", CHAT)
    )
    fake = await processed(
        api, session, s3, test_bucket, headers, "item_photo", art.chat_screenshot("L", CHAT)
    )
    r = await api.get(f"/api/v1/evidence/{fake}/mask-suggestions", headers=headers)
    assert r.json()["looks_like"] == "no_product"
    ev = await session.get(Evidence, __import__("uuid").UUID(fake))
    assert ev.extracted_fields["product"]["share"] < 0.5
    r = await api.post("/api/v1/claims", json=claim_body([chat, fake]), headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_a_product_photo"


async def test_a_real_product_photo_passes(api, signup, session, s3, test_bucket):
    headers, _ = await signup(BUYER)
    photo = await processed(
        api, session, s3, test_bucket, headers, "item_photo", jpeg_of("app/demo/photos/sac.jpg")
    )
    r = await api.get(f"/api/v1/evidence/{photo}/mask-suggestions", headers=headers)
    assert r.json()["looks_like"] != "no_product"
    ev = await session.get(Evidence, __import__("uuid").UUID(photo))
    assert ev.extracted_fields["product"]["share"] > 0.5
