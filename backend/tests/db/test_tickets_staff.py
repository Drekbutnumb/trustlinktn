"""TKT-1 (the staff side): the queue (open first, oldest first, due dates), one ticket in full (the
author, the thing, the proofs, the report, the conversation of a message ticket), answers, status,
assignment, removing a message of an order conversation. Moderators and admins only; a party to the
ticket cannot handle it; every sensitive reading and decision is in the audit log."""

import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select, update

from app.main import app as fastapi_app
from app.models.catalogue import ProductComment
from app.models.messaging import (
    Conversation,
    ConversationMessage,
    Ticket,
    TicketMessage,
    TicketStatus,
)
from app.models.system import AuditLog
from app.models.users import User
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.tickets_world import (
    ACCOUNT_TICKET,
    API,
    BODY,
    add_comment,
    add_conversation,
    add_order,
    add_post,
    ago,
    kinds_of,
    make_staff,
    upload_proof,
)

pytestmark = pytest.mark.integration

TICKETS = f"{API}/me/tickets"
STAFF = f"{API}/admin/tickets"
REMOVE = f"{API}/admin/conversations/messages"
_NUMBERS = iter(range(20000, 90000))


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Mode Sfax")


@pytest.fixture
async def mod(session, signup):
    return await make_staff(signup, session)  # (headers, user id)


