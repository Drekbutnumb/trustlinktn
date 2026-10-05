"""The ticket services called directly (the API tests go through them too): the text guard, the
lists, checking and naming the things a ticket can be about, filing, the author's reading and
writing, and every move of the staff side. Facts only: no label ever comes back."""

import uuid

import pytest
from sqlalchemy import select, update

from app.api.v1.ticket_schemas import TicketIn
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import ProductComment
from app.models.commerce import Carrier
from app.models.community import Post
from app.models.messaging import Conversation, ConversationMessage, Ticket
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.community.filters import ContentBlockedError
from app.services.tickets.common import clean, guard_text, proof_name
from app.services.tickets.filing import CONTENT_REPORT_REASONS, TicketFiling
from app.services.tickets.mine import MyTickets
from app.services.tickets.reference import ticket_reference
from app.services.tickets.staff import AlreadyRemovedError, TicketStaff
from app.services.tickets.targets import (
    accepted_types,
    carrier_of,
    carrier_ref_id,
    check_target,
    describe_many,
    suggest_targets,
)
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, open_store, relax_limits
from tests.db.tickets_world import (
    ACCOUNT_TICKET,
    BODY,
    add_comment,
    add_conversation,
    add_order,
    add_post,
    add_rating,
    make_staff,
    set_setting,
)

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Mode Sfax")


async def account(session, signup) -> User:
    _, uid = await buyer(session, signup)
    return await session.get(User, uid)


def account_ticket(**fields) -> TicketIn:
    return TicketIn(**{**ACCOUNT_TICKET, **fields})


# ---------- small pieces ----------


def test_the_accepted_kinds_follow_the_subject():
    assert accepted_types(None) == ()
    assert accepted_types("store") == ("store",)
    assert accepted_types("content") == ("post", "comment", "pcomment")
    assert accepted_types("user") == ("user",)


def test_a_delivery_company_id_is_stable_and_distinct():
    assert carrier_ref_id("aramex") == carrier_ref_id("aramex")
    assert carrier_ref_id("aramex") != carrier_ref_id("intigo")
    assert isinstance(carrier_ref_id("aramex"), uuid.UUID)


def test_proof_names_follow_the_kind_and_the_file_type():
    assert proof_name("chat_screenshot", "image/jpeg", 1) == "chat_screenshot-1.jpg"
    assert proof_name("item_photo", "image/png", 2) == "item_photo-2.png"
    assert proof_name("unboxing_video", "video/quicktime", 3) == "unboxing_video-3.mov"
    assert proof_name("other", "application/pdf", 1) == "other-1.pdf"
    assert proof_name("other", "text/plain", 1) == "other-1.bin"
    assert clean("  a\x00b \n") == "ab"


def test_every_ticket_reason_of_a_post_maps_to_a_community_report_reason():
    assert set(CONTENT_REPORT_REASONS) == {
        "post_insult",
        "post_contact",
        "post_accusation",
        "post_spam",
        "post_other",
    }


# ---------- the text guard ----------


async def test_the_text_guard_cleans_measures_and_refuses_labels(session):
    assert await guard_text(session, "  Un texte \x00 propre  ") == "Un texte  propre"
    with pytest.raises(ValidationFailedError) as short:
        await guard_text(session, "court", min_key="ticket_body_min_chars")
    assert short.value.code == "body_too_short" and short.value.extra == {
        "field": "body",
        "min": 20,
    }
    with pytest.raises(ValidationFailedError) as long:
        await guard_text(session, "x" * 4001, field="note")
    assert long.value.code == "body_too_long" and long.value.extra["field"] == "note"
    with pytest.raises(ContentBlockedError) as label:
        await guard_text(session, "Quel scammer, vraiment.")
    assert label.value.code == "accusation_not_allowed"
    assert label.value.extra["suggest"] == "file_claim" and label.value.extra["field"] == "body"
    # the words are the community's setting: an admin's list is the one in force
    await set_setting(session, "label_words", ["mot"])
    assert await guard_text(session, "Quel scammer, vraiment.") == "Quel scammer, vraiment."
    with pytest.raises(ContentBlockedError):
        await guard_text(session, "Ce mot est interdit ici.")
    assert await guard_text(session, "Mon numéro : 22 123 456.") == "Mon numéro : 22 123 456."


# ---------- the reference ----------


async def test_the_reference_service_orders_by_sort_and_keeps_the_reasons_with_their_subject(
    session,
):
    ref = await ticket_reference(session)
    assert [s.code for s in ref.subjects][:3] == ["product", "store", "buyer"]
    store = next(s for s in ref.subjects if s.code == "store")
    assert store.proof_required and store.target_type == "store"
    assert {r.code for r in store.reasons} >= {"store_pay_first", "store_copies"}
    assert all(r.code.startswith("store_") for r in store.reasons)
    assert [s.code for s in ref.statuses] == ["received", "in_progress", "handled"]


# ---------- checking and naming targets ----------


