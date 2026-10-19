import json
import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import select, update

from app.models.claims import Evidence
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.models.messaging import ConversationMessage
from tests.db.conversations_world import open_conversation, say
from tests.db.market_world import API, code, open_store
from tests.db.store_order_world import STORE, World, act, make_world, place

pytestmark = pytest.mark.integration


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


async def make_evidence(
    session, user_id: uuid.UUID, *, mime: str = "image/jpeg", status: str = "uploaded"
) -> Evidence:
    evidence = Evidence(
        uploader_user_id=user_id,
        kind_code="item_photo",
        storage_key=f"raw/{user_id}/{uuid.uuid4()}",
        mime=mime,
        size_bytes=1000,
        status=status,
        uploaded_at=datetime.now(UTC) if status == "uploaded" else None,
    )
    session.add(evidence)
    await session.commit()
    return evidence


async def put_photo(api, w: World, order: Order, evidence: Evidence | uuid.UUID, headers=None):
    evidence_id = evidence.id if isinstance(evidence, Evidence) else evidence
    return await api.put(
        f"{STORE}/{order.id}/parcel-photo",
        json={"evidence_id": str(evidence_id)},
        headers=headers or w.shop.headers,
    )


async def events_of(session, order: Order) -> list[OrderEvent]:
    return list(
        await session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id)
            .order_by(OrderEvent.created_at, OrderEvent.id)
            .execution_options(populate_existing=True)
        )
    )


async def test_the_store_keeps_a_photo_of_the_packed_parcel(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    evidence = await make_evidence(session, w.shop.user_id)

    r = await put_photo(api, w, order, evidence)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["id"] == str(order.id) and out["status"] == "confirmed"
    assert out["parcel_photo"]["evidence_id"] == str(evidence.id)
    assert out["parcel_photo"]["taken_at"] is not None
    assert out["buyer_record"] is None
    assert (await session.scalars(select(OrderContactView))).all() == []

    events = await events_of(session, order)
    assert [e.status for e in events] == ["pending_confirmation", "confirmed", "confirmed"]
    assert events[-1].note == "parcel_photo" and events[-1].actor_user_id == w.shop.user_id

    detail = await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)
    assert detail.json()["parcel_photo"]["evidence_id"] == str(evidence.id)
    assert [s["note"] for s in detail.json()["steps"]][-1] == "parcel_photo"
    packing = (await api.get(f"{STORE}/packing", headers=w.shop.headers)).json()
    assert packing["parcels"] == [
        {
            "order_id": str(order.id),
            "reference": order.reference,
            "parcel_photo": out["parcel_photo"],
        }
    ]
    listed = (await api.get(STORE, headers=w.shop.headers)).json()["items"][0]
    assert "parcel_photo" not in listed


