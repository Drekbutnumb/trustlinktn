"""What reads a conversation besides its two sides, and the guards as functions: no route of the
conversations lets staff in (a moderator reads one only through a ticket about one of its messages);
the order record of a dispute opened from an order (CLM-6) carries the order's conversation (masked
text, photos named, not embedded); `guard_message` on its own."""

import hashlib
import os
import uuid
from datetime import UTC, date, datetime

import httpx
import pytest
from fpdf import FPDF
from sqlalchemy import select, update

from app.models.claims import Evidence
from app.models.commerce import Order
from app.models.messaging import ConversationMessage
from app.models.users import User
from app.services.community.filters import ContentBlockedError
from app.services.conversations.guards import PHONE_MASK, guard_message, mask_numbers
from app.services.market_orders import order_record
from app.services.market_orders.order_record import conversation_lines
from app.services.order_flow import move
from tests.db.conversations_world import (
    API,
    make_talk,
    message_photo,
    open_conversation,
    read_conversation,
    say,
)
from tests.db.orders_world import order_body, put_order, unlock

pytestmark = pytest.mark.integration


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


# ---------- the guards, as functions ----------


def test_numbers_are_masked_and_a_date_or_a_size_run_is_not_a_number():
    text, masked = mask_numbers("Appelez le 22 123 456, ou le +216 98 765 432.")
    assert masked is True and text == f"Appelez le {PHONE_MASK}, ou le {PHONE_MASK}."
    assert mask_numbers("Livraison le 25.12.2024, tailles 40 42 44 46") == (
        "Livraison le 25.12.2024, tailles 40 42 44 46",
        False,
    )
    assert mask_numbers("Bonjour") == ("Bonjour", False)


async def test_guard_message_masks_flags_and_refuses(session):
    saved, masked, pay_first = await guard_message(session, "Mon numéro 22 123 456", "buyer")
    assert (saved, masked, pay_first) == (f"Mon numéro {PHONE_MASK}", True, False)
    ask = "Payez d'avance la moitié, je vous envoie le colis ensuite"
    assert await guard_message(session, ask, "store") == (ask, False, True)
    assert await guard_message(session, ask, "buyer") == (ask, False, False)  # a store's rule
    assert await guard_message(session, "pay first please", "store") == (
        "pay first please",
        False,
        True,
    )
    assert await guard_message(session, "Le paiement se fait à la livraison", "store") == (
        "Le paiement se fait à la livraison",
        False,
        False,
    )
    for word in ("Vous êtes un scammer", "ya nasab", "هذا نصاب"):
        with pytest.raises(ContentBlockedError) as caught:
            await guard_message(session, word, "buyer")
        assert caught.value.code == "accusation_not_allowed"
        assert (
            caught.value.extra["field"] == "body" and caught.value.extra["suggest"] == "file_claim"
        )
        assert caught.value.extra["spans"] and caught.value.extra["label_words"]


# ---------- staff ----------


async def test_a_moderator_has_no_route_into_a_conversation(api, session, signup, talk):
    """Staff reads a conversation only through a ticket about one of its messages (part B's staff
    route): on the conversations' own routes a moderator is a stranger like any other account."""
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id), body="Bonjour")
    cid = c["id"]
    media = await message_photo(session, talk.shop.user_id)
    sent = (await say(api, talk.shop.headers, cid, "Voici la photo", media.id)).json()
    row = await session.get(ConversationMessage, uuid.UUID(sent["id"]))
    row.removed_at = datetime.now(UTC)  # a moderator removed it after a report
    await session.commit()
    # the two sides read the removed message as removed: no text, no photo
    for headers in (talk.headers, talk.shop.headers):
        item = (await read_conversation(api, headers, cid))["items"][1]
        assert item["removed"] is True and item["body"] is None and item["photo"] is None

    mod_headers, mod_id = await signup("20 400 111")
    await session.execute(
        update(User).where(User.id == uuid.UUID(mod_id)).values(role_code="moderator")
    )
    await session.commit()
    assert (await api.get(f"{API}/me/conversations/{cid}", headers=mod_headers)).status_code == 404
    r = await api.post(
        f"{API}/me/conversations/{cid}/messages", json={"body": "x"}, headers=mod_headers
    )
    assert r.status_code == 404
    assert (
        await api.post(f"{API}/me/conversations/{cid}/read", headers=mod_headers)
    ).status_code == 404
    assert (await api.get(f"{API}/me/conversations", headers=mod_headers)).json()["items"] == []