async def test_a_target_is_checked_by_kind(session, signup, shop):
    me = await account(session, signup)
    other = await account(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    post = await add_post(session, other.id)
    mine = await add_post(session, me.id)
    comment = await add_comment(session, post, other.id)
    pcomment = ProductComment(product_id=product.id, author_user_id=other.id, body="Allez ailleurs")
    session.add(pcomment)
    await session.commit()
    await check_target(session, me, "product", product.id)
    await check_target(session, me, "store", shop.profile.id)
    await check_target(session, me, "user", other.id)
    await check_target(session, me, "post", post.id)
    await check_target(session, me, "comment", comment.id)
    await check_target(session, me, "pcomment", pcomment.id)
    await check_target(session, me, "delivery_company", carrier_ref_id("aramex"))
    rating = await add_rating(session, shop, other.id)
    await check_target(session, me, "rating", rating.id)
    # unknown, mine, or not on offer
    unknown = uuid.uuid4()
    for kind in ("product", "store", "user", "post", "comment", "pcomment", "rating"):
        with pytest.raises(ValidationFailedError) as err:
            await check_target(session, me, kind, unknown)
        assert err.value.code == "invalid_target", kind
    with pytest.raises(ValidationFailedError):
        await check_target(session, me, "user", me.id)
    with pytest.raises(ValidationFailedError):
        await check_target(session, me, "nothing", unknown)
    with pytest.raises(ValidationFailedError):
        await check_target(session, me, "delivery_company", uuid.uuid4())
    with pytest.raises(ForbiddenError) as own:
        await check_target(session, me, "post", mine.id)
    assert own.value.code == "own_content"
    await session.execute(update(Post).where(Post.id == post.id).values(status="removed"))
    with pytest.raises(ValidationFailedError):  # a removed post is gone for tickets
        await check_target(session, me, "post", post.id)
    with pytest.raises(NotFoundError):
        await check_target(session, me, "message", unknown)


async def test_an_inactive_delivery_company_is_not_a_target(session, signup):
    me = await account(session, signup)
    await session.execute(update(Carrier).where(Carrier.code == "jax").values(active=False))
    await session.commit()
    try:
        assert (await carrier_of(session, carrier_ref_id("jax"))).code == "jax"
        with pytest.raises(ValidationFailedError):
            await check_target(session, me, "delivery_company", carrier_ref_id("jax"))
    finally:
        await session.execute(update(Carrier).values(active=True))
        await session.commit()
    assert await carrier_of(session, uuid.uuid4()) is None


async def test_targets_are_named_in_batch_with_a_link_for_staff(session, signup, shop):
    me = await account(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id, name="Robe lin")
    post = await add_post(session, me.id, "Titre du fil")
    comment = await add_comment(session, post, me.id, "Un commentaire " + "long " * 30)
    pcomment = ProductComment(product_id=product.id, author_user_id=me.id, body="Vraiment ?")
    session.add(pcomment)
    rating = await add_rating(session, shop, me.id)
    order = await add_order(session, me.id, shop, product)
    _, rows = await add_conversation(session, me.id, shop, order, [("store", "Bonjour")])
    question = Conversation(
        kind_code="question",
        buyer_user_id=me.id,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        product_id=product.id,
    )
    session.add(question)
    await session.flush()
    asked = ConversationMessage(
        conversation_id=question.id, author_user_id=me.id, side="buyer", body="Taille ?"
    )
    session.add(asked)
    await session.commit()
    named = await describe_many(
        session,
        [
            ("product", product.id),
            ("store", shop.profile.id),
            ("user", me.id),
            ("post", post.id),
            ("comment", comment.id),
            ("pcomment", pcomment.id),
            ("rating", rating.id),
            ("message", rows[0].id),
            ("message", asked.id),
            ("delivery_company", carrier_ref_id("aramex")),
            ("product", uuid.uuid4()),  # gone
            ("unknown_kind", uuid.uuid4()),
            (None, None),
        ],
    )
    assert {k: (v.label, v.link) for k, v in named.items() if k[0] != "comment"} == {
        ("product", product.id): ("Robe lin", f"/products/{product.id}"),
        ("store", shop.profile.id): ("Mode Sfax", "/stores/mode-sfax"),
        ("user", me.id): (me.nickname, f"/profile/{me.nickname}"),
        ("post", post.id): ("Titre du fil", f"/posts/{post.id}"),
        ("pcomment", pcomment.id): ("Vraiment ?", f"/products/{product.id}"),
        ("rating", rating.id): ("Mode Sfax", "/stores/mode-sfax"),
        ("message", rows[0].id): (order.reference, None),
        ("message", asked.id): ("Robe lin", None),  # a question: named by its product
        ("delivery_company", carrier_ref_id("aramex")): ("Aramex", "/delivery/aramex"),
    }
    label, link = named[("comment", comment.id)].label, named[("comment", comment.id)].link
    assert len(label) <= 60 and label.endswith("…") and link == f"/posts/{post.id}"
    assert await describe_many(session, []) == {}


async def test_nothing_is_suggested_for_an_unknown_or_pointless_subject(session, signup):
    me = await account(session, signup)
    for subject in ("account", "idea", "nothing"):
        assert await suggest_targets(session, me, subject) == []


# ---------- filing and the author's side, called directly ----------


async def test_filing_and_the_authors_reading_without_the_api(session, redis, signup):
    me = await account(session, signup)
    filing, mine = TicketFiling(session, redis), MyTickets(session, redis)
    created = await filing.create(me, account_ticket())
    assert created.number.startswith("T-") and created.status == "received"
    page = await mine.page(me, None, 10)
    assert [t.id for t in page.items] == [created.id] and page.next_cursor is None
    detail = await mine.get(me, created.id)
    assert (detail.body, detail.can_write, detail.proofs, detail.messages) == (
        ACCOUNT_TICKET["body"],
        True,
        [],
        [],
    )
    reply = await mine.reply(me, created.id, "  Un ajout.  ")
    assert (reply.body, reply.from_staff) == ("Un ajout.", False)
    other = await account(session, signup)
    with pytest.raises(NotFoundError):
        await mine.get(other, created.id)
    with pytest.raises(NotFoundError):
        await mine.mark_read(other, created.id)
    await mine.mark_read(me, created.id)  # nothing unread: fine
    assert (await mine.page(other, None, 10)).items == []


# ---------- every move of the staff side, called directly ----------


async def test_the_staff_service_moves_a_ticket_through_its_life(session, redis, signup):
    me = await account(session, signup)
    _, staff_id = await make_staff(signup, session)
    staff_user = await session.get(User, staff_id)
    filing, mine, desk = (
        TicketFiling(session, redis),
        MyTickets(session, redis),
        TicketStaff(session),
    )
    created = await filing.create(me, account_ticket(reason="account_data", body=BODY))
    queue = await desk.queue(
        staff_user, status="open", subject=None, assigned=None, cursor=None, limit=10
    )
    assert [t.id for t in queue.items] == [created.id] and queue.counts.open == 1
    row = queue.items[0]
    assert (row.author.nickname, row.assigned_to, row.overdue, row.proofs_count) == (
        me.nickname,
        None,
        False,
        0,
    )
    answer = await desk.answer(staff_user, created.id, "  Nous regardons.  ")
    assert answer.body == "Nous regardons." and answer.from_staff
    assigned = await desk.assign(staff_user, created.id, None, False)
    assert assigned.assigned_to.user_id == staff_id
    assert (await desk.assign(staff_user, created.id, None, True)).assigned_to is None
    changed = await desk.set_status(staff_user, created.id, "handled", "  fait  ")
    assert changed.changed and changed.handled_at is not None
    again = await desk.set_status(staff_user, created.id, "handled", None)
    assert again.changed is False
    full = await desk.detail(staff_user, created.id)
    assert full.target is None and full.conversation is None and full.proofs == []
    assert [(h.status, h.note) for h in full.history] == [
        ("received", None),
        ("in_progress", "first answer"),
        ("handled", "fait"),
    ]
    assert [m.body for m in full.messages] == ["Nous regardons."]
    assert (await mine.get(me, created.id)).unread_answer is True
    with pytest.raises(ValidationFailedError):
        await desk.set_status(staff_user, created.id, "no_such_status", None)
    with pytest.raises(ValidationFailedError):
        await desk.answer(staff_user, created.id, "  ")
    with pytest.raises(ValidationFailedError):
        await desk.queue(
            staff_user, status="bogus", subject=None, assigned=None, cursor=None, limit=5
        )
    row = await session.get(Ticket, created.id)
    assert row.status_code == "handled"


async def test_removing_a_message_without_a_ticket_or_a_reason_is_refused(
    session, redis, signup, shop
):
    me = await account(session, signup)
    _, staff_id = await make_staff(signup, session)
    staff_user = await session.get(User, staff_id)
    product = await make_product(session, shop.profile.id, shop.user_id)
    order = await add_order(session, me.id, shop, product)
    _, rows = await add_conversation(
        session, me.id, shop, order, [("buyer", "Bonjour"), ("store", "Payez avant")]
    )
    desk = TicketStaff(session)
    with pytest.raises(NotFoundError):
        await desk.remove_message(staff_user, rows[1].id, "Sans signalement")
    await TicketFiling(session, redis).create(
        me,
        TicketIn(
            subject="message",
            reason="message_pay_first",
            target_type="message",
            target_id=rows[1].id,
            body=BODY,
        ),
    )
    with pytest.raises(ValidationFailedError) as short:
        await desk.remove_message(staff_user, rows[1].id, "ok")
    assert short.value.code == "reason_required"
    out = await desk.remove_message(staff_user, rows[1].id, "Demande de paiement avant livraison")
    assert out.conversation_id == rows[1].conversation_id
    with pytest.raises(AlreadyRemovedError):
        await desk.remove_message(staff_user, rows[1].id, "Une seconde fois")
    stored = await session.scalar(
        select(ConversationMessage.removed_by).where(ConversationMessage.id == rows[1].id)
    )
    assert stored == staff_id
