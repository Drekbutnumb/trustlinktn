"""Conversations, opening and writing (MSG-1, MSG-3): a question about a product, one conversation
per buyer and product, who may open what, and what a message may carry: label words refused,
phone numbers masked, a store's "pay first" flagged (never blocked), one private photo, a rate
limit, and the notification that does not flood. Nobody but the two sides reads a conversation."""

import uuid

import pytest
from sqlalchemy import func, select, update

from app.models.catalogue import Product
from app.models.images import Notification
from app.models.messaging import Conversation, ConversationMessage
from app.models.ownership import OwnershipPeriod
from app.services.community.media import MediaService
from tests.db.conversations_world import (
    API,
    code,
    make_talk,
    message_photo,
    open_conversation,
    read_conversation,
    say,
    set_settings,
)
from tests.db.market_world import buyer

pytestmark = pytest.mark.integration


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


QUESTION = "Bonjour, la robe existe en XL ?"


async def ask(api, talk, body=QUESTION, **kw):
    return await open_conversation(
        api, talk.headers, product_id=str(talk.product.id), body=body, **kw
    )


async def conversations(session) -> int:
    return await session.scalar(select(func.count()).select_from(Conversation))


async def told(session, user_id, kind="message.new") -> list[dict]:
    rows = await session.scalars(
        select(Notification).where(Notification.user_id == user_id, Notification.kind == kind)
    )
    return [n.payload for n in rows]


# ---------- opening a question ----------


async def test_a_buyer_asks_a_question_and_the_store_answers(api, session, talk):
    c = await ask(api, talk)
    assert c["kind"] == "question" and c["side"] == "buyer"
    assert c["other"] == {
        "kind": "store",
        "name": "Chic Store",
        "profile_id": str(talk.shop.profile.id),
        "slug": "chic-store",
        "verification_kind": "social",
    }
    assert c["about"]["order"] is None and c["order"] is None
    assert c["about"]["product"]["name"] == "Robe lin beige"
    assert c["about"]["product"]["price"] == "89.000" and c["about"]["product"]["photo"] is None
    assert c["product"]["in_stock"] is True and c["product"]["published"] is True
    assert c["can_write"] is True and c["closed"] is False and c["closes_at"] is None
    assert c["store_facts"] == {
        "verification_kind": "social",
        "reply_hours": None,
        "orders_finished": 0,
    }
    assert c["buyer_record"] is None and c["ready_replies"] is None

    stream = await read_conversation(api, talk.headers, c["id"])
    [item] = stream["items"]
    assert item["type"] == "message" and item["mine"] is True and item["body"] == QUESTION
    assert item["side"] == "buyer" and item["masked"] is False and item["pay_first"] is False
    assert item["seen"] is False and item["removed"] is False and item["photo"] is None

    # the store reads it, and answers
    mine = await read_conversation(api, talk.shop.headers, c["id"])
    assert mine["conversation"]["side"] == "store"
    assert mine["conversation"]["can_write"] is True
    assert mine["conversation"]["store_facts"] is None
    assert [i["mine"] for i in mine["items"]] == [False]
    answer = await say(api, talk.shop.headers, c["id"], "Oui, la taille XL est disponible.")
    body = answer.json()
    assert body["side"] == "store" and body["mine"] is True and body["type"] == "message"
    after = await read_conversation(api, talk.headers, c["id"])
    assert [i["body"] for i in after["items"]] == [QUESTION, "Oui, la taille XL est disponible."]
    assert [i["mine"] for i in after["items"]] == [True, False]


async def test_a_question_is_one_conversation_per_buyer_and_product(api, session, signup, talk):
    first = await ask(api, talk)
    again = await open_conversation(
        api, talk.headers, expect=200, product_id=str(talk.product.id), body="Et en noir ?"
    )
    assert again["id"] == first["id"] and await conversations(session) == 1
    stream = await read_conversation(api, talk.headers, first["id"])
    assert [i["body"] for i in stream["items"]] == [QUESTION, "Et en noir ?"]
    # another buyer has her own conversation about the same product
    other, _ = await buyer(session, signup)
    second = await open_conversation(api, other, product_id=str(talk.product.id))
    assert second["id"] != first["id"] and await conversations(session) == 2
    # a conversation opened without a message is empty, and can still be written in
    stream = await read_conversation(api, other, second["id"])
    assert stream["items"] == []
    await say(api, other, second["id"], "Bonjour")


async def test_a_question_stays_anonymous_for_the_store(api, session, talk):
    c = await ask(api, talk)
    page = (await api.get(f"{API}/me/conversations", headers=talk.shop.headers)).json()
    [row] = page["items"]
    assert row["id"] == c["id"] and row["kind"] == "question" and row["side"] == "store"
    assert row["other"] == {
        "kind": "buyer",
        "name": None,
        "profile_id": None,
        "slug": None,
        "verification_kind": None,
    }
    text = (await read_conversation(api, talk.shop.headers, c["id"]))["conversation"]
    assert text["other"]["name"] is None and text["buyer_record"] is None


