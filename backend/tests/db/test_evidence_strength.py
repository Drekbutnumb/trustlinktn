"""Evidence strength levels from the automatic checks (services/evidence_strength.py): a file that
shows the claim's own facts is level 2, a suspect file stays level 1, a TrustLinkTN receipt of the
reported store is level 3; the trust score takes the claim's best level. The same rule for a
store with a page elsewhere and a store born here (one receipt registry)."""

import uuid

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim, ClaimEntry, Evidence
from app.services.ai import fasttrack, internal
from app.services.evidence_strength import RECEIPT_RE
from app.services.trust_score import TrustScoreService
from app.storage import create_s3_client
from tests.db.test_ai_fasttrack import (
    BUYER,
    OTHER,
    SELLER,
    established,
    evidence_images,
    file_with_images,
    text_image,
)
from tests.db.test_claims import claim_body, upload
from tests.db.test_commerce import move, new_order, order_body

OWNER, SHOPPER, OTHER_OWNER = "98123456", "22444555", "98654321"


@pytest.fixture
def s3():
    return create_s3_client()


@pytest.fixture
def no_type_model(monkeypatch):
    """The claim-type model pinned (as in test_ai_fasttrack): the checks are deterministic."""

    async def fixed(session, text, **kw):
        return internal.Prediction("different_product", 0.91, ["plastic", "leather"], "t@v1")

    monkeypatch.setattr(internal, "classify_claim_type", fixed)


async def levels(session, claim_id) -> dict[str, int]:
    """{evidence kind: level} of the claimant's files."""
    rows = await session.execute(
        select(Evidence.kind_code, Evidence.strength_level)
        .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
        .where(ClaimEntry.claim_id == claim_id, ClaimEntry.role == "claimant")
        .execution_options(populate_existing=True)
    )
    return dict(rows.all())


async def checked(session, claim_id: uuid.UUID) -> Claim:
    claim = await session.get(Claim, claim_id, populate_existing=True)
    await fasttrack.store_checks(session, claim, get_crypto())
    await session.commit()
    return claim


async def test_files_showing_the_claims_facts_are_consistent(
    api, signup, session, s3, test_bucket, no_type_model
):
    headers, buyer_id = await signup(BUYER)
    await signup(SELLER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    claim = await checked(session, claim_id)

    got = await levels(session, claim_id)
    assert got["chat_screenshot"] == 2  # the reported number is read in it
    assert got["item_photo"] == 1  # nothing in it confirms the claim
    # the score weighs the claim by its best file
    assert await TrustScoreService(session)._strength(claim) == 2


async def test_a_reused_file_stays_self_submitted(
    api, signup, session, s3, test_bucket, no_type_model
):
    first, first_id = await signup(OTHER)
    await established(session, first_id)
    await file_with_images(api, session, s3, test_bucket, first, evidence_images())
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    claim = await checked(session, claim_id)

    assert set((await levels(session, claim_id)).values()) == {1}
    assert await TrustScoreService(session)._strength(claim) == 1


async def test_a_receipt_of_the_reported_store_is_verifiable(
    api, signup, session, s3, test_bucket, verified_stores
):
    """A buyer of a store with a page elsewhere: its order-book receipt, read in her file,
    raises the file to level 3 (the same registry as a Marché receipt); another store's
    receipt does not."""
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(owner_id)
    other, other_id = await signup(OTHER_OWNER)
    await verified_stores.add(other_id)

    async def receipt(headers) -> str:
        oid = (await new_order(api, headers, **{**order_body(), "buyer_phone": SHOPPER}))["order"][
            "id"
        ]
        await move(api, headers, oid, "confirmed")
        number = (await api.post(f"/api/v1/orders/{oid}/receipt", headers=headers)).json()[
            "receipt_number"
        ]
        assert RECEIPT_RE.fullmatch(number)
        return number

    ours, theirs = await receipt(owner), await receipt(other)

    buyer, buyer_id = await signup(SHOPPER)
    await established(session, buyer_id)
    ids = []
    for kind, seed in (("listing_screenshot", 1), ("item_photo", 2), ("chat_screenshot", 3)):
        r = await upload(api, buyer, kind, data=text_image(["Merci"], seed=seed))
        ids.append(r.json()["id"])
    body = claim_body(ids, target={"type": "profile", "value": store.url})
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text
    claim_id = uuid.UUID(r.json()["id"])
    # what the reading found in each file (the OCR's own text)
    read = (f"Reçu n° {ours} · 199,500 DT", f"Reçu {theirs}", "Bonjour, toujours rien reçu")
    for ev_id, written in zip(ids, read, strict=True):
        await session.execute(
            update(Evidence).where(Evidence.id == uuid.UUID(ev_id)).values(ocr_text=written)
        )
    await session.commit()
    claim = await checked(session, claim_id)

    got = await levels(session, claim_id)
    assert got["listing_screenshot"] == 3
    assert got["item_photo"] == 1  # another store's receipt proves nothing here
    assert await TrustScoreService(session)._strength(claim) == 3
