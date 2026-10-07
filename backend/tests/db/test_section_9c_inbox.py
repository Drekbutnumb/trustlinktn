"""A store's one inbox (section 9c, part J1 to J3): order conversations and private questions,
public questions and comments, and reviews in one list, one thread at a time, answered where each
lives.

Hard rules under test: a buyer's phone and address never show; a private conversation stays between
the store and the buyer; a question stays anonymous for the store until an order exists; another
store's threads are `404 thread_not_found`; each answer follows the rules of its own place. Invented
people and stores only.
"""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models.catalogue import Product, ProductComment
from app.models.commerce import StoreRating
from app.models.messaging import Conversation, ConversationMessage
from app.models.system import Setting
from app.models.users import UserHide
from tests.db.conversations_world import code, say
from tests.db.inbox_world import (
    API,
    Person,
    World,
    make_other_store,
    make_world,
    nick,
    post_comment,
)
from tests.db.market_world import relax_limits
from tests.db.store_order_factory import BUYER_ADDRESS, BUYER_PHONE2
from tests.db.store_page_world import rate

pytestmark = pytest.mark.integration

INBOX = f"{API}/me/store/inbox"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores, api) -> World:
    return await make_world(session, signup, verified_stores, api)


async def inbox(api, w: World, expect: int = 200, **params):
    r = await api.get(INBOX, params=params, headers=w.shop.headers)
    assert r.status_code == expect, r.text
    return r.json()


async def thread(api, w: World, key: str, expect: int = 200, headers=None):
    r = await api.get(f"{INBOX}/{key}", headers=headers or w.shop.headers)
    assert r.status_code == expect, r.text
    return r.json()


async def answer(api, w: World, key: str, text: str, expect: int = 201):
    r = await api.post(f"{INBOX}/{key}/answer", json={"text": text}, headers=w.shop.headers)
    assert r.status_code == expect, r.text
    return r


def by_key(page: dict) -> dict:
    return {i["key"]: i for i in page["items"]}


# ---------- J1: the list ----------


async def test_the_inbox_gathers_the_five_kinds_newest_first(api, session, w):
    page = await inbox(api, w)
    assert page["counts"] == {"all": 5, "todo": 5, "order": 1, "question": 3, "review": 1}
    k = w.keys
    assert [i["key"] for i in page["items"]] == [
        k["order"],
        k["private"],
        k["question"],
        k["comment"],
        k["review"],
    ]
    assert page["next_cursor"] is None
    items = by_key(page)
    assert [items[k[x]]["kind"] for x in ("order", "private", "question", "comment", "review")] == [
        "order",
        "question",
        "question",
        "comment",
        "review",
    ]
    assert all(i["waiting"] and i["last_side"] == "buyer" for i in page["items"])
    assert [
        items[k[x]]["public"] for x in ("order", "private", "question", "comment", "review")
    ] == [
        False,
        False,
        True,
        True,
        True,
    ]

    order = items[k["order"]]
    assert order["who"] == await nick(session, w.amira.user_id)
    assert order["excerpt"] == "Le livreur peut passer après 17 h ?"
    assert order["title"] == order["refs"]["order_reference"]
    assert order["refs"]["conversation_id"] == k["order"].split(":")[1]
    assert order["refs"]["product_name"] == "Robe lin beige"
    assert order["refs"]["product_id"] == str(w.dress.id)

    private = items[k["private"]]  # a question stays anonymous for the store
    assert private["who"] is None and private["title"] == "Robe lin beige"
    assert private["refs"]["order_id"] is None and private["photo"] is False

    question = items[k["question"]]
    assert question["who"] == await nick(session, w.rim.user_id)
    assert question["refs"]["comment_id"] == k["question"].split(":")[1]
    comment = items[k["comment"]]
    assert comment["title"] == "Jupe plissée kaki" and comment["refs"]["product_id"] == str(
        w.skirt.id
    )

    review = items[k["review"]]
    assert review["who"] == await nick(session, w.nour.user_id)
    assert review["stars"] == 4 and review["title"] == "Robe lin beige"
    assert review["excerpt"] == "Belle robe, un peu plus claire que sur la photo."
    assert review["refs"]["rating_id"] == k["review"].split(":")[1]
    assert review["refs"]["order_reference"]