async def test_a_store_cannot_ask_about_its_own_product(api, talk):
    r = await api.post(
        f"{API}/me/conversations",
        json={"product_id": str(talk.product.id), "body": "Bonjour"},
        headers=talk.shop.headers,
    )
    assert r.status_code == 403 and code(r) == "own_product"


async def test_a_product_the_marche_does_not_show_cannot_be_asked_about(
    api, session, signup, talk, verified_stores
):
    await session.execute(
        update(Product).where(Product.id == talk.product.id).values(status="paused")
    )
    await session.commit()
    r = await api.post(
        f"{API}/me/conversations", json={"product_id": str(talk.product.id)}, headers=talk.headers
    )
    assert r.status_code == 404 and code(r) == "product_not_found"
    await session.execute(
        update(Product).where(Product.id == talk.product.id).values(status="published")
    )
    # a store whose verification ended shows no product either
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == talk.shop.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    r = await api.post(
        f"{API}/me/conversations", json={"product_id": str(talk.product.id)}, headers=talk.headers
    )
    assert r.status_code == 404 and code(r) == "product_not_found"
    r = await api.post(
        f"{API}/me/conversations", json={"product_id": str(uuid.uuid4())}, headers=talk.headers
    )
    assert r.status_code == 404 and await conversations(session) == 0


async def test_a_conversation_is_about_a_product_or_an_order_never_nothing(api, talk):
    for body in (
        {},
        {"body": "Bonjour"},
        {"product_id": str(talk.product.id), "order_id": str(uuid.uuid4())},
    ):
        r = await api.post(f"{API}/me/conversations", json=body, headers=talk.headers)
        assert r.status_code == 422 and code(r) == "target_required", body
    # no account, no conversation
    r = await api.post(f"{API}/me/conversations", json={"product_id": str(talk.product.id)})
    assert r.status_code == 401


# ---------- nobody else reads it ----------


async def test_a_stranger_cannot_read_write_or_mark_a_conversation(
    api, session, signup, talk, verified_stores
):
    from tests.db.market_world import open_store

    c = await ask(api, talk)
    cid = c["id"]
    stranger, _ = await buyer(session, signup)
    other_store = await open_store(session, signup, verified_stores, name="Mode Sfax")
    for headers in (stranger, other_store.headers):
        r = await api.get(f"{API}/me/conversations/{cid}", headers=headers)
        assert r.status_code == 404 and code(r) == "not_found"
        r = await api.post(
            f"{API}/me/conversations/{cid}/messages", json={"body": "Salut"}, headers=headers
        )
        assert r.status_code == 404
        r = await api.post(f"{API}/me/conversations/{cid}/read", headers=headers)
        assert r.status_code == 404
        page = (await api.get(f"{API}/me/conversations", headers=headers)).json()
        assert page["items"] == [] and page["counts"]["all"] == 0
    assert await session.scalar(select(func.count()).select_from(ConversationMessage)) == 1


# ---------- the guards ----------