async def send(api, headers, **fields) -> dict:
    r = await api.post(TICKETS, json={**ACCOUNT_TICKET, **fields}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def put_ticket(session, author_id, *, age: timedelta, status: str = "received", **fields):
    """A ticket row written directly, with its age (the queue is ordered by it)."""
    values = {
        "subject_code": "account",
        "reason_code": "account_other",
        "body": BODY,
        "created_at": ago(seconds=age.total_seconds()),
        **fields,
    }
    ticket = Ticket(
        number=f"T-{next(_NUMBERS)}", author_user_id=author_id, status_code=status, **values
    )
    session.add(ticket)
    await session.commit()
    return ticket


async def audits(session, action: str, target_id=None) -> list[AuditLog]:
    stmt = select(AuditLog).where(AuditLog.action == action)
    if target_id is not None:
        stmt = stmt.where(AuditLog.target_id == str(target_id))
    return list(await session.scalars(stmt.order_by(AuditLog.created_at, AuditLog.id)))


async def staff_get(api, headers, ticket_id) -> dict:
    r = await api.get(f"{STAFF}/{ticket_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- who may ----------


async def test_the_staff_routes_are_for_moderators_and_admins(api, session, signup, mod):
    headers, _ = await buyer(session, signup)
    created = await send(api, headers)
    t = created["id"]
    calls = [
        ("get", STAFF, None),
        ("get", f"{STAFF}/{t}", None),
        ("post", f"{STAFF}/{t}/messages", {"body": "Bonjour"}),
        ("post", f"{STAFF}/{t}/status", {"status": "handled"}),
        ("post", f"{STAFF}/{t}/assign", {}),
        ("post", f"{REMOVE}/{uuid.uuid4()}/remove", {"reason": "Insulte"}),
    ]
    for method, url, body in calls:
        send_it = getattr(api, method)
        kwargs = {"json": body} if body is not None else {}
        assert (await send_it(url, headers=headers, **kwargs)).status_code == 403, url
        assert (await send_it(url, **kwargs)).status_code == 401, url
    admin, _ = await make_staff(signup, session, "admin")
    assert (await api.get(STAFF, headers=admin)).status_code == 200
    assert (await api.get(STAFF, headers=mod[0])).status_code == 200


# ---------- the queue ----------


async def test_the_queue_is_open_first_then_oldest_first(api, session, signup, mod):
    _, uid = await buyer(session, signup)
    day = timedelta(days=1)
    old_handled = await put_ticket(session, uid, age=10 * day, status="handled")
    newest = await put_ticket(session, uid, age=1 * day)
    in_progress = await put_ticket(session, uid, age=3 * day, status="in_progress")
    middle = await put_ticket(session, uid, age=2 * day)
    oldest_handled = await put_ticket(session, uid, age=20 * day, status="handled")
    r = await api.get(STAFF, headers=mod[0])
    assert r.status_code == 200, r.text
    expected = [in_progress, middle, newest, oldest_handled, old_handled]
    assert [t["id"] for t in r.json()["items"]] == [str(t.id) for t in expected]
    # paged with a cursor, across the line between open and handled
    seen, cursor = [], None
    while True:
        params = {"limit": 2, **({"cursor": cursor} if cursor else {})}
        page = (await api.get(STAFF, params=params, headers=mod[0])).json()
        assert len(page["items"]) <= 2
        seen += [t["id"] for t in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == [str(t.id) for t in expected]
    r = await api.get(STAFF, params={"cursor": "garbage"}, headers=mod[0])
    assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_the_queue_filters_and_counts(api, session, signup, mod):
    _, uid = await buyer(session, signup)
    day = timedelta(days=1)
    received = await put_ticket(session, uid, age=1 * day)
    progress = await put_ticket(session, uid, age=2 * day, status="in_progress")
    handled = await put_ticket(
        session, uid, age=3 * day, status="handled", subject_code="idea", reason_code="idea_bug"
    )

    async def ids(**params):
        r = await api.get(STAFF, params=params, headers=mod[0])
        assert r.status_code == 200, r.text
        return [t["id"] for t in r.json()["items"]], r.json()["counts"]

    assert (await ids(status="open"))[0] == [str(progress.id), str(received.id)]
    assert (await ids(status="handled"))[0] == [str(handled.id)]
    assert (await ids(status="received"))[0] == [str(received.id)]
    assert (await ids(subject="idea"))[0] == [str(handled.id)]
    assert (await ids(assigned="none"))[0] == [str(progress.id), str(received.id), str(handled.id)]
    assert (await ids(assigned="me"))[0] == []
    await api.post(f"{STAFF}/{received.id}/assign", headers=mod[0])
    assert (await ids(assigned="me"))[0] == [str(received.id)]
    _, counts = await ids()
    assert counts == {"open": 2, "received": 1, "in_progress": 1, "handled": 1, "overdue": 1}
    r = await api.get(STAFF, params={"status": "nope"}, headers=mod[0])
    assert r.status_code == 422 and code(r) == "invalid_status"
    assert (await api.get(STAFF, params={"assigned": "other"}, headers=mod[0])).status_code == 422


async def test_due_dates_and_overdue_follow_the_setting_and_the_first_answer(
    api, session, signup, mod
):
    _, uid = await buyer(session, signup)
    old = await put_ticket(session, uid, age=timedelta(hours=60))
    fresh = await put_ticket(session, uid, age=timedelta(hours=2))

    async def row(ticket):
        items = (await api.get(STAFF, headers=mod[0])).json()["items"]
        return next(t for t in items if t["id"] == str(ticket.id))

    r = await row(old)
    assert r["overdue"] is True and r["first_answer_at"] is None
    due = (await session.scalar(select(Ticket.created_at).where(Ticket.id == old.id))) + timedelta(
        hours=48
    )
    assert r["due_at"].startswith(due.strftime("%Y-%m-%dT%H:%M")[:16])
    assert (await row(fresh))["overdue"] is False
    await api.post(f"{STAFF}/{old.id}/messages", json={"body": "Nous regardons."}, headers=mod[0])
    r = await row(old)
    assert r["overdue"] is False and r["first_answer_at"] and r["messages_count"] == 1
    assert r["last_message_at"] == r["first_answer_at"]
    from app.services.tickets.settings import DEFAULTS  # the contract's default is 48 hours

    assert DEFAULTS["ticket_answer_hours"] == 48


# ---------- a ticket in full ----------


async def test_a_ticket_in_full_shows_the_author_the_thing_and_the_proofs(
    api, session, signup, shop, mod
):
    headers, uid = await buyer(session, signup)
    nickname = await session.scalar(select(User.nickname).where(User.id == uid))
    proof = await upload_proof(api, headers)
    created = await send(
        api,
        headers,
        subject="store",
        reason="store_pay_first",
        target_type="store",
        target_id=str(shop.profile.id),
        body="La boutique demande un acompte avant d'envoyer le colis.",
        evidence_ids=[proof],
    )
    t = await staff_get(api, mod[0], created["id"])
    assert t["author"] == {
        "user_id": str(uid),
        "nickname": nickname,
        "status": "active",
        "joined_at": t["author"]["joined_at"],
    }
    assert t["target"] == {
        "type": "store",
        "id": str(shop.profile.id),
        "label": "Mode Sfax",
        "link": "/stores/mode-sfax",
        "exists": True,
    }
    assert (t["number"], t["subject"], t["reason"], t["status"]) == (
        created["number"],
        "store",
        "store_pay_first",
        "received",
    )
    assert t["body"] == "La boutique demande un acompte avant d'envoyer le colis."
    [p] = t["proofs"]
    assert (p["id"], p["kind"], p["mime"], p["expires_in"]) == (
        proof,
        "chat_screenshot",
        "image/jpeg",
        300,
    )
    assert p["url"].startswith("http")
    assert (t["content_report"], t["conversation"], t["messages"]) == (None, None, [])
    assert [h["status"] for h in t["history"]] == ["received"]
    assert "+216" not in str(t) and t["handled_at"] is None  # a nickname, never a phone number
    # opening an original is audited, with the staff member's name
    views = await audits(session, "evidence.view_original", proof)
    assert [a.actor_id for a in views] == [mod[1]]
    assert (await api.get(f"{STAFF}/{uuid.uuid4()}", headers=mod[0])).status_code == 404


async def test_a_target_that_is_gone_is_flagged_and_a_pasted_link_is_shown(
    api, session, signup, mod
):
    _, uid = await buyer(session, signup)
    gone = await put_ticket(
        session,
        uid,
        age=timedelta(hours=1),
        subject_code="product",
        reason_code="product_other",
        target_type="product",
        target_id=uuid.uuid4(),
    )
    t = await staff_get(api, mod[0], gone.id)
    assert (t["target"]["exists"], t["target"]["label"], t["target"]["link"]) == (False, None, None)
    pasted = await put_ticket(
        session,
        uid,
        age=timedelta(hours=1),
        subject_code="store",
        reason_code="store_other",
        target_type="store",
        target_url="https://www.facebook.com/page.inconnue",
    )
    t = await staff_get(api, mod[0], pasted.id)
    assert (
        t["target"]["exists"] is False
        and t["target_url"] == "https://www.facebook.com/page.inconnue"
    )
    assert t["target_label"] == "https://www.facebook.com/page.inconnue"
    plain = await put_ticket(session, uid, age=timedelta(hours=1))
    assert (await staff_get(api, mod[0], plain.id))["target"] is None


async def test_a_ticket_about_a_comment_shows_the_report_filed_with_it(
    api, session, signup, shop, mod
):
    headers, uid = await buyer(session, signup)
    _, author_id = await buyer(session, signup)
    post = await add_post(session, shop.user_id)
    comment = await add_comment(session, post, author_id, "Appelez le 22 123 456")
    created = await send(
        api,
        headers,
        subject="post",
        reason="post_contact",
        target_type="comment",
        target_id=str(comment.id),
        body=BODY,
    )
    t = await staff_get(api, mod[0], created["id"])
    assert (t["target"]["type"], t["target"]["link"], t["target"]["label"]) == (
        "comment",
        f"/posts/{post.id}",
        "Appelez le 22 123 456",
    )
    report = t["content_report"]
    assert (report["status"], report["reason_code"], report["target_type"]) == (
        "open",
        "personal_info",
        "comment",
    )
    assert report["target_id"] == str(comment.id)
    # the community queue keeps working: a moderator removes the comment through it, the ticket's
    # author is told the report was decided and the comment's author never learns who reported
    r = await api.post(
        f"{API}/moderation/content/comment/{comment.id}/decision",
        json={"action": "remove", "reason": "Numéro de téléphone", "reason_code": "personal_info"},
        headers=mod[0],
    )
    assert r.status_code == 200, r.text
    assert [
        n.payload["outcome"] for n in await kinds_of(session, uid, "content.report_decided")
    ] == ["actioned"]
    removed = await kinds_of(session, author_id, "content.removed")
    assert len(removed) == 1 and str(uid) not in str(removed[0].payload)
    assert (await staff_get(api, mod[0], created["id"]))["content_report"]["status"] == "actioned"


async def test_a_ticket_about_a_product_comment_names_its_product(api, session, signup, shop, mod):
    headers, _ = await buyer(session, signup)
    _, author_id = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    pcomment = ProductComment(
        product_id=product.id, author_user_id=author_id, body="Allez ailleurs"
    )
    session.add(pcomment)
    await session.commit()
    created = await send(
        api,
        headers,
        subject="post",
        reason="post_spam",
        target_type="pcomment",
        target_id=str(pcomment.id),
        body=BODY,
    )
    t = await staff_get(api, mod[0], created["id"])
    assert t["target"]["link"] == f"/products/{product.id}" and t["content_report"] is not None


# ---------- the conversation of a message ticket ----------


async def test_a_message_ticket_shows_its_conversation_and_the_reading_is_audited(
    api, session, signup, shop, mod
):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id, name="Robe lin")
    order = await add_order(session, uid, shop, product)
    _, rows = await add_conversation(
        session,
        uid,
        shop,
        order,
        [
            ("buyer", "Bonjour, quand part le colis ?"),
            ("store", "Envoyez-moi un acompte avant l'envoi."),
            ("buyer", "Je préfère payer à la livraison."),
        ],
    )
    await session.execute(
        update(ConversationMessage)
        .where(ConversationMessage.id == rows[1].id)
        .values(pay_first=True)
    )
    await session.commit()
    created = await send(
        api,
        headers,
        subject="message",
        reason="message_pay_first",
        target_type="message",
        target_id=str(rows[1].id),
        body="La boutique demande un acompte avant l'envoi dans les messages.",
    )
    assert await audits(session, "ticket.conversation_read") == []  # nothing read yet
    t = await staff_get(api, mod[0], created["id"])
    conv = t["conversation"]
    assert (conv["kind"], conv["order_reference"], conv["store_name"]) == (
        "order",
        order.reference,
        "Mode Sfax",
    )
    assert conv["buyer"]["user_id"] == str(uid) and conv["flagged_message_id"] == str(rows[1].id)
    assert [(m["side"], m["flagged"], m["pay_first"], m["removed"]) for m in conv["messages"]] == [
        ("buyer", False, False, False),
        ("store", True, True, False),
        ("buyer", False, False, False),
    ]
    assert conv["messages"][1]["body"] == "Envoyez-moi un acompte avant l'envoi."
    assert t["target"]["label"] == order.reference
    [entry] = await audits(session, "ticket.conversation_read", created["id"])
    assert entry.actor_id == mod[1] and entry.detail["conversation_id"] == conv["id"]
    await staff_get(api, mod[0], created["id"])
    assert len(await audits(session, "ticket.conversation_read", created["id"])) == 2


async def test_the_conversation_cap_keeps_the_last_messages(api, session, signup, shop, mod):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    order = await add_order(session, uid, shop, product)
    _, rows = await add_conversation(
        session,
        uid,
        shop,
        order,
        [("store" if n % 2 else "buyer", f"Message {n}") for n in range(8)],
    )
    created = await send(
        api,
        headers,
        subject="message",
        reason="message_other",
        target_type="message",
        target_id=str(rows[7].id),
        body="Un message qui me pose problème dans cette commande.",
    )
    from tests.db.tickets_world import set_setting

    await set_setting(session, "ticket_conversation_messages_max", 3)
    conv = (await staff_get(api, mod[0], created["id"]))["conversation"]
    assert [m["body"] for m in conv["messages"]] == ["Message 5", "Message 6", "Message 7"]


async def test_a_party_cannot_handle_the_ticket_or_read_its_conversation(
    api, session, signup, shop, mod
):
    # a moderator who wrote a ticket does not handle it
    created = await send(api, mod[0])
    other, _ = await make_staff(signup, session)
    t = created["id"]
    for call in (
        api.get(f"{STAFF}/{t}", headers=mod[0]),
        api.post(f"{STAFF}/{t}/messages", json={"body": "Ok"}, headers=mod[0]),
        api.post(f"{STAFF}/{t}/status", json={"status": "handled"}, headers=mod[0]),
        api.post(f"{STAFF}/{t}/assign", headers=mod[0]),
    ):
        r = await call
        assert r.status_code == 403 and code(r) == "conflict_of_interest"
    assert (await api.get(f"{STAFF}/{t}", headers=other)).status_code == 200
    # a moderator who is a side of the conversation does not read it through a ticket either
    product = await make_product(session, shop.profile.id, shop.user_id)
    order = await add_order(session, mod[1], shop, product)  # the moderator bought at the shop
    _, rows = await add_conversation(
        session, mod[1], shop, order, [("buyer", "Bonjour"), ("store", "Payez avant")]
    )
    created = await send(
        api,
        shop.headers,
        subject="message",
        reason="message_insult",
        target_type="message",
        target_id=str(rows[0].id),
        body="Le message de cet acheteur est insultant, voyez vous-même.",
    )
    r = await api.get(f"{STAFF}/{created['id']}", headers=mod[0])
    assert r.status_code == 403 and code(r) == "conflict_of_interest"
    assert await audits(session, "ticket.conversation_read") == []
    assert (await api.get(f"{STAFF}/{created['id']}", headers=other)).status_code == 200


# ---------- answering ----------


async def test_an_answer_tells_the_author_and_a_first_answer_opens_the_ticket(
    api, session, signup, mod
):
    headers, uid = await buyer(session, signup)
    created = await send(api, headers)
    url = f"{STAFF}/{created['id']}/messages"
    r = await api.post(url, json={"body": "Nous regardons votre demande."}, headers=mod[0])
    assert r.status_code == 201, r.text
    out = r.json()
    assert (out["from_staff"], out["body"]) == (True, "Nous regardons votre demande.")
    notices = await kinds_of(session, uid)
    assert [(n.kind, n.payload) for n in notices] == [
        ("ticket.answered", {"ticket_id": created["id"]})
    ]
    t = await staff_get(api, mod[0], created["id"])
    assert t["status"] == "in_progress" and t["first_answer_at"] == out["at"]
    [change] = await audits(session, "ticket.status", created["id"])
    assert (change.detail["from"], change.detail["to"], change.actor_id) == (
        "received",
        "in_progress",
        mod[1],
    )
    assert len(await audits(session, "ticket.answered", created["id"])) == 1
    # a second answer: told again, no new status move
    await api.post(url, json={"body": "Voici la suite."}, headers=mod[0])
    assert len(await kinds_of(session, uid, "ticket.answered")) == 2
    assert len(await audits(session, "ticket.status", created["id"])) == 1
    assert [
        (m["from_staff"], m["body"])
        for m in (await staff_get(api, mod[0], created["id"]))["messages"]
    ] == [
        (True, "Nous regardons votre demande."),
        (True, "Voici la suite."),
    ]


async def test_an_answer_needs_words_and_may_follow_a_handled_ticket(api, session, signup, mod):
    headers, uid = await buyer(session, signup)
    created = await send(api, headers)
    url = f"{STAFF}/{created['id']}/messages"
    r = await api.post(url, json={"body": "   "}, headers=mod[0])
    assert r.status_code == 422 and code(r) == "body_invalid"
    assert code(await api.post(url, json={"body": "x" * 4001}, headers=mod[0])) == "body_invalid"
    assert (
        await api.post(f"{STAFF}/{uuid.uuid4()}/messages", json={"body": "Ok"}, headers=mod[0])
    ).status_code == 404
    await api.post(f"{STAFF}/{created['id']}/status", json={"status": "handled"}, headers=mod[0])
    r = await api.post(url, json={"body": "Précision après coup."}, headers=mod[0])
    assert r.status_code == 201, r.text
    assert (await staff_get(api, mod[0], created["id"]))["status"] == "handled"  # still handled
    assert await kinds_of(session, uid, "ticket.status") != []


# ---------- status ----------


async def test_a_status_change_tells_the_author_and_handled_sets_the_date(
    api, session, signup, mod
):
    headers, uid = await buyer(session, signup)
    created = await send(api, headers)
    url = f"{STAFF}/{created['id']}/status"
    r = await api.post(url, json={"status": "handled", "note": "Numéro changé"}, headers=mod[0])
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["status"], out["changed"], out["status_name"]["fr"]) == ("handled", True, "Traité")
    assert out["handled_at"]
    [notice] = await kinds_of(session, uid, "ticket.status")
    assert notice.payload == {"ticket_id": created["id"], "status": "handled"}
    t = await staff_get(api, mod[0], created["id"])
    assert t["handled_at"] == out["handled_at"]
    assert [(h["status"], h["note"], h["by"] and h["by"]["user_id"]) for h in t["history"]] == [
        ("received", None, None),
        ("handled", "Numéro changé", str(mod[1])),
    ]
    # the same status again changes nothing and tells nobody
    r = await api.post(url, json={"status": "handled"}, headers=mod[0])
    assert r.json()["changed"] is False and r.json()["handled_at"] == out["handled_at"]
    assert len(await kinds_of(session, uid, "ticket.status")) == 1
    assert len(await audits(session, "ticket.status", created["id"])) == 1
    # reopened: no longer handled
    r = await api.post(url, json={"status": "in_progress"}, headers=mod[0])
    assert (r.json()["status"], r.json()["handled_at"]) == ("in_progress", None)
    assert len(await kinds_of(session, uid, "ticket.status")) == 2
    row = await session.get(Ticket, uuid.UUID(created["id"]))
    await session.refresh(row)
    assert row.handled_at is None


async def test_an_unknown_or_switched_off_status_is_refused(api, session, signup, mod):
    headers, _ = await buyer(session, signup)
    created = await send(api, headers)
    url = f"{STAFF}/{created['id']}/status"
    r = await api.post(url, json={"status": "banned"}, headers=mod[0])
    assert r.status_code == 422 and code(r) == "invalid_status"
    await session.execute(
        update(TicketStatus).where(TicketStatus.code == "in_progress").values(active=False)
    )
    await session.commit()
    try:
        assert (
            code(await api.post(url, json={"status": "in_progress"}, headers=mod[0]))
            == "invalid_status"
        )
    finally:
        await session.execute(update(TicketStatus).values(active=True))
        await session.commit()
    assert (
        await api.post(f"{STAFF}/{uuid.uuid4()}/status", json={"status": "handled"}, headers=mod[0])
    ).status_code == 404


# ---------- assignment ----------


async def test_a_ticket_is_taken_handed_over_or_released(api, session, signup, mod):
    headers, uid = await buyer(session, signup)
    other, other_id = await make_staff(signup, session, "admin")
    created = await send(api, headers)
    url = f"{STAFF}/{created['id']}/assign"
    r = await api.post(url, headers=mod[0])  # no body: I take it
    assert r.status_code == 200, r.text
    assert r.json()["assigned_to"]["user_id"] == str(mod[1])
    row = (await api.get(STAFF, headers=other)).json()["items"][0]
    assert row["assigned_to"]["user_id"] == str(mod[1]) and row["assigned_to"]["nickname"]
    r = await api.post(url, json={"assignee_id": str(other_id)}, headers=mod[0])
    assert r.json()["assigned_to"]["user_id"] == str(other_id)
    for bad in (str(uid), str(uuid.uuid4())):  # a buyer, an unknown account
        r = await api.post(url, json={"assignee_id": bad}, headers=mod[0])
        assert r.status_code == 422 and code(r) == "invalid_assignee"
    r = await api.post(url, json={"release": True}, headers=other)
    assert r.json()["assigned_to"] is None
    assert [
        a.detail["assignee"] for a in await audits(session, "ticket.assigned", created["id"])
    ] == [
        str(mod[1]),
        str(other_id),
        None,
    ]
    # nobody is told: assigning is the platform's own business
    assert await kinds_of(session, uid) == []
    # a moderator who wrote the ticket is not given it
    own = await send(api, mod[0])
    r = await api.post(
        f"{STAFF}/{own['id']}/assign", json={"assignee_id": str(mod[1])}, headers=other
    )
    assert r.status_code == 422 and code(r) == "invalid_assignee"
    _, suspended_id = await make_staff(signup, session)
    await session.execute(update(User).where(User.id == suspended_id).values(status="suspended"))
    await session.commit()
    r = await api.post(url, json={"assignee_id": str(suspended_id)}, headers=mod[0])
    assert code(r) == "invalid_assignee"


# ---------- removing a message ----------


async def conversation_ticket(api, session, signup, shop, mod, *, message_index: int = 1):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    order = await add_order(session, uid, shop, product)
    conversation, rows = await add_conversation(
        session, uid, shop, order, [("buyer", "Bonjour"), ("store", "Payez avant la livraison")]
    )
    created = await send(
        api,
        headers,
        subject="message",
        reason="message_pay_first",
        target_type="message",
        target_id=str(rows[message_index].id),
        body="La boutique demande de payer avant la livraison dans les messages.",
    )
    return headers, uid, conversation, rows, created


async def test_a_message_is_removed_only_through_a_ticket_with_a_written_reason(
    api, session, signup, shop, mod
):
    _, uid, conversation, rows, created = await conversation_ticket(api, session, signup, shop, mod)
    url = f"{REMOVE}/{rows[1].id}/remove"
    r = await api.post(url, json={"reason": "  "}, headers=mod[0])
    assert r.status_code == 422 and code(r) == "reason_required"
    # a message nobody made a ticket about cannot be reached by staff
    r = await api.post(
        f"{REMOVE}/{rows[0].id}/remove", json={"reason": "Pas signalé"}, headers=mod[0]
    )
    assert r.status_code == 404 and code(r) == "not_found"
    assert (
        await api.post(
            f"{REMOVE}/{uuid.uuid4()}/remove", json={"reason": "Inconnu"}, headers=mod[0]
        )
    ).status_code == 404
    r = await api.post(url, json={"reason": "Demande de paiement avant livraison"}, headers=mod[0])
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["id"], out["conversation_id"]) == (str(rows[1].id), str(conversation.id))
    row = await session.get(ConversationMessage, rows[1].id)
    await session.refresh(row)
    assert row.removed_at is not None and row.removed_by == mod[1]
    assert row.body == "Payez avant la livraison"  # soft: the text stays for staff
    [entry] = await audits(session, "message.removed", rows[1].id)
    assert entry.actor_id == mod[1] and entry.target_type == "conversation_message"
    assert entry.detail == {
        "reason": "Demande de paiement avant livraison",
        "conversation_id": str(conversation.id),
        "ticket_id": created["id"],
    }
    r = await api.post(url, json={"reason": "Encore"}, headers=mod[0])
    assert r.status_code == 409 and code(r) == "already_removed"
    conv = (await staff_get(api, mod[0], created["id"]))["conversation"]
    assert [m["removed"] for m in conv["messages"]] == [False, True]
    # the removal is not a verdict: the ticket keeps its status, nobody is told here
    assert (await staff_get(api, mod[0], created["id"]))["status"] == "received"
    assert await kinds_of(session, uid) == [] and await kinds_of(session, shop.user_id) == []