async def test_filters_and_counts(api, w):
    k = w.keys
    for name, keys in {
        "order": [k["order"]],
        "question": [k["private"], k["question"], k["comment"]],
        "review": [k["review"]],
        "todo": [k["order"], k["private"], k["question"], k["comment"], k["review"]],
    }.items():
        page = await inbox(api, w, filter=name)
        assert [i["key"] for i in page["items"]] == keys, name
        assert page["counts"]["all"] == 5  # the counts ignore the filter that is on
    await inbox(api, w, expect=422, filter="everything")


async def test_paging_never_repeats_or_skips(api, w):
    seen, cursor = [], None
    for _ in range(5):
        page = await inbox(api, w, limit=2, **({"cursor": cursor} if cursor else {}))
        seen += [i["key"] for i in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    k = w.keys
    assert seen == [k["order"], k["private"], k["question"], k["comment"], k["review"]]
    r = await api.get(INBOX, params={"cursor": "not-a-cursor"}, headers=w.shop.headers)
    assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_waiting_threads_come_first_and_answers_clear_them(api, session, w):
    k = w.keys
    await answer(api, w, k["order"], "Oui, il passera après 17 h.")
    page = await inbox(api, w)
    assert page["counts"]["todo"] == 4
    assert page["items"][-1]["key"] == k["order"]  # answered: after every waiting one
    item = by_key(page)[k["order"]]
    assert item["waiting"] is False and item["last_side"] == "store"
    assert item["excerpt"] == "Oui, il passera après 17 h."
    todo = await inbox(api, w, filter="todo")
    assert todo["items"][0]["key"] == k["private"]

    # the buyer writes again: waiting again, and first (the newest of the waiting ones)
    conv_id = k["order"].split(":")[1]
    await say(api, w.amira.headers, conv_id, "Merci, et avant midi ?")
    page = await inbox(api, w)
    assert page["items"][0]["key"] == k["order"] and page["items"][0]["waiting"] is True


async def test_a_comment_is_waiting_until_the_store_replies_and_reopens_for_the_asker_only(
    api, session, w
):
    k = w.keys
    comment_id = k["comment"].split(":")[1]
    await answer(api, w, k["comment"], "Oui, la taille S correspond à un 36.")
    assert by_key(await inbox(api, w))[k["comment"]]["waiting"] is False
    # another reader answering under it does not reopen it
    await post_comment(api, w.rim, w.skirt, "Pareil pour moi, merci.", parent_id=comment_id)
    item = by_key(await inbox(api, w))[k["comment"]]
    assert item["waiting"] is False and item["excerpt"] == "Pareil pour moi, merci."
    assert item["last_side"] == "buyer"
    # the person who asked writes again: it waits again
    await post_comment(api, w.hedi, w.skirt, "Et la taille M ?", parent_id=comment_id)
    item = by_key(await inbox(api, w))[k["comment"]]
    assert item["waiting"] is True and item["excerpt"] == "Et la taille M ?"


async def test_a_review_is_answered_once(api, session, w):
    k = w.keys
    r = await answer(api, w, k["review"], "Merci, nous ajoutons une photo en intérieur.")
    body = r.json()
    assert body["can_answer"] is False and body["blocked_code"] == "already_replied"
    assert [m["side"] for m in body["messages"]] == ["buyer", "store"]
    assert body["messages"][1]["mine"] is True
    item = by_key(await inbox(api, w))[k["review"]]
    assert item["waiting"] is False and item["last_side"] == "store"
    again = await answer(api, w, k["review"], "Un autre mot.", expect=409)
    assert code(again) == "already_replied"


async def test_a_closed_conversation_waits_for_nothing_and_takes_no_answer(api, session, w):
    k = w.keys
    conv_id = k["order"].split(":")[1]
    await session.execute(
        update(Conversation)
        .where(Conversation.id == conv_id)
        .values(closed_at=datetime.now(UTC) - timedelta(days=1))
    )
    await session.commit()
    assert by_key(await inbox(api, w))[k["order"]]["waiting"] is False
    t = await thread(api, w, k["order"])
    assert t["can_answer"] is False and t["blocked_code"] == "conversation_closed"
    r = await answer(api, w, k["order"], "Trop tard ?", expect=409)
    assert code(r) == "conversation_closed"


async def test_a_product_the_marche_no_longer_shows_cannot_be_answered(api, session, w):
    k = w.keys
    await session.execute(update(Product).where(Product.id == w.skirt.id).values(status="draft"))
    await session.commit()
    assert by_key(await inbox(api, w))[k["comment"]]["waiting"] is False
    t = await thread(api, w, k["comment"])
    assert t["can_answer"] is False and t["blocked_code"] == "product_not_found"
    r = await answer(api, w, k["comment"], "Oui, la taille S est un 36.", expect=404)
    assert code(r) == "product_not_found"


async def test_what_the_store_hides_or_wrote_itself_is_not_in_the_inbox(api, session, w):
    k = w.keys
    session.add(UserHide(user_id=w.shop.user_id, hidden_user_id=w.rim.user_id))
    await session.commit()
    page = await inbox(api, w)
    assert k["question"] not in by_key(page) and page["counts"]["all"] == 4
    # the store's own comment under its product is not a thread
    await post_comment(api, Person(w.shop.headers, w.shop.user_id), w.skirt, "Nouveau lot.")
    assert (await inbox(api, w))["counts"]["all"] == 4
    # a comment a moderator hid is gone
    await session.execute(
        update(ProductComment)
        .where(ProductComment.id == k["comment"].split(":")[1])
        .values(status="hidden")
    )
    await session.commit()
    assert k["comment"] not in by_key(await inbox(api, w))


async def test_another_store_and_a_non_store_account_see_nothing_of_it(
    api, session, signup, verified_stores, w
):
    other = await make_other_store(session, signup, verified_stores, api, [w.rim])
    mine = await inbox(api, w)
    assert not set(other["keys"]) & set(by_key(mine))
    theirs = (await api.get(INBOX, headers=other["shop"].headers)).json()
    assert {i["key"] for i in theirs["items"]} == set(other["keys"])
    # a key of the other store, a made-up one, a malformed one: the same 404
    for key in [*other["keys"], f"review:{w.shop.user_id}", "order:1", "garbage", "comment:zz"]:
        r = await api.get(f"{INBOX}/{key}", headers=w.shop.headers)
        assert r.status_code == 404 and code(r) == "thread_not_found", key
        r = await api.post(
            f"{INBOX}/{key}/answer", json={"text": "Bonjour"}, headers=w.shop.headers
        )
        assert r.status_code == 404 and code(r) == "thread_not_found", key
        r = await api.post(f"{INBOX}/{key}/draft", headers=w.shop.headers)
        assert r.status_code == 404 and code(r) == "thread_not_found", key
    # a buyer without a store, and a signed-out caller
    r = await api.get(INBOX, headers=w.amira.headers)
    assert r.status_code in (403, 404) and code(r) in ("no_store", "store_not_verified")
    assert (await api.get(INBOX)).status_code == 401


# ---------- J2: one thread ----------


async def test_an_order_thread_has_its_messages_the_product_and_the_order(api, session, w):
    k = w.keys
    await answer(api, w, k["order"], "Oui, après 17 h.")
    t = await thread(api, w, k["order"])
    assert [(m["side"], m["mine"], m["text"]) for m in t["messages"]] == [
        ("buyer", False, "Le livreur peut passer après 17 h ?"),
        ("store", True, "Oui, après 17 h."),
    ]
    assert t["messages"][0]["who"] == await nick(session, w.amira.user_id)
    assert t["messages"][1]["who"] is None
    assert t["product"]["name"] == "Robe lin beige" and t["product"]["price"] == "89.000"
    assert t["order"]["reference"] == t["refs"]["order_reference"]
    assert t["order"]["status"] == "pending_confirmation" and t["order"]["total"]
    assert t["can_answer"] is True and t["blocked_code"] is None and t["truncated"] is False
    assert t["review"] is None and t["public"] is False and t["kind"] == "order"
    text = json.dumps(t)
    assert BUYER_ADDRESS not in text and BUYER_PHONE2 not in text and "Sonner deux fois" not in text
    for forbidden in ("phone", "address", "recipient"):
        assert forbidden not in text


async def test_a_private_question_thread_stays_anonymous(api, session, w):
    t = await thread(api, w, w.keys["private"])
    assert t["who"] is None and t["order"] is None and t["kind"] == "question"
    assert [(m["side"], m["who"]) for m in t["messages"]] == [("buyer", None)]
    assert t["product"]["name"] == "Robe lin beige" and t["public"] is False


async def test_a_public_thread_holds_the_comment_and_its_replies(api, session, w):
    k = w.keys
    await answer(api, w, k["comment"], "Oui, la taille S correspond à un 36.")
    await post_comment(api, w.rim, w.skirt, "Merci !", parent_id=k["comment"].split(":")[1])
    t = await thread(api, w, k["comment"])
    assert [(m["side"], m["mine"], m["text"]) for m in t["messages"]] == [
        ("buyer", False, "La taille S correspond à du 36 ?"),
        ("store", True, "Oui, la taille S correspond à un 36."),
        ("buyer", False, "Merci !"),
    ]
    assert t["messages"][0]["who"] == await nick(session, w.hedi.user_id)
    assert t["product"]["name"] == "Jupe plissée kaki" and t["public"] is True
    assert t["order"] is None and t["can_answer"] is True


async def test_a_review_thread_has_the_review_and_its_order(api, session, w):
    t = await thread(api, w, w.keys["review"])
    assert t["review"] == {"stars": 4, "as_described": False, "photos": [], "useful_count": 0}
    assert [(m["side"], m["text"]) for m in t["messages"]] == [
        ("buyer", "Belle robe, un peu plus claire que sur la photo.")
    ]
    assert t["order"]["reference"] and t["product"]["name"] == "Robe lin beige"
    assert t["kind"] == "review" and t["can_answer"] is True


async def test_a_text_with_a_label_word_is_withheld_in_a_review_and_a_removed_message_has_none(
    api, session, w
):
    k = w.keys
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == k["review"].split(":")[1])
        .values(comment="Ce vendeur est un scammer")
    )
    conv_id = k["order"].split(":")[1]
    await session.execute(
        update(ConversationMessage)
        .where(ConversationMessage.conversation_id == conv_id)
        .values(removed_at=datetime.now(UTC))
    )
    await session.commit()
    items = by_key(await inbox(api, w))
    assert items[k["review"]]["excerpt"] == ""
    t = await thread(api, w, k["review"])
    assert t["messages"][0]["text"] is None and t["messages"][0]["hidden"] is True
    order = await thread(api, w, k["order"])
    assert order["messages"][0]["removed"] is True and order["messages"][0]["text"] is None
    assert items[k["order"]]["excerpt"] == "" and items[k["order"]]["waiting"] is False


