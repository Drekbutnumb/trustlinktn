"""Section 9c, part C, the two that move files: C2 a claim opened from an order also carries the
order's conversation as a PDF; C6 "Mes données" holds the originals of the evidence she uploaded
herself.

Hard rules under test: the conversation PDF is private evidence in the claimant's name, masked like
the conversation (numbers hidden, a removed message shown as removed, a photo named); a claim never
depends on it; the export holds only her own originals (never another person's file, never a masked
copy), and above the size cap it holds the lists only and says so."""

import hashlib
import uuid
from datetime import UTC, date, datetime
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import delete, select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim, ClaimEntry, Evidence, EvidenceKind
from app.models.commerce import Order, OrderStatus
from app.models.messaging import ConversationMessage
from app.models.system import Setting
from app.services.account_data.export_common import ExportContext
from app.services.market_orders import order_record
from app.services.order_flow import move
from tests.db.account_data_world import make_person
from tests.db.conversations_world import make_talk, message_photo, open_conversation, say
from tests.db.market_world import code, open_store
from tests.db.orders_world import API, order_body, put_order, unlock
from tests.db.test_account_data_export import build, read_zip, read_zip_originals
from tests.db.test_conversations_staff import _Plain, upload_photo
from tests.db.test_order_record import file_claim

pytestmark = pytest.mark.integration


# ---------- C2: the conversation goes with a claim opened from an order ----------


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


async def talking_order(api, session, talk) -> tuple[dict, Order]:
    """A delivered order with a conversation: a number given by the buyer (masked when saved), the
    store's answer, a photo, a message a moderator removed, and a tracking number."""
    await unlock(session, talk.user_id, talk.shop)  # a finished order: free to order again
    out = await put_order(api, talk.headers, order_body(talk.shop, talk.product))
    order = await session.get(Order, uuid.UUID(out["id"]))
    c = await open_conversation(api, talk.headers, order_id=out["id"])
    photo = await message_photo(session, talk.shop.user_id)
    await say(api, talk.headers, c["id"], "Vous livrez après 17 h ? Mon numéro 22 123 456")
    await say(api, talk.shop.headers, c["id"], "Oui, demain soir.")
    await say(api, talk.shop.headers, c["id"], "Photo du colis", photo.id)
    bad = (await say(api, talk.shop.headers, c["id"], "Message retiré ensuite")).json()
    row = await session.get(ConversationMessage, uuid.UUID(bad["id"]))
    row.removed_at = datetime.now(UTC)
    for step in ("confirmed", "shipped", "delivered"):
        await move(session, order, step, actor_user_id=talk.shop.user_id)
    order.tracking_number = "CX-4471-TN"
    await session.commit()
    return out, order


async def claim_from(api, talk, order_id: str):
    return await api.post(
        f"{API}/claims",
        json={
            "title": "Produit pas comme sur la photo",
            "direction": "buyer_to_seller",
            "target": {"type": "profile", "value": talk.shop.profile.url},
            "incident_date": date.today().isoformat(),
            "amount": "96.000",
            "text": "La robe reçue n'a pas la couleur de l'annonce.",
            "evidence_ids": [await upload_photo(api, talk.headers)],
            "order_id": order_id,
        },
        headers=talk.headers,
    )


async def opening_files(session, claim_id: str) -> list[Evidence]:
    entry = await session.scalar(
        select(ClaimEntry).where(
            ClaimEntry.claim_id == uuid.UUID(claim_id), ClaimEntry.entry_type == "opening"
        )
    )
    return list(
        await session.scalars(
            select(Evidence).where(Evidence.entry_id == entry.id).order_by(Evidence.created_at)
        )
    )


def stored(test_bucket: str, ev: Evidence) -> bytes:
    from app.main import app

    return app.state.s3.get_object(Bucket=test_bucket, Key=ev.storage_key)["Body"].read()