async def test_a_side_of_the_conversation_cannot_remove_its_messages(
    api, session, signup, shop, mod
):
    _, _, conversation, rows, _ = await conversation_ticket(api, session, signup, shop, mod)
    # a moderator becomes the buyer of that conversation (a ticket exists about its message)
    other, other_id = await make_staff(signup, session)
    await session.execute(
        update(Conversation)
        .where(Conversation.id == conversation.id)
        .values(buyer_user_id=other_id)
    )
    await session.commit()
    r = await api.post(f"{REMOVE}/{rows[1].id}/remove", json={"reason": "Raison"}, headers=other)
    assert r.status_code == 403 and code(r) == "conflict_of_interest"
    r = await api.post(f"{REMOVE}/{rows[1].id}/remove", json={"reason": "Raison"}, headers=mod[0])
    assert r.status_code == 200, r.text


# ---------- privacy ----------


async def test_the_reported_side_never_learns_who_wrote_a_ticket(api, session, signup, shop, mod):
    headers, _ = await buyer(session, signup)
    proof = await upload_proof(api, headers)
    created = await send(
        api,
        headers,
        subject="store",
        reason="store_copies",
        target_type="store",
        target_id=str(shop.profile.id),
        body="La boutique copie les photos de mon catalogue, captures jointes.",
        evidence_ids=[proof],
    )
    await api.post(
        f"{STAFF}/{created['id']}/messages",
        json={"body": "Nous écrivons à la boutique."},
        headers=mod[0],
    )
    await api.post(f"{STAFF}/{created['id']}/status", json={"status": "handled"}, headers=mod[0])
    # the store reads nothing about it: no list about it, no way to open it, no notice
    assert (await api.get(TICKETS, headers=shop.headers)).json()["items"] == []
    assert (await api.get(f"{TICKETS}/{created['id']}", headers=shop.headers)).status_code == 404
    assert (await api.get(f"{STAFF}/{created['id']}", headers=shop.headers)).status_code == 403
    assert await kinds_of(session, shop.user_id) == []
    # and no route lists the tickets about someone: the only lists are mine and the staff's
    paths = {p for p in fastapi_app.openapi()["paths"] if "ticket" in p}
    assert not any("about" in p or "against" in p for p in paths)
    # the same ticket seen by its author is the author's alone
    other, _ = await buyer(session, signup)
    assert (await api.get(f"{TICKETS}/{created['id']}", headers=other)).status_code == 404
    thread = TicketMessage
    rows = list(await session.scalars(select(thread.author_user_id)))
    assert rows == [mod[1]]  # only the platform's own message exists in the thread


async def test_a_ticket_is_never_an_accusation_or_a_verdict(api, session, signup, shop, mod):
    headers, _ = await buyer(session, signup)
    proof = await upload_proof(api, headers)
    created = await send(
        api,
        headers,
        subject="store",
        reason="store_pay_first",
        target_type="store",
        target_id=str(shop.profile.id),
        body="Elle demande un acompte avant d'envoyer, voir les captures.",
        evidence_ids=[proof],
    )
    await api.post(f"{STAFF}/{created['id']}/status", json={"status": "handled"}, headers=mod[0])
    shown = (await api.get(f"{TICKETS}/{created['id']}", headers=headers)).text.lower()
    staff_view = (await api.get(f"{STAFF}/{created['id']}", headers=mod[0])).text.lower()
    for word in ("scammer", "fraud", "guilty", "arnaque", "coupable", "won", "lost"):
        assert word not in shown and word not in staff_view
    ticket = await session.get(Ticket, uuid.UUID(created["id"]))
    assert ticket.status_code == "handled"  # a status of the ticket, nothing about the store