async def test_an_order_without_a_photo_says_null_and_a_new_photo_replaces_the_last(
    api, session, world
):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    detail = (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()
    assert detail["parcel_photo"] is None
    packing_none = (await api.get(f"{STORE}/packing", headers=w.shop.headers)).json()
    assert packing_none["parcels"] == []

    first = await make_evidence(session, w.shop.user_id)
    second = await make_evidence(session, w.shop.user_id, mime="image/png")
    assert (await put_photo(api, w, order, first)).status_code == 200
    r = await put_photo(api, w, order, second)
    assert r.status_code == 200 and r.json()["parcel_photo"]["evidence_id"] == str(second.id)
    notes = [e.note for e in await events_of(session, order)]
    assert notes.count("parcel_photo") == 2
    still = await session.get(Evidence, first.id)
    assert still is not None


async def test_a_photo_only_goes_with_a_confirmed_or_shipped_order(api, session, world):
    w = world
    evidence = await make_evidence(session, w.shop.user_id)
    for steps in (
        (),
        ("declined",),
        ("confirmed", "shipped", "delivered"),
        ("cancelled",),
    ):
        order = await place(session, w, steps=steps)
        r = await put_photo(api, w, order, evidence)
        assert r.status_code == 409, steps
        assert code(r) == "order_state_invalid"
        assert r.json()["error"]["status"] == (steps[-1] if steps else "pending_confirmation")
        await session.refresh(order)
        assert order.parcel_photo_evidence_id is None


async def test_the_file_must_be_an_uploaded_image_of_this_account(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    cases = [
        (await make_evidence(session, w.shop.user_id, mime="application/pdf"), 422),
        (await make_evidence(session, w.shop.user_id, mime="video/mp4"), 422),
        (await make_evidence(session, w.shop.user_id, status="pending_upload"), 409),
        (await make_evidence(session, w.buyer_id), 404),
        (uuid.uuid4(), 404),
    ]
    wanted = ["evidence_not_an_image", "evidence_not_an_image", "evidence_not_uploaded"]
    wanted += ["evidence_not_found", "evidence_not_found"]
    for (evidence, status), expected in zip(cases, wanted, strict=True):
        r = await put_photo(api, w, order, evidence)
        assert (r.status_code, code(r)) == (status, expected)
    await session.refresh(order)
    assert order.parcel_photo_evidence_id is None


async def test_the_photo_is_the_stores_alone(api, session, signup, verified_stores, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    evidence = await make_evidence(session, w.shop.user_id)
    buyer_before = (await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)).json()
    assert (await put_photo(api, w, order, evidence)).status_code == 200

    r = await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)
    assert r.status_code == 200
    seen = r.json()
    assert "parcel_photo" not in seen and str(evidence.id) not in r.text
    assert seen["history"] == buyer_before["history"]
    assert seen["steps"] == buyer_before["steps"]
    assert seen["last_event"] == buyer_before["last_event"]
    listed = (await api.get(f"{API}/me/orders", headers=w.buyer_headers)).json()[0]
    assert listed["last_event"] == buyer_before["last_event"]

    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    mine = await make_evidence(session, other.user_id)
    r = await put_photo(api, w, order, mine, headers=other.headers)
    assert r.status_code == 404 and code(r) == "not_found"
    r = await put_photo(api, w, order, evidence, headers=w.buyer_headers)
    assert r.status_code == 404 and code(r) == "no_store"


async def test_a_wrong_tracking_number_is_corrected_while_shipped(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    r = await act(api, w, order, "ship", {"tracking_number": "TRK-0001"})
    assert r.json()["tracking_number"] == "TRK-0001"

    r = await api.patch(
        f"{STORE}/{order.id}/tracking", json={"tracking": "  TRK-1000 "}, headers=w.shop.headers
    )
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["tracking_number"] == "TRK-1000" and out["tracking"]["tracking_number"] == "TRK-1000"
    assert out["status"] == "shipped" and out["buyer_record"] is None

    event = (await events_of(session, order))[-1]
    assert event.status == "shipped" and event.actor_user_id == w.shop.user_id
    assert event.note.startswith("tracking_changed: ")
    assert json.loads(event.note.split(": ", 1)[1]) == {"old": "TRK-0001", "new": "TRK-1000"}
    assert out["steps"][-1]["note"] == event.note

    mine = (await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)).json()
    assert mine["tracking_number"] == "TRK-1000"

    r = await api.patch(
        f"{STORE}/{order.id}/tracking", json={"tracking": "TRK-1000"}, headers=w.shop.headers
    )
    assert r.status_code == 200
    assert len(await events_of(session, order)) == len(out["steps"])


async def test_a_number_can_be_typed_when_there_was_none(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    r = await api.patch(
        f"{STORE}/{order.id}/tracking", json={"tracking": "ZX 99"}, headers=w.shop.headers
    )
    assert r.status_code == 200 and r.json()["tracking_number"] == "ZX 99"
    note = (await events_of(session, order))[-1].note
    assert json.loads(note.split(": ", 1)[1]) == {"old": None, "new": "ZX 99"}


async def test_the_tracking_is_only_corrected_while_the_order_is_shipped(api, session, world):
    w = world
    for steps in ((), ("confirmed",), ("confirmed", "shipped", "delivered"), ("declined",)):
        order = await place(session, w, steps=steps)
        r = await api.patch(
            f"{STORE}/{order.id}/tracking", json={"tracking": "TRK-7"}, headers=w.shop.headers
        )
        assert r.status_code == 409, steps
        assert code(r) == "order_state_invalid"
    for bad in ("", "   "):
        order = await place(session, w, steps=("confirmed", "shipped"))
        r = await api.patch(
            f"{STORE}/{order.id}/tracking", json={"tracking": bad}, headers=w.shop.headers
        )
        assert r.status_code == 422 and code(r) == "tracking_invalid", bad
    r = await api.patch(
        f"{STORE}/{order.id}/tracking", json={"tracking": "x" * 65}, headers=w.shop.headers
    )
    assert r.status_code == 422


async def mark_read(api, headers, conversation_id: str) -> None:
    r = await api.post(f"{API}/me/conversations/{conversation_id}/read", headers=headers)
    assert r.status_code == 204, r.text


async def buyer_row(api, w: World, order: Order) -> dict:
    rows = (await api.get(f"{API}/me/orders", headers=w.buyer_headers)).json()
    return next(r for r in rows if r["id"] == str(order.id))


async def store_row(api, w: World, order: Order) -> dict:
    page = (await api.get(STORE, headers=w.shop.headers)).json()
    return next(r for r in page["items"] if r["id"] == str(order.id))


async def test_an_order_without_a_conversation_has_no_last_message(api, session, world):
    w = world
    order = await place(session, w)
    for row in (await buyer_row(api, w, order), await store_row(api, w, order)):
        assert row["last_message"] is None and row["unread"] == 0


async def test_the_lists_show_the_last_message_and_what_each_side_has_not_read(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    other = await place(session, w)
    conv = await open_conversation(api, w.buyer_headers, order_id=str(order.id))

    long = "Bonjour, " + "pouvez-vous passer après dix-sept heures, s'il vous plaît ? " * 3
    await say(api, w.buyer_headers, conv["id"], long)
    await say(api, w.buyer_headers, conv["id"], "Merci d'avance")

    row = await store_row(api, w, order)
    assert row["unread"] == 2
    assert row["last_message"]["preview"] == "Merci d'avance"
    assert row["last_message"]["mine"] is False and row["last_message"]["photo"] is False
    mine = await buyer_row(api, w, order)
    assert mine["unread"] == 0 and mine["last_message"]["mine"] is True
    assert (await store_row(api, w, other))["last_message"] is None

    await say(api, w.shop.headers, conv["id"], long)
    mine = await buyer_row(api, w, order)
    assert mine["unread"] == 1 and mine["last_message"]["mine"] is False
    preview = mine["last_message"]["preview"]
    assert len(preview) <= 80 and preview.endswith("…") and "\n" not in preview
    assert long.startswith(preview[:-1])
    store = await store_row(api, w, order)
    assert store["last_message"]["mine"] is True and store["unread"] == 0

    await mark_read(api, w.buyer_headers, conv["id"])
    assert (await buyer_row(api, w, order))["unread"] == 0
    await say(api, w.buyer_headers, conv["id"], "Et pour la couleur ?")
    assert (await store_row(api, w, order))["unread"] == 1
    await mark_read(api, w.shop.headers, conv["id"])
    assert (await store_row(api, w, order))["unread"] == 0

    detail = (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()
    assert detail["unread"] == 0 and detail["last_message"]["preview"] == "Et pour la couleur ?"
    one = (await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)).json()
    assert one["unread"] == 0 and one["last_message"]["mine"] is True


async def test_a_phone_number_is_masked_in_the_preview_and_a_removed_message_is_left_out(
    api, session, world
):
    w = world
    order = await place(session, w, steps=("confirmed",))
    conv = await open_conversation(api, w.buyer_headers, order_id=str(order.id))
    await say(api, w.buyer_headers, conv["id"], "Le livreur peut me joindre ?")
    r = await say(api, w.buyer_headers, conv["id"], "Appelez-moi au 22 123 456 svp")
    assert r.status_code == 201
    row = await store_row(api, w, order)
    assert "123 456" not in row["last_message"]["preview"]
    assert "22123456" not in row["last_message"]["preview"].replace(" ", "")

    await session.execute(
        update(ConversationMessage)
        .where(ConversationMessage.id == uuid.UUID(r.json()["id"]))
        .values(removed_at=datetime.now(UTC))
    )
    await session.commit()
    row = await store_row(api, w, order)
    assert row["last_message"]["preview"] == "Le livreur peut me joindre ?"
    assert row["unread"] == 1