async def test_the_review_author_can_be_turned_off(api, session, w):
    session.add(Setting(key="store_inbox_review_author", value=False))
    await session.commit()
    assert by_key(await inbox(api, w))[w.keys["review"]]["who"] is None


async def test_a_review_without_an_order_has_no_name_and_no_product(api, session, w):
    rating = await rate(
        session, w.shop, w.nour.user_id, comment="Bien.", stars=5, as_described=True,
        proof_type="receipt_photo",
    )  # fmt: skip
    t = await thread(api, w, f"review:{rating.id}")
    assert t["who"] is None and t["title"] is None and t["order"] is None and t["product"] is None


# ---------- J3: answering ----------


async def test_an_order_answer_is_a_private_message_with_the_conversation_rules(api, session, w):
    k = w.keys
    conv_id = k["order"].split(":")[1]
    r = await answer(api, w, k["order"], "Appelez le 20 123 456, je passe après 17 h")
    sent = r.json()["messages"][-1]
    assert sent["mine"] is True and sent["masked"] is True
    assert "20 123 456" not in sent["text"] and "•• ••• •••" in sent["text"]
    r = await answer(api, w, k["order"], "Payez d'avance, puis je livre", expect=201)
    assert r.json()["messages"][-1]["pay_first"] is True  # flagged, never blocked
    r = await answer(api, w, k["order"], "Cet acheteur est un scammer", expect=422)
    assert code(r) == "accusation_not_allowed"
    r = await answer(api, w, k["order"], "   ", expect=422)
    assert code(r) == "empty_message"
    stored = await session.scalar(
        select(func.count())
        .select_from(ConversationMessage)
        .where(ConversationMessage.conversation_id == conv_id, ConversationMessage.side == "store")
    )
    assert stored == 2
    # private: the public thread of the product never shows it
    public = (await api.get(f"{API}/market/products/{w.dress.id}/comments")).text
    assert "Payez d'avance" not in public and "17 h" not in public
    # and the buyer reads it in her conversation
    mine = await api.get(f"{API}/me/conversations/{conv_id}", headers=w.amira.headers)
    assert any(i.get("body") == "Payez d'avance, puis je livre" for i in mine.json()["items"])