# ---------- the order record of a dispute carries the conversation (CLM-6) ----------


class _Plain(FPDF):
    """The same page, its streams not compressed, so the test can read the text in it."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.set_compression(False)


async def upload_photo(api, headers) -> str:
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


async def test_the_order_record_of_a_claim_lists_the_orders_conversation(
    api, session, talk, test_bucket, monkeypatch
):
    from app.main import app

    monkeypatch.setattr(order_record, "FPDF", _Plain)
    await unlock(session, talk.user_id, talk.shop)  # a finished order: the buyer may order freely
    out = await put_order(api, talk.headers, order_body(talk.shop, talk.product))
    order = await session.get(Order, uuid.UUID(out["id"]))
    c = await open_conversation(api, talk.headers, order_id=out["id"])
    photo = await message_photo(session, talk.shop.user_id)
    await say(api, talk.headers, c["id"], "Vous livrez après 17 h ? Mon numéro 22 123 456")
    await say(api, talk.shop.headers, c["id"], "Oui. Payez d'avance 30 DT par D17, merci.")
    await say(api, talk.shop.headers, c["id"], "Photo du colis", photo.id)
    bad = (await say(api, talk.shop.headers, c["id"], "Message retiré par la suite")).json()
    row = await session.get(ConversationMessage, uuid.UUID(bad["id"]))
    row.removed_at = datetime.now(UTC)
    await session.commit()

    lines = await conversation_lines(session, order)
    assert [(who, text) for _, who, text in lines] == [
        ("Acheteur", f"Vous livrez après 17 h ? Mon numéro {PHONE_MASK}"),
        ("Boutique", "Oui. Payez d'avance 30 DT par D17, merci."),
        ("Boutique", f"Photo du colis [photo : {photo.id}.jpg]"),
        ("Boutique", "(retiré par un modérateur)"),
    ]
    assert lines == sorted(lines, key=lambda x: x[0])

    # a claim from this order gets the record, with the conversation in it
    for step in ("confirmed", "shipped", "delivered"):
        await move(session, order, step, actor_user_id=talk.shop.user_id)
    await session.commit()
    evidence_id = await upload_photo(api, talk.headers)
    r = await api.post(
        f"{API}/claims",
        json={
            "title": "Produit pas comme sur la photo",
            "direction": "buyer_to_seller",
            "target": {"type": "profile", "value": talk.shop.profile.url},
            "incident_date": date.today().isoformat(),
            "amount": "96.000",
            "text": "La robe reçue n'a pas la couleur de l'annonce.",
            "evidence_ids": [evidence_id],
            "order_id": out["id"],
        },
        headers=talk.headers,
    )
    assert r.status_code == 201, r.text
    record = await session.scalar(select(Evidence).where(Evidence.kind_code == "order_record"))
    body = app.state.s3.get_object(Bucket=test_bucket, Key=record.storage_key)["Body"].read()
    assert hashlib.sha256(body).digest() == record.sha256
    text = body.decode("latin-1")
    assert "Messages de la commande" in text and "Textes tels qu'enregistr" in text
    # (a long line wraps in the page: each fact below sits inside one line)
    for fact in (
        "Acheteur : Vous livrez apr",
        "Boutique : Oui. Payez d'avance",
        "[photo :",
        f"{photo.id}.jpg]",
        "retiré par un modérateur",
    ):
        assert fact in text, fact
    # the number was masked before it was ever saved: it cannot be in the record
    assert "22 123 456" not in text and "123 456" not in text
    assert "Message retiré par la suite" not in text
    # the photo is named, not embedded: the record stays a one-page text file
    assert text.count("/Subtype /Image") == 0


async def test_an_order_without_a_conversation_gets_no_messages_section(
    api, session, talk, monkeypatch
):
    monkeypatch.setattr(order_record, "FPDF", _Plain)
    order = await put_order(api, talk.headers, order_body(talk.shop, talk.product))
    row = await session.get(Order, uuid.UUID(order["id"]))
    assert await conversation_lines(session, row) == []
    pdf = order_record.render_order_record(
        row,
        "Chic Store",
        [],
        [("Passée", row.created_at)],
        mode_name=None,
        governorate_name=None,
        carrier_name=None,
        made_at=datetime.now(UTC),
    )
    assert "Messages de la commande" not in pdf.decode("latin-1")