async def test_a_label_word_is_refused_with_the_community_envelope(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    r = await say(api, talk.headers, c["id"], "Vous êtes un escroc, un vrai scammer", expect=422)
    error = r.json()["error"]
    assert error["code"] == "accusation_not_allowed"
    assert error["field"] == "body" and error["suggest"] == "file_claim"
    assert error["spans"] and "scammer" in error["label_words"]
    assert await session.scalar(select(func.count()).select_from(ConversationMessage)) == 0
    # the store may not use one either
    r = await say(api, talk.shop.headers, c["id"], "Cet acheteur est un nassab", expect=422)
    assert r.json()["error"]["code"] == "accusation_not_allowed"
    # facts are fine
    await say(api, talk.headers, c["id"], "Je n'ai pas reçu le colis annoncé pour mardi.")


async def test_a_refused_first_message_leaves_no_conversation_behind(api, session, talk):
    r = await api.post(
        f"{API}/me/conversations",
        json={"product_id": str(talk.product.id), "body": "Vous êtes des voleurs scammers"},
        headers=talk.headers,
    )
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert await conversations(session) == 0
    r = await api.post(
        f"{API}/me/conversations",
        json={"product_id": str(talk.product.id), "body": "Bonjour", "media_id": str(uuid.uuid4())},
        headers=talk.headers,
    )
    assert r.status_code == 422 and code(r) == "media_invalid"
    assert await conversations(session) == 0


async def test_a_phone_number_is_masked_before_it_is_saved(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    r = await say(api, talk.headers, c["id"], "Appelez-moi au 22 123 456 ou au +216 98 765 432 svp")
    item = r.json()
    assert item["masked"] is True
    assert "22 123 456" not in item["body"] and "98 765 432" not in item["body"]
    assert item["body"].count("•• ••• •••") == 2 and item["body"].startswith("Appelez-moi au ")
    saved = await session.scalar(select(ConversationMessage.body))
    assert "123 456" not in saved and "765" not in saved
    # a message without a number is not marked
    plain = (await say(api, talk.headers, c["id"], "Merci, à bientôt")).json()
    assert plain["masked"] is False
    # the store's own number is masked as well
    mine = (await say(api, talk.shop.headers, c["id"], "Mon numéro : 55 111 222")).json()
    assert mine["masked"] is True and "55 111 222" not in mine["body"]


async def test_a_store_asking_to_be_paid_first_is_flagged_never_blocked(api, session, talk):
    c = await ask(api, talk)
    cid = c["id"]
    text = "Pour la réserver, payez d'avance 30 DT par D17, on envoie ensuite."
    flagged = (await say(api, talk.shop.headers, cid, text)).json()
    assert flagged["pay_first"] is True and flagged["body"] == text  # sent as written
    # the same words from the buyer are not a flag: only a store's message can ask to be paid
    same = (await say(api, talk.headers, cid, text)).json()
    assert same["pay_first"] is False
    # an ordinary answer is not flagged
    fine = (await say(api, talk.shop.headers, cid, "Le paiement se fait à la livraison.")).json()
    assert fine["pay_first"] is False
    # the buyer reads the flag in the stream
    stream = await read_conversation(api, talk.headers, cid)
    assert [i["pay_first"] for i in stream["items"]] == [False, True, False, False]
    # the flag is kept on the row (staff and the order record read it)
    assert (
        await session.scalar(
            select(func.count())
            .select_from(ConversationMessage)
            .where(ConversationMessage.pay_first)
        )
        == 1
    )


async def test_a_message_has_text_or_a_photo_and_a_limit(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    for body in ({}, {"body": "   "}):
        r = await api.post(
            f"{API}/me/conversations/{c['id']}/messages", json=body, headers=talk.headers
        )
        assert r.status_code == 422 and code(r) == "empty_message", body
    await set_settings(session, message_max_chars=50)
    await say(api, talk.headers, c["id"], "x" * 50)
    r = await say(api, talk.headers, c["id"], "x" * 51, expect=422)
    assert r.json()["error"]["code"] == "invalid_body"


async def test_messages_are_rate_limited(api, session, talk):
    await set_settings(session, messages_per_minute=2)
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    await say(api, talk.headers, c["id"], "Un")
    await say(api, talk.headers, c["id"], "Deux")
    r = await say(api, talk.headers, c["id"], "Trois", expect=429)
    assert r.json()["error"]["code"] == "rate_limited" and "Retry-After" in r.headers
    # the store has its own count
    await say(api, talk.shop.headers, c["id"], "Bonjour")


# ---------- the photo ----------


async def test_a_message_carries_one_photo_private_to_its_two_sides(api, session, signup, talk):
    media = await message_photo(session, talk.user_id)
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    sent = (await say(api, talk.headers, c["id"], "Voici la photo du défaut", media.id)).json()
    assert sent["photo"]["url"].startswith("http") and sent["photo"]["thumb_url"].startswith("http")
    for headers in (talk.headers, talk.shop.headers):
        shown = (await read_conversation(api, headers, c["id"]))["items"][0]["photo"]
        assert shown["url"].startswith("http") and shown["thumb_url"].startswith("http")
    # the row on the list says there is a photo, without the link
    page = (await api.get(f"{API}/me/conversations", headers=talk.shop.headers)).json()
    assert page["items"][0]["last"]["photo"] is True
    # a photo alone is a message
    other = await message_photo(session, talk.user_id)
    alone = (await say(api, talk.headers, c["id"], None, other.id)).json()
    assert alone["body"] is None and alone["photo"] is not None
    # a stranger never gets a link
    stranger, _ = await buyer(session, signup)
    assert (await api.get(f"{API}/me/conversations/{c['id']}", headers=stranger)).status_code == 404


async def test_a_photo_is_the_authors_own_ready_image_used_nowhere_else(api, session, signup, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    cid = c["id"]
    mine = await message_photo(session, talk.user_id)
    await say(api, talk.headers, cid, "Une photo", mine.id)
    # once: the same photo cannot go in a second message
    r = await say(api, talk.headers, cid, "Encore", mine.id, expect=422)
    assert code(r) == "media_invalid"
    # not another account's photo, not a pending upload, not a file, not a published picture
    theirs = await message_photo(session, talk.shop.user_id)
    pending = await message_photo(
        session,
        talk.user_id,
    )
    pending.status = "pending_upload"
    pdf = await message_photo(session, talk.user_id)
    pdf.mime = "application/pdf"
    posted = await message_photo(session, talk.user_id, product_id=talk.product.id)
    await session.commit()
    for media in (theirs, pending, pdf, posted):
        r = await say(api, talk.headers, cid, "Essai", media.id, expect=422)
        assert code(r) == "media_invalid", media.id
    r = await say(api, talk.headers, cid, "Inconnue", uuid.uuid4(), expect=422)
    assert code(r) == "media_invalid"


async def test_a_photo_with_a_visible_number_waits_for_its_mask(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    flagged = await message_photo(
        session,
        talk.user_id,
        facts={
            "check": {"checked": True, "phones": [[0.1, 0.1, 0.3, 0.05]], "faces": [], "masked": []}
        },
    )
    r = await say(api, talk.headers, c["id"], "Voici", flagged.id, expect=422)
    assert code(r) == "media_flagged" and r.json()["error"]["media_ids"] == [str(flagged.id)]
    clean = await message_photo(
        session,
        talk.user_id,
        facts={"check": {"checked": True, "phones": [], "faces": [], "masked": []}},
    )
    await say(api, talk.headers, c["id"], "Voici", clean.id)


async def test_a_photo_sent_in_a_conversation_cannot_be_published_elsewhere(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    media = await message_photo(session, talk.user_id)
    await say(api, talk.headers, c["id"], "Voici", media.id)
    from app.models.users import User

    user = await session.get(User, talk.user_id)
    service = MediaService(session, None, None, None, "bucket")
    from app.core.errors import ValidationFailedError

    with pytest.raises(ValidationFailedError) as caught:
        await service.attachable(user, [media.id], 4)
    assert caught.value.code == "media_invalid"


# ---------- reading, notifications ----------


async def test_the_other_side_is_told_once_until_it_reads(api, session, talk):
    c = await ask(api, talk)
    cid = c["id"]
    assert await told(session, talk.shop.user_id) == [{"conversation_id": cid}]
    # more messages before the store reads: no flood
    await say(api, talk.headers, cid, "Vous êtes là ?")
    await say(api, talk.headers, cid, "Merci de répondre")
    assert len(await told(session, talk.shop.user_id)) == 1
    # opening does not mark it read: still one, still unread
    await read_conversation(api, talk.shop.headers, cid)
    await say(api, talk.headers, cid, "Toujours là")
    assert len(await told(session, talk.shop.user_id)) == 1
    # the store reads it (the bell's line is read too), writes: the buyer is told
    r = await api.post(f"{API}/me/conversations/{cid}/read", headers=talk.shop.headers)
    assert r.status_code == 204
    assert all(
        n.read_at is not None
        for n in await session.scalars(
            select(Notification).where(
                Notification.user_id == talk.shop.user_id, Notification.kind == "message.new"
            )
        )
    )
    await say(api, talk.shop.headers, cid, "Oui, je suis là")
    assert await told(session, talk.user_id) == [{"conversation_id": cid}]
    # the buyer writes again after the store read: the store is told again (it had nothing unread)
    await say(api, talk.headers, cid, "Parfait")
    assert len(await told(session, talk.shop.user_id)) == 2
    # nobody is told about their own message
    assert len(await told(session, talk.user_id)) == 1


async def test_a_store_without_its_verified_store_cannot_write(api, session, talk):
    c = await ask(api, talk)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == talk.shop.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    r = await say(api, talk.shop.headers, c["id"], "Bonjour", expect=403)
    assert code(r) == "store_not_verified"
    stream = await read_conversation(api, talk.shop.headers, c["id"])  # still readable
    assert stream["conversation"]["can_write"] is False and len(stream["items"]) == 1
    # the buyer still can
    await say(api, talk.headers, c["id"], "Bonjour ?")


async def test_the_orphan_cleanup_never_deletes_a_photo_a_message_uses(
    api, session, talk, test_bucket
):
    from datetime import UTC, datetime, timedelta

    from app.main import app
    from app.models.community import Media
    from app.services.community.media import cleanup_orphans

    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    used = await message_photo(session, talk.user_id)
    stray = await message_photo(session, talk.user_id)
    await say(api, talk.headers, c["id"], "Voici", used.id)
    old = datetime.now(UTC) - timedelta(days=400)
    await session.execute(update(Media).values(created_at=old))
    await session.commit()
    assert await cleanup_orphans(session, app.state.s3, test_bucket) == 1  # the one nobody used
    await session.commit()
    assert await session.get(Media, used.id) is not None
    assert await session.get(Media, stray.id) is None