async def test_a_claim_from_an_order_gets_the_conversation_as_a_pdf(
    api, session, talk, test_bucket, monkeypatch
):
    monkeypatch.setattr(order_record, "FPDF", _Plain)
    out, order = await talking_order(api, session, talk)
    r = await claim_from(api, talk, out["id"])
    assert r.status_code == 201, r.text
    files = await opening_files(session, r.json()["id"])
    # her photo, the order record, and the conversation (its own kind, migration 0042)
    assert sorted(f.kind_code for f in files) == [
        "conversation_record",
        "item_photo",
        "order_record",
    ]
    conversation = next(f for f in files if f.kind_code == "conversation_record")
    assert conversation.mime == "application/pdf" and conversation.status == "uploaded"
    assert conversation.uploader_user_id == talk.user_id  # private evidence in her name
    assert conversation.strength_level == 3 and conversation.captured_in_app is True
    assert conversation.processing_status == "skipped"
    body = stored(test_bucket, conversation)
    assert body.startswith(b"%PDF-") and hashlib.sha256(body).digest() == conversation.sha256
    text = body.decode("latin-1")

    statuses = {s.code: s.name_fr for s in await session.scalars(select(OrderStatus))}
    for fact in (
        f"Conversation de la commande {order.reference}",
        "Boutique : Chic Store",
        "Suivi : ",  # the tracking line
        "CX-4471-TN",
        "Acheteur : Vous livrez apr",  # (a long line wraps in the page)
        "Boutique : Oui, demain soir.",
        "[photo :",
        "retiré par un modérateur",
        statuses["confirmed"],
        statuses["shipped"],
        statuses["delivered"],
    ):
        assert fact in text, fact
    # the sides, the times (day/month/year hour:minute), the number masked before it was saved
    assert "22 123 456" not in text and "123 456" not in text
    assert "Message retiré ensuite" not in text  # a removed message is shown as removed
    assert text.count("/Subtype /Image") == 0  # the photo is named, not embedded
    # no contact data of the order: the address and the name on the parcel
    for secret in ("Jasmins", "Amira Test", "+216"):
        assert secret not in text, secret

    # the order record is still there, once, with its own messages as before
    record = [f for f in files if f.kind_code == "order_record"]
    assert len(record) == 1 and "Messages de la commande" in stored(test_bucket, record[0]).decode(
        "latin-1"
    )
    # the claim's own answer lists the three files
    assert {e["kind"] for e in r.json()["entries"][0]["evidence"]} == {
        "conversation_record",
        "item_photo",
        "order_record",
    }

    # private: the buyer may open it, the store may not (the claim is not approved)
    mine = await api.get(f"{API}/evidence/{conversation.id}/view", headers=talk.headers)
    assert mine.status_code == 200
    theirs = await api.get(f"{API}/evidence/{conversation.id}/view", headers=talk.shop.headers)
    assert theirs.status_code == 404 and code(theirs) == "not_found"


async def test_without_its_own_kind_the_conversation_uses_the_closest_one(
    api, session, talk, monkeypatch
):
    """A database whose lookup lacks `conversation_record` (before migration 0042) files the
    conversation as the closest kind, a record of a chat."""
    monkeypatch.setattr(order_record, "FPDF", _Plain)
    await session.execute(delete(EvidenceKind).where(EvidenceKind.code == "conversation_record"))
    await session.commit()
    try:
        out, _ = await talking_order(api, session, talk)
        r = await claim_from(api, talk, out["id"])
        assert r.status_code == 201, r.text
        kinds = sorted(f.kind_code for f in await opening_files(session, r.json()["id"]))
        assert kinds == ["chat_screenshot", "item_photo", "order_record"]
    finally:
        await session.rollback()
        session.add(
            EvidenceKind(
                code="conversation_record",
                description="The record of an order's conversation (messages with times and "
                "sides, tracking, steps), made by TrustLinkTN when a claim is filed from the order",
            )
        )
        await session.commit()


async def test_an_order_without_messages_gets_no_conversation_pdf(api, session, talk):
    await unlock(session, talk.user_id, talk.shop)
    out = await put_order(api, talk.headers, order_body(talk.shop, talk.product))
    r = await claim_from(api, talk, out["id"])
    assert r.status_code == 201, r.text
    kinds = sorted(f.kind_code for f in await opening_files(session, r.json()["id"]))
    assert kinds == ["item_photo", "order_record"]