async def test_a_private_question_is_answered_in_its_conversation(api, session, w):
    k = w.keys
    r = await answer(api, w, k["private"], "Oui, elle existe en XL.")
    assert r.json()["messages"][-1]["text"] == "Oui, elle existe en XL."
    assert by_key(await inbox(api, w))[k["private"]]["waiting"] is False


async def test_a_public_answer_is_the_stores_reply_under_the_comment(api, session, w):
    k = w.keys
    r = await answer(api, w, k["question"], "Oui, 7 DT et 2 jours. Vous payez au livreur.")
    assert r.json()["messages"][-1]["side"] == "store"
    public = await api.get(
        f"{API}/market/products/{w.dress.id}/comments", params={"filter": "questions"}
    )
    [question] = public.json()["items"]
    assert [x["author"]["kind"] for x in question["replies"]] == ["store"]
    assert question["replies"][0]["body"] == "Oui, 7 DT et 2 jours. Vous payez au livreur."
    for text, expected in (
        ("Écrivez-moi au 20 123 456", "phone_number_not_allowed"),
        ("Ce client est un scammer", "accusation_not_allowed"),
    ):
        r = await answer(api, w, k["comment"], text, expect=422)
        assert code(r) == expected, text


async def test_a_review_answer_follows_the_public_rules(api, session, w):
    k = w.keys
    for text, expected in (
        ("ok", "invalid_body"),
        ("x" * 1001, "invalid_body"),
        ("Appelez le 20 123 456 pour un échange", "phone_number_not_allowed"),
        ("Cette acheteuse est une scammer", "accusation_not_allowed"),
    ):
        r = await answer(api, w, k["review"], text, expect=422)
        assert code(r) == expected, text
    await answer(api, w, k["review"], "Merci pour votre retour.")


async def test_the_answer_needs_the_verified_store_and_the_thread_to_be_the_stores(
    api, session, signup, verified_stores, w
):
    other = await make_other_store(session, signup, verified_stores, api, [w.rim])
    r = await api.post(
        f"{INBOX}/{w.keys['order']}/answer", json={"text": "Bonjour"}, headers=other["shop"].headers
    )
    assert r.status_code == 404 and code(r) == "thread_not_found"
    r = await api.post(
        f"{INBOX}/{w.keys['order']}/answer", json={"text": "Bonjour"}, headers=w.amira.headers
    )
    assert r.status_code == 404 and code(r) == "no_store"
