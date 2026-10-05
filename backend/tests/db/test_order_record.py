"""The record of a Marché order as evidence (CLM-6): a claim filed with the order the claimant
bought gets a PDF made by the server and attached to its first entry, next to the claimant's own
photo (which the claim still needs). The record has no contact data. Nothing is attached for an
order the claimant did not buy, an order typed in a store's order book, or a claim without an
order."""

import hashlib
import os
import uuid
from datetime import UTC, date, datetime

import httpx
import pytest
from fpdf import FPDF
from sqlalchemy import select

from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Order, OrderLine
from app.services.market_orders import order_record
from app.services.market_orders.order_record import render_order_record
from app.services.order_flow import move
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.orders_world import API, order_body, put_order, unlock

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, chic):
    return await make_product(
        session, chic.profile.id, chic.user_id, stock={("beige", "m"): 10, ("beige", "l"): 10}
    )


async def photo(api, headers) -> str:
    """An uploaded screenshot of the claimant's (the claim needs one photo)."""
    data = b"\xff\xd8\xff\xe0" + os.urandom(64)
    r = await api.post(
        f"{API}/evidence/uploads",
        json={"kind": "item_photo", "mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    r = await api.post(f"{API}/evidence/{ticket['evidence']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["id"]


async def file_claim(api, headers, chic, evidence_id, order_id=None):
    body = {
        "title": "Produit pas comme sur la photo",
        "direction": "buyer_to_seller",
        "target": {"type": "profile", "value": chic.profile.url},
        "incident_date": date.today().isoformat(),
        "amount": "96.000",
        "text": "La robe reçue n'a pas la couleur de l'annonce.",
        "evidence_ids": [evidence_id],
    }
    if order_id:
        body["order_id"] = order_id
    return await api.post(f"{API}/claims", json=body, headers=headers)


async def delivered_order(api, session, chic, robe, headers):
    out = await put_order(api, headers, order_body(chic, robe))
    order = await session.get(Order, uuid.UUID(out["id"]))
    for step in ("confirmed", "shipped", "delivered"):
        await move(session, order, step, actor_user_id=chic.user_id)
    order.tracking_number = "CX-4471-TN"
    await session.commit()
    return out


async def test_a_claim_from_a_marche_order_gets_the_orders_record(
    api, session, signup, chic, robe, test_bucket
):
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, chic)
    out = await delivered_order(api, session, chic, robe, headers)
    mine = await photo(api, headers)

    r = await file_claim(api, headers, chic, mine, out["id"])
    assert r.status_code == 201, r.text
    claim_id = uuid.UUID(r.json()["id"])

    entry = await session.scalar(
        select(ClaimEntry).where(
            ClaimEntry.claim_id == claim_id, ClaimEntry.entry_type == "opening"
        )
    )
    files = list(
        await session.scalars(
            select(Evidence).where(Evidence.entry_id == entry.id).order_by(Evidence.created_at)
        )
    )
    assert sorted(f.kind_code for f in files) == ["item_photo", "order_record"]
    record = next(f for f in files if f.kind_code == "order_record")
    assert record.mime == "application/pdf" and record.status == "uploaded"
    assert record.uploader_user_id == user_id and record.strength_level == 3
    assert record.processing_status == "skipped" and record.captured_in_app is True
    # the file is stored, and what is stored is what was hashed
    from app.main import app

    body = app.state.s3.get_object(Bucket=test_bucket, Key=record.storage_key)["Body"].read()
    assert body.startswith(b"%PDF-") and len(body) == record.size_bytes
    assert hashlib.sha256(body).digest() == record.sha256
    # the claimant's own photo is still the one the claim needed
    claim = await session.get(Claim, claim_id)
    assert claim.order_id == uuid.UUID(out["id"])
    # the claim's own answer lists both files
    kinds = {e["kind"] for e in r.json()["entries"][0]["evidence"]}
    assert kinds == {"item_photo", "order_record"}


async def test_nothing_is_attached_without_an_order_or_for_someone_elses(
    api, session, signup, chic, robe
):
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, chic)
    out = await delivered_order(api, session, chic, robe, headers)

    # no order: nothing
    r = await file_claim(api, headers, chic, await photo(api, headers))
    assert r.status_code == 201
    entry = await session.scalar(
        select(ClaimEntry).where(ClaimEntry.claim_id == uuid.UUID(r.json()["id"]))
    )
    assert [
        f.kind_code
        for f in await session.scalars(select(Evidence).where(Evidence.entry_id == entry.id))
    ] == ["item_photo"]

    # an order of another buyer is not accepted for a claim (the claim route's own rule)
    other, other_id = await buyer(session, signup)
    await unlock(session, other_id, chic)
    r = await file_claim(api, other, chic, await photo(api, other), out["id"])
    assert r.status_code == 422 and code(r) == "invalid_order"
    assert not list(
        await session.scalars(select(Evidence).where(Evidence.kind_code == "order_record"))
    )


async def test_an_order_of_the_order_book_gets_no_record(api, session, signup, chic):
    headers, user_id = await buyer(session, signup)
    book = await unlock(session, user_id, chic)  # source "book"
    r = await file_claim(api, headers, chic, await photo(api, headers), str(book.id))
    assert r.status_code == 201, r.text
    assert not list(
        await session.scalars(select(Evidence).where(Evidence.kind_code == "order_record"))
    )


async def test_a_failure_of_the_record_never_stops_the_claim(
    api, session, signup, chic, robe, monkeypatch
):
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, chic)
    out = await delivered_order(api, session, chic, robe, headers)

    def broken(*args, **kwargs):
        raise RuntimeError("no font")

    monkeypatch.setattr(order_record, "render_order_record", broken)
    r = await file_claim(api, headers, chic, await photo(api, headers), out["id"])
    assert r.status_code == 201, r.text
    assert not list(
        await session.scalars(select(Evidence).where(Evidence.kind_code == "order_record"))
    )


class _Plain(FPDF):
    """The same page, its streams not compressed, so the test can read the text in it."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.set_compression(False)


async def test_the_record_lists_the_order_and_holds_no_contact_data(
    api, session, signup, chic, robe, monkeypatch
):
    monkeypatch.setattr(order_record, "FPDF", _Plain)
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, chic)
    out = await delivered_order(api, session, chic, robe, headers)
    order = await session.get(Order, uuid.UUID(out["id"]))
    lines = list(await session.scalars(select(OrderLine).where(OrderLine.order_id == order.id)))
    pdf = render_order_record(
        order,
        "Chic Store",
        lines,
        [("Passée", order.created_at), ("Livrée", datetime.now(UTC))],
        mode_name="Un transporteur",
        governorate_name="Tunis",
        carrier_name="ColisExpress",
        made_at=datetime.now(UTC),
    )
    text = pdf.decode("latin-1")
    for fact in (
        order.reference,
        "Chic Store",
        "Robe lin beige",
        "beige, m",
        "89.000 DT",
        "7.000 DT",
        "96.000 DT",
        "CX-4471-TN",
        "ColisExpress",
        "Un transporteur - Tunis",
    ):
        assert fact in text, fact
    assert "Aucun paiement" in text
    # no contact data: the address, the name on the parcel, a phone number
    for secret in ("Jasmins", "Amira", "+216", "La Marsa"):
        assert secret not in text, secret
    assert "arnaque" not in text.lower()