async def test_a_conversation_pdf_that_fails_never_stops_the_claim_or_the_record(
    api, session, talk, monkeypatch
):
    def broken(*args, **kwargs):
        raise RuntimeError("no font")

    monkeypatch.setattr(order_record, "render_conversation_record", broken)
    out, _ = await talking_order(api, session, talk)
    r = await claim_from(api, talk, out["id"])
    assert r.status_code == 201, r.text
    kinds = sorted(f.kind_code for f in await opening_files(session, r.json()["id"]))
    assert kinds == ["item_photo", "order_record"]
    assert await session.scalar(select(Claim.id).where(Claim.id == uuid.UUID(r.json()["id"])))


# ---------- C6: "Mes données" with her own files ----------

ORIGINAL = b"\xff\xd8\xff\xe0" + b"AMIRA-ORIGINAL-" * 6
SECOND = b"\xff\xd8\xff\xe0" + b"AMIRA-SECOND-" * 6
LEILA = b"\xff\xd8\xff\xe0" + b"LEILA-ORIGINAL-" * 6
MASKED = b"\xff\xd8\xff\xe0" + b"MASKED-COPY-" * 6


async def upload(api, headers, data: bytes, kind: str = "item_photo") -> str:
    """A finished evidence upload with these exact bytes."""
    r = await api.post(
        f"{API}/evidence/uploads",
        json={"kind": kind, "mime": "image/jpeg", "size_bytes": len(data)},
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


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def test_her_zip_holds_the_originals_of_the_files_she_uploaded_herself(
    api, engine, session, signup, shop, test_bucket
):
    from app.main import app

    amira = await make_person(session, signup)
    leila = await make_person(session, signup)
    filed = await upload(api, amira.headers, ORIGINAL)
    r = await file_claim(api, amira.headers, shop, filed)
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    loose = await upload(api, amira.headers, SECOND, "chat_screenshot")  # not in any dispute
    # Leila's own claim, with her own file: never in Amira's zip
    leila_file = await upload(api, leila.headers, LEILA)
    assert (await file_claim(api, leila.headers, shop, leila_file)).status_code == 201
    # a masked copy exists for Amira's file: it never goes in, only the original
    app.state.s3.put_object(Bucket=test_bucket, Key=f"masked/{filed}", Body=MASKED)
    await session.execute(
        update(Evidence)
        .where(Evidence.id == uuid.UUID(filed))
        .values(redacted_key=f"masked/{filed}", redaction_published_at=datetime.now(UTC))
    )
    # the store's answer to her claim carries a file of the store's: not hers
    answer = ClaimEntry(
        id=uuid.uuid4(),
        claim_id=uuid.UUID(claim_id),
        author_user_id=shop.user_id,
        role="respondent",
        entry_type="response",
        round=1,
        text="Nous avons expédié la bonne couleur.",
    )
    session.add(answer)
    await session.flush()
    session.add(
        Evidence(
            uploader_user_id=shop.user_id,
            entry_id=answer.id,
            kind_code="delivery_slip",
            storage_key=f"raw/{shop.user_id}/{uuid.uuid4()}",
            mime="image/jpeg",
            size_bytes=1000,
            status="uploaded",
            uploaded_at=datetime.now(UTC),
        )
    )
    await session.commit()

    ready = await build(api, engine, session, test_bucket, amira)
    originals = await read_zip_originals(ready["download_url"])
    assert originals == {f"files/{filed}.jpg": ORIGINAL, f"files/{loose}.jpg": SECOND}
    assert MASKED not in originals.values() and LEILA not in originals.values()

    files, text = await read_zip(ready["download_url"])
    # the list in the JSON: each file with its id, kind, and where its original sits in the zip
    [entry] = files["disputes_filed.json"][0]["my_entries"]
    [line] = entry["evidence"]
    assert line["id"] == filed and line["file"] == f"files/{filed}.jpg"
    assert (line["kind"], line["mime"], line["size_bytes"]) == (
        "item_photo",
        "image/jpeg",
        len(ORIGINAL),
    )
    # the files no dispute or ticket lists are in `other_files.json`
    [other] = files["other_files.json"]
    assert other["id"] == loose and other["file"] == f"files/{loose}.jpg"
    assert other["kind"] == "chat_screenshot"
    assert files["manifest.json"]["evidence_files"] == {
        "folder": "files/",
        "count": 2,
        "bytes": len(ORIGINAL) + len(SECOND),
        "max_mb": 200,
        "omitted_over_cap": False,
    }
    # nothing of the store's file, of Leila's, a storage key or the masked copy's path
    assert leila_file not in text and "delivery_slip" not in text
    assert "storage_key" not in text and "masked/" not in text


async def test_a_buyer_with_no_uploads_has_an_empty_list_and_no_files(
    api, engine, session, signup, test_bucket
):
    amira = await make_person(session, signup)
    ready = await build(api, engine, session, test_bucket, amira)
    files, _ = await read_zip(ready["download_url"])
    assert files["other_files.json"] == []
    assert files["manifest.json"]["evidence_files"]["count"] == 0
    assert await read_zip_originals(ready["download_url"]) == {}


async def test_above_the_size_cap_the_zip_holds_the_lists_only_and_says_so(
    api, engine, session, signup, shop, test_bucket
):
    amira = await make_person(session, signup)
    filed = await upload(api, amira.headers, ORIGINAL)
    assert (await file_claim(api, amira.headers, shop, filed)).status_code == 201
    loose = await upload(api, amira.headers, SECOND)
    session.add(Setting(key="data_export_files_max_mb", value=0))
    await session.commit()
    ready = await build(api, engine, session, test_bucket, amira)
    assert await read_zip_originals(ready["download_url"]) == {}
    files, _ = await read_zip(ready["download_url"])
    [line] = files["disputes_filed.json"][0]["my_entries"][0]["evidence"]
    assert line["id"] == filed and line["file"] is None  # listed, no file behind it
    [other] = files["other_files.json"]
    assert other["id"] == loose and other["file"] is None
    assert files["manifest.json"]["evidence_files"] == {
        "folder": "files/",
        "count": 2,
        "bytes": len(ORIGINAL) + len(SECOND),
        "max_mb": 0,
        "omitted_over_cap": True,
    }


async def test_an_original_that_cannot_be_read_is_left_out_and_the_copy_still_builds(
    api, engine, session, signup, shop, test_bucket
):
    from app.main import app

    amira = await make_person(session, signup)
    filed = await upload(api, amira.headers, ORIGINAL)
    assert (await file_claim(api, amira.headers, shop, filed)).status_code == 201
    kept = await upload(api, amira.headers, SECOND)
    key = await session.scalar(select(Evidence.storage_key).where(Evidence.id == uuid.UUID(filed)))
    app.state.s3.delete_object(Bucket=test_bucket, Key=key)  # the object is gone
    ready = await build(api, engine, session, test_bucket, amira)
    assert await read_zip_originals(ready["download_url"]) == {f"files/{kept}.jpg": SECOND}
    files, _ = await read_zip(ready["download_url"])
    [line] = files["disputes_filed.json"][0]["my_entries"][0]["evidence"]
    assert line["id"] == filed and line["file"] is None and line["unavailable"] is True


def test_another_persons_file_is_listed_without_a_file_and_never_goes_in_the_zip():
    me, other = uuid.uuid4(), uuid.uuid4()
    ctx = ExportContext(
        s=None,
        crypto=get_crypto(),
        user=SimpleNamespace(id=me),
        rows_max=10,  # type: ignore[arg-type]
    )

    def row(uploader, status="uploaded"):
        return Evidence(
            id=uuid.uuid4(),
            uploader_user_id=uploader,
            kind_code="item_photo",
            storage_key="evidence/x",
            mime="image/png",
            size_bytes=10,
            status=status,
            created_at=datetime.now(UTC),
        )

    mine, theirs, pending = row(me), row(other), row(me, "pending_upload")
    assert ctx.own_file(mine)["file"] == f"files/{mine.id}.png"
    assert ctx.own_file(theirs)["file"] is None
    assert ctx.own_file(pending)["file"] is None  # an upload never finished is no file of hers
    assert list(ctx.attached) == [mine.id]
