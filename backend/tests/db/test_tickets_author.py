"""TKT-2 (the author's side): my tickets newest first, one ticket with its thread, a follow-up while
it is open, "read". Only the author sees a ticket; the files stay private (names only)."""

import uuid

import pytest
from sqlalchemy import select, update

from app.models.images import Notification
from app.models.messaging import Ticket
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.tickets_world import (
    ACCOUNT_TICKET,
    API,
    BODY,
    ago,
    kinds_of,
    make_staff,
    set_setting,
    upload_proof,
)

pytestmark = pytest.mark.integration

TICKETS = f"{API}/me/tickets"
STAFF = f"{API}/admin/tickets"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Mode Sfax")


async def send(api, headers, **fields) -> dict:
    r = await api.post(TICKETS, json={**ACCOUNT_TICKET, **fields}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def listing(api, headers, **params) -> dict:
    r = await api.get(TICKETS, params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def backdate(session, ticket_id: str, **delta) -> None:
    await session.execute(
        update(Ticket).where(Ticket.id == uuid.UUID(ticket_id)).values(created_at=ago(**delta))
    )
    await session.commit()


# ---------- the list ----------


async def test_my_tickets_are_listed_newest_first_with_their_status(api, session, signup):
    headers, _ = await buyer(session, signup)
    assert await listing(api, headers) == {"items": [], "next_cursor": None}
    old = await send(
        api, headers, reason="account_data", body="Une question sur mes données, merci."
    )
    new = await send(api, headers)
    await backdate(session, old["id"], days=3)
    page = await listing(api, headers)
    assert [t["id"] for t in page["items"]] == [new["id"], old["id"]]
    row = page["items"][0]
    assert set(row) == {
        "id", "number", "subject", "reason", "subject_name", "reason_name", "status",
        "status_name", "target_label", "created_at", "last_answer_at", "unread_answer",
    }  # fmt: skip
    assert (row["subject"], row["reason"], row["status"]) == (
        "account",
        "account_change_number",
        "received",
    )
    assert row["status_name"] == {"fr": "Reçu", "ar": "تمّ الاستلام", "en": "Received"}
    assert row["reason_name"]["fr"] == "Je veux changer de numéro"
    assert (row["target_label"], row["last_answer_at"], row["unread_answer"]) == (None, None, False)


async def test_the_list_is_mine_only_and_pages_with_a_cursor(api, session, signup):
    headers, _ = await buyer(session, signup)
    other, _ = await buyer(session, signup)
    ids = []
    for n in range(3):
        ids.append((await send(api, headers))["id"])
        await backdate(session, ids[-1], hours=10 - n)
    await send(api, other)
    first = await listing(api, headers, limit=2)
    assert [t["id"] for t in first["items"]] == [ids[2], ids[1]] and first["next_cursor"]
    rest = await listing(api, headers, limit=2, cursor=first["next_cursor"])
    assert [t["id"] for t in rest["items"]] == [ids[0]] and rest["next_cursor"] is None
    r = await api.get(TICKETS, params={"cursor": "garbage"}, headers=headers)
    assert r.status_code == 422 and code(r) == "invalid_cursor"
    assert (await api.get(TICKETS)).status_code == 401


# ---------- one ticket ----------


async def test_a_ticket_reads_with_its_proofs_by_name_and_its_history(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    proofs = [await upload_proof(api, headers), await upload_proof(api, headers, "item_photo")]
    created = await send(
        api,
        headers,
        subject="store",
        reason="store_pay_first",
        target_type="store",
        target_id=str(shop.profile.id),
        body="La boutique demande un acompte avant d'envoyer le colis.",
        evidence_ids=proofs,
    )
    r = await api.get(f"{TICKETS}/{created['id']}", headers=headers)
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["body"] == "La boutique demande un acompte avant d'envoyer le colis."
    assert (t["target_label"], t["target_url"], t["can_write"]) == ("Mode Sfax", None, True)
    assert [(p["id"], p["kind"], p["name"]) for p in t["proofs"]] == [
        (proofs[0], "chat_screenshot", "chat_screenshot-1.jpg"),
        (proofs[1], "item_photo", "item_photo-2.jpg"),
    ]
    assert all(set(p) == {"id", "kind", "name"} for p in t["proofs"])  # names only: no file link
    assert t["messages"] == []
    assert [h["status"] for h in t["history"]] == ["received"]
    assert t["history"][0]["at"] == t["created_at"]
    assert str(uid) not in str(t) and "author" not in t  # nothing about who is behind it


async def test_a_ticket_is_the_authors_alone(api, session, signup):
    headers, _ = await buyer(session, signup)
    other, _ = await buyer(session, signup)
    mod, _ = await make_staff(signup, session)
    created = await send(api, headers)
    for who in (other, mod):  # not even a moderator reads it through the author's route
        r = await api.get(f"{TICKETS}/{created['id']}", headers=who)
        assert r.status_code == 404 and code(r) == "not_found"
        r = await api.post(
            f"{TICKETS}/{created['id']}/messages", json={"body": "Bonjour"}, headers=who
        )
        assert r.status_code == 404
        assert (await api.post(f"{TICKETS}/{created['id']}/read", headers=who)).status_code == 404
    assert (await api.get(f"{TICKETS}/{uuid.uuid4()}", headers=headers)).status_code == 404
    assert (await api.get(f"{TICKETS}/{created['id']}")).status_code == 401


# ---------- the thread ----------


async def test_the_author_writes_while_the_ticket_is_open(api, session, signup):
    headers, uid = await buyer(session, signup)
    created = await send(api, headers)
    url = f"{TICKETS}/{created['id']}/messages"
    r = await api.post(
        url, json={"body": "J'ajoute que mon ancien numéro est coupé."}, headers=headers
    )
    assert r.status_code == 201, r.text
    out = r.json()
    assert (out["from_staff"], out["body"]) == (False, "J'ajoute que mon ancien numéro est coupé.")
    assert out["id"] and out["at"]
    detail = (await api.get(f"{TICKETS}/{created['id']}", headers=headers)).json()
    assert [(m["from_staff"], m["body"]) for m in detail["messages"]] == [
        (False, "J'ajoute que mon ancien numéro est coupé.")
    ]
    # nobody is told about the author's own message, and the ticket stays "received"
    assert detail["status"] == "received" and await kinds_of(session, uid) == []


async def test_a_follow_up_has_the_same_text_rules(api, session, signup):
    headers, _ = await buyer(session, signup)
    created = await send(api, headers)
    url = f"{TICKETS}/{created['id']}/messages"
    assert code(await api.post(url, json={"body": "   "}, headers=headers)) == "body_too_short"
    assert code(await api.post(url, json={"body": "x" * 4001}, headers=headers)) == "body_too_long"
    r = await api.post(url, json={"body": "Ce vendeur est un arnaqueur"}, headers=headers)
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert r.json()["error"]["suggest"] == "file_claim"
    r = await api.post(url, json={"body": "Mon numéro est le 22 123 456."}, headers=headers)
    assert r.status_code == 201, r.text  # a phone number is fine: only staff read it
    assert (await api.post(url, json={"body": "ok"})).status_code == 401


async def test_follow_ups_are_limited_per_day(api, session, signup):
    headers, _ = await buyer(session, signup)
    created = await send(api, headers)
    await set_setting(session, "ticket_messages_per_day", 2)
    url = f"{TICKETS}/{created['id']}/messages"
    assert code(await api.post(url, json={"body": "   "}, headers=headers)) == "body_too_short"
    for text in ("Premier ajout", "Deuxième ajout"):
        assert (await api.post(url, json={"body": text}, headers=headers)).status_code == 201
    r = await api.post(url, json={"body": "Troisième ajout"}, headers=headers)
    assert r.status_code == 429 and code(r) == "rate_limited"


async def test_a_handled_ticket_takes_no_more_words(api, session, signup):
    headers, _ = await buyer(session, signup)
    mod, _ = await make_staff(signup, session)
    created = await send(api, headers)
    r = await api.post(f"{STAFF}/{created['id']}/status", json={"status": "handled"}, headers=mod)
    assert r.status_code == 200, r.text
    r = await api.post(
        f"{TICKETS}/{created['id']}/messages", json={"body": "Encore une chose"}, headers=headers
    )
    assert r.status_code == 409 and code(r) == "ticket_handled"
    detail = (await api.get(f"{TICKETS}/{created['id']}", headers=headers)).json()
    assert (detail["status"], detail["can_write"]) == ("handled", False)
    # reopened by the platform: the author can write again
    await api.post(f"{STAFF}/{created['id']}/status", json={"status": "in_progress"}, headers=mod)
    r = await api.post(
        f"{TICKETS}/{created['id']}/messages", json={"body": "Merci de rouvrir"}, headers=headers
    )
    assert r.status_code == 201, r.text


# ---------- answers and "read" ----------


async def test_an_answer_is_unread_until_the_author_opens_the_ticket(api, session, signup):
    headers, uid = await buyer(session, signup)
    mod, _ = await make_staff(signup, session)
    first = await send(api, headers)
    second = await send(
        api, headers, reason="account_other", body="Une autre question sur mon compte."
    )
    r = await api.post(
        f"{STAFF}/{first['id']}/messages", json={"body": "Nous regardons."}, headers=mod
    )
    assert r.status_code == 201, r.text
    rows = {t["id"]: t for t in (await listing(api, headers))["items"]}
    assert rows[first["id"]]["unread_answer"] is True
    assert rows[first["id"]]["last_answer_at"] == r.json()["at"]
    assert rows[second["id"]]["unread_answer"] is False
    assert rows[first["id"]]["status"] == "in_progress"  # the first answer opens it
    detail = (await api.get(f"{TICKETS}/{first['id']}", headers=headers)).json()
    assert [(m["from_staff"], m["body"]) for m in detail["messages"]] == [(True, "Nous regardons.")]
    assert detail["unread_answer"] is True  # reading does not mark it: "read" does
    assert (await api.post(f"{TICKETS}/{first['id']}/read", headers=headers)).status_code == 204
    rows = {t["id"]: t for t in (await listing(api, headers))["items"]}
    assert rows[first["id"]]["unread_answer"] is False
    unread = await session.scalars(
        select(Notification.id).where(Notification.user_id == uid, Notification.read_at.is_(None))
    )
    assert list(unread) == []
    # a new answer is unread again
    await api.post(f"{STAFF}/{first['id']}/messages", json={"body": "Voici la suite."}, headers=mod)
    rows = {t["id"]: t for t in (await listing(api, headers))["items"]}
    assert rows[first["id"]]["unread_answer"] is True


async def test_read_only_clears_this_tickets_notices(api, session, signup):
    headers, uid = await buyer(session, signup)
    mod, _ = await make_staff(signup, session)
    first = await send(api, headers)
    second = await send(api, headers)
    for t in (first, second):
        await api.post(f"{STAFF}/{t['id']}/messages", json={"body": "Bien reçu."}, headers=mod)
    await api.post(f"{STAFF}/{first['id']}/status", json={"status": "handled"}, headers=mod)
    assert len(await kinds_of(session, uid)) == 3
    await api.post(f"{TICKETS}/{first['id']}/read", headers=headers)
    unread = await session.scalars(
        select(Notification).where(Notification.user_id == uid, Notification.read_at.is_(None))
    )
    left = list(unread)
    assert [(n.kind, n.payload["ticket_id"]) for n in left] == [("ticket.answered", second["id"])]
    rows = {t["id"]: t["unread_answer"] for t in (await listing(api, headers))["items"]}
    assert rows == {first["id"]: False, second["id"]: True}


async def test_the_history_follows_the_status(api, session, signup):
    headers, _ = await buyer(session, signup)
    mod, _ = await make_staff(signup, session)
    created = await send(api, headers)
    await api.post(
        f"{STAFF}/{created['id']}/status",
        json={"status": "in_progress", "note": "interne"},
        headers=mod,
    )
    await api.post(f"{STAFF}/{created['id']}/status", json={"status": "handled"}, headers=mod)
    t = (await api.get(f"{TICKETS}/{created['id']}", headers=headers)).json()
    assert [h["status"] for h in t["history"]] == ["received", "in_progress", "handled"]
    assert "interne" not in str(t)  # the staff's note is not the author's to read
    assert t["status_name"]["fr"] == "Traité"


async def test_a_ticket_body_is_kept_as_sent(api, session, signup):
    headers, _ = await buyer(session, signup)
    text = BODY + "  \n  deuxième ligne"
    created = await send(api, headers, body=text)
    detail = (await api.get(f"{TICKETS}/{created['id']}", headers=headers)).json()
    assert detail["body"] == text.strip()
