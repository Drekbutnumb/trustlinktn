"""Section 9c, D7: FAQ proposals. A question asked about a store's products by enough different
people (similar words, the Marché search's normalizer) becomes a proposal the store accepts into
its FAQ (with its own answer) or dismisses for a while. Invented stores and people only."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductComment
from app.models.messaging import Conversation, ConversationMessage
from app.models.stores import StoreDetailChange, StoreDetails
from app.models.system import Setting
from app.services.faq_proposals import (
    Ask,
    group_asks,
    key_of,
    similar,
    stop_words,
    words_of,
)
from app.services.settings import DEFAULTS
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store

pytestmark = pytest.mark.integration

URL = f"{API}/me/store/faq-proposals"
NOW = datetime.now(UTC)
SIZE = "Quelle est la taille du sac ?"


@dataclass
class World:
    shop: Shop
    bag: Product
    scarf: Product
    people: list[uuid.UUID]  # five buyers, by user id
    headers: list[dict]


@pytest.fixture
async def w(session, signup, verified_stores) -> World:
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    bag = await make_product(session, shop.profile.id, shop.user_id, name="Sac cabas")
    scarf = await make_product(session, shop.profile.id, shop.user_id, name="Foulard soie")
    people, headers = [], []
    for _ in range(5):
        h, user_id = await buyer(session, signup)
        people.append(user_id)
        headers.append(h)
    return World(shop, bag, scarf, people, headers)


async def ask(session, product, user_id, body: str, days_ago: float = 1, **fields):
    row = ProductComment(
        product_id=product.id,
        author_user_id=user_id,
        kind="question",
        body=body,
        created_at=NOW - timedelta(days=days_ago),
        **fields,
    )
    session.add(row)
    await session.commit()
    return row


async def three_ask_the_size(session, w: World, days_ago: float = 1):
    """Three different buyers ask about the size of the bag in their own words."""
    for user_id, text in zip(w.people, (SIZE, "C'est quelle taille le sac ?", SIZE), strict=False):
        await ask(session, w.bag, user_id, text, days_ago)


async def proposals(api, w: World, headers=None) -> list[dict]:
    r = await api.get(URL, headers=headers or w.shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- the words ----------


def test_similar_questions_have_the_same_words():
    stop = stop_words(DEFAULTS["faq_proposal_stop_words"])
    a = words_of("Quelle est la taille du sac ?", stop)
    b = words_of("C'est quelle taille le sac ?", stop)
    c = words_of("TAILLE du SAC svp !!", stop)
    assert a == b == c == frozenset({"taille", "sac"})
    assert words_of("Livraison à Sfax ?", stop) == frozenset({"livraison", "sfax"})
    assert words_of("", stop) == frozenset() and words_of("?? !!", stop) == frozenset()
    # a Derja / Arabizi spelling and an Arabic one: the search's own normalizer
    assert words_of("a7mar", stop) == words_of("ahmar", stop)
    assert words_of("هل المقاس مناسب؟", stop) == words_of("المقاس مناسب", stop)


def test_similar_is_overlap_over_union():
    ab, abc, c = frozenset("ab"), frozenset("abc"), frozenset("c")
    assert similar(ab, ab, 0.6) and similar(ab, abc, 0.6) and not similar(ab, c, 0.6)
    assert not similar(frozenset(), ab, 0.1) and not similar(ab, frozenset(), 0.1)
    assert similar(ab, abc, 0.66) and not similar(ab, abc, 0.67)


def test_groups_take_oldest_first_and_keep_their_key_when_new_asks_come():
    stop = stop_words(DEFAULTS["faq_proposal_stop_words"])
    t0 = NOW - timedelta(days=5)

    def make(user: int, text: str, days: float) -> Ask:
        ask_ = Ask(uuid.UUID(int=1), uuid.UUID(int=user), text, t0 + timedelta(days=days))
        ask_.words = words_of(text, stop)
        return ask_

    first = [make(1, "Quelle taille le sac ?", 0), make(2, "Taille du sac ?", 1)]
    [group] = group_asks(first, 0.6)
    key = group.key
    assert key == key_of(frozenset({"taille", "sac"})) and group.people == 2
    later = [*first, make(3, "taille sac svp", 2), make(4, "Livraison à Sfax ?", 3)]
    groups = group_asks(later, 0.6)
    assert groups[0].key == key  # a new ask never changes an existing group
    assert groups[0].people == 3 and len(groups) == 2
    # a person counts once however many times she asks
    again = [*first, make(2, "taille sac ?", 4)]
    assert group_asks(again, 0.6)[0].people == 2


# ---------- the list ----------


async def test_three_people_asking_the_same_thing_make_a_proposal(api, session, w):
    assert await proposals(api, w) == []
    await three_ask_the_size(session, w)
    [p] = await proposals(api, w)
    assert p["asks"] == 3 and p["question"] == SIZE  # the most common wording
    assert p["product"] == {"id": str(w.bag.id), "name": "Sac cabas"}
    assert set(p) == {"key", "question", "asks", "product"}  # no asker anywhere
    assert p["key"] == key_of(frozenset({"taille", "sac"}))


async def test_fewer_than_three_people_or_old_questions_make_none(api, session, w):
    await ask(session, w.bag, w.people[0], SIZE)
    await ask(session, w.bag, w.people[1], SIZE)
    assert await proposals(api, w) == []
    for _ in range(3):  # one person, three times: still one person
        await ask(session, w.bag, w.people[0], SIZE)
    assert await proposals(api, w) == []
    third = await ask(session, w.bag, w.people[2], SIZE, days_ago=40)  # outside the 30 days
    assert await proposals(api, w) == []
    await session.execute(
        update(ProductComment).where(ProductComment.id == third.id).values(created_at=NOW)
    )
    await session.commit()
    assert len(await proposals(api, w)) == 1


async def test_only_real_questions_of_other_people_count(api, session, w):
    ask_ = await ask(session, w.bag, w.people[0], SIZE)
    await ask(session, w.bag, w.people[1], SIZE, status="hidden")
    await ask(session, w.bag, w.people[2], SIZE, status="removed")
    await ask(session, w.bag, w.people[3], SIZE, removed_at=NOW)
    await ask(session, w.bag, w.people[4], SIZE, parent_id=ask_.id)  # a reply, not a question
    await ask(session, w.bag, w.shop.user_id, SIZE)  # the store's own account
    session.add(  # a comment is not a question
        ProductComment(product_id=w.bag.id, author_user_id=w.people[1], kind="comment", body=SIZE)
    )
    await session.commit()
    assert await proposals(api, w) == []


async def test_several_products_leave_no_product(api, session, w):
    for user_id, product in zip(w.people, (w.bag, w.scarf, w.bag), strict=False):
        await ask(session, product, user_id, "Vous livrez à Sfax ?")
    [p] = await proposals(api, w)
    assert p["asks"] == 3 and p["product"] is None


async def test_a_question_asked_in_a_conversation_counts_once_per_buyer(api, session, w):
    await ask(session, w.bag, w.people[0], SIZE)
    await ask(session, w.bag, w.people[1], "C'est quelle taille le sac ?")
    conversation = Conversation(
        kind_code="question",
        buyer_user_id=w.people[2],
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        product_id=w.bag.id,
    )
    session.add(conversation)
    await session.flush()
    for at, side, text in (
        (NOW - timedelta(hours=5), "buyer", "Bonjour, quelle taille fait le sac ?"),
        (NOW - timedelta(hours=4), "store", "Il fait 35 cm."),
        (NOW - timedelta(hours=3), "buyer", "Merci !"),
    ):
        session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                author_user_id=w.people[2] if side == "buyer" else w.shop.user_id,
                side=side,
                body=text,
                created_at=at,
            )
        )
    await session.commit()
    [p] = await proposals(api, w)
    assert p["asks"] == 3 and p["product"]["id"] == str(w.bag.id)
    assert "Merci" not in str(p) and "35 cm" not in str(p)  # only the first buyer message counts


async def test_the_wording_is_masked_and_a_label_word_is_never_shown(api, session, w):
    for user_id in w.people[:3]:
        await ask(session, w.bag, user_id, "Taille du sac ? Répondez au 55 123 456 ou a@b.tn")
    [p] = await proposals(api, w)
    assert "55 123 456" not in p["question"] and "a@b.tn" not in p["question"]
    assert "•••" in p["question"]
    # a wording with a label word is left out; a group with nothing to show is not listed
    for user_id in w.people[:3]:
        await ask(session, w.scarf, user_id, "Le foulard est une arnaque, quelle matière ?")
    questions = [x["question"] for x in await proposals(api, w)]
    assert all("arnaque" not in q for q in questions)


async def test_the_most_asked_come_first_and_the_list_is_cut(api, session, w):
    for user_id in w.people[:4]:  # 4 people ask about the size
        await ask(session, w.bag, user_id, SIZE)
    for user_id in w.people[:3]:  # 3 ask about delivery
        await ask(session, w.scarf, user_id, "Livraison à Sfax ?")
    got = await proposals(api, w)
    assert [(p["asks"], p["question"]) for p in got] == [(4, SIZE), (3, "Livraison à Sfax ?")]
    await session.merge(Setting(key="faq_proposal_max", value=1))
    await session.commit()
    assert [p["asks"] for p in await proposals(api, w)] == [4]
    await session.merge(Setting(key="faq_proposal_max", value=10))
    await session.merge(Setting(key="faq_proposal_min_asks", value=4))
    await session.commit()
    assert [p["asks"] for p in await proposals(api, w)] == [4]


async def test_a_question_the_faq_already_answers_is_not_proposed(api, session, w):
    await three_ask_the_size(session, w)
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == w.shop.profile.id)
        .values(faq=[{"question": "Quelle taille fait le sac ?", "answer": "35 cm."}])
    )
    await session.commit()
    assert await proposals(api, w) == []


# ---------- accept and dismiss ----------


async def test_accepting_adds_the_line_to_the_faq(api, session, w):
    await three_ask_the_size(session, w)
    [p] = await proposals(api, w)
    r = await api.post(
        f"{URL}/{p['key']}/accept",
        json={"answer": "Il fait 35 cm de large."},
        headers=w.shop.headers,
    )
    assert r.status_code == 200, r.text
    assert r.json()["faq"] == [{"question": SIZE, "answer": "Il fait 35 cm de large."}]
    details = (await api.get(f"{API}/me/store/details", headers=w.shop.headers)).json()
    assert details["faq"] == r.json()["faq"]
    changes = list(
        await session.scalars(
            select(StoreDetailChange.field).where(StoreDetailChange.field == "faq")
        )
    )
    assert changes == ["faq"]  # the same change log as editing the FAQ
    assert await proposals(api, w) == []  # the FAQ has it now
    again = await api.post(
        f"{URL}/{p['key']}/accept", json={"answer": "Encore."}, headers=w.shop.headers
    )
    assert again.status_code == 404 and code(again) == "proposal_not_found"
    # the public store page shows the line
    page = await api.get(f"{API}/public/stores/{w.shop.details.slug}")
    assert page.status_code == 200 and SIZE in str(page.json())


async def test_accept_keeps_the_existing_lines_and_the_faq_rules(api, session, w):
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == w.shop.profile.id)
        .values(faq=[{"question": "Vous livrez ?", "answer": "Partout en Tunisie."}])
    )
    await session.commit()
    await three_ask_the_size(session, w)
    [p] = await proposals(api, w)
    for bad, status, why in (
        ("ok", 422, None),  # too short
        ("Appelez-moi au 55 123 456", 422, "phone_number_not_allowed"),
        ("Ce vendeur est un arnaqueur", 422, "accusation_not_allowed"),
    ):
        r = await api.post(f"{URL}/{p['key']}/accept", json={"answer": bad}, headers=w.shop.headers)
        assert r.status_code == status, (bad, r.text)
        if why:
            assert code(r) == why
    await session.merge(Setting(key="store_faq_max", value=1))
    await session.commit()
    full = await api.post(
        f"{URL}/{p['key']}/accept", json={"answer": "Il fait 35 cm."}, headers=w.shop.headers
    )
    assert full.status_code == 422 and code(full) == "too_many_faq"
    await session.merge(Setting(key="store_faq_max", value=10))
    await session.commit()
    ok = await api.post(
        f"{URL}/{p['key']}/accept", json={"answer": "Il fait 35 cm."}, headers=w.shop.headers
    )
    assert [line["question"] for line in ok.json()["faq"]] == ["Vous livrez ?", SIZE]


async def test_dismissing_hides_it_for_ninety_days(api, session, w):
    await three_ask_the_size(session, w)
    [p] = await proposals(api, w)
    r = await api.post(f"{URL}/{p['key']}/dismiss", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    hidden_until = datetime.fromisoformat(r.json()["hidden_until"])
    assert abs(hidden_until - (datetime.now(UTC) + timedelta(days=90))) < timedelta(minutes=5)
    assert await proposals(api, w) == []
    # a fourth person asks the same thing: still hidden
    await ask(session, w.bag, w.people[3], "taille du sac svp")
    assert await proposals(api, w) == []
    # twice is fine and writes once
    assert (await api.post(f"{URL}/{p['key']}/dismiss", headers=w.shop.headers)).status_code == 200
    rows = list(
        await session.scalars(
            select(StoreDetailChange).where(StoreDetailChange.field == "faq_proposal_dismissed")
        )
    )
    assert len(rows) == 1 and rows[0].new_value["key"] == p["key"]
    assert rows[0].changed_by == w.shop.user_id
    # ninety days later it may come back
    await session.execute(
        update(StoreDetailChange)
        .where(StoreDetailChange.id == rows[0].id)
        .values(created_at=NOW - timedelta(days=91))
    )
    await session.commit()
    assert len(await proposals(api, w)) == 1
    # the length of the pause is a setting
    await session.execute(
        update(StoreDetailChange)
        .where(StoreDetailChange.id == rows[0].id)
        .values(created_at=NOW - timedelta(days=10))
    )
    await session.merge(Setting(key="faq_proposal_dismiss_days", value=7))
    await session.commit()
    assert len(await proposals(api, w)) == 1


async def test_a_dismissed_question_that_changed_a_little_stays_hidden(api, session, w):
    await three_ask_the_size(session, w)
    [p] = await proposals(api, w)
    await api.post(f"{URL}/{p['key']}/dismiss", headers=w.shop.headers)
    # the oldest asks fall out of the 30 days; three new ones, worded a little differently
    await session.execute(update(ProductComment).values(created_at=NOW - timedelta(days=40)))
    await session.commit()
    for user_id in w.people[:3]:
        await ask(session, w.bag, user_id, "taille du sac en cm ?")
    assert await proposals(api, w) == []  # a like question: the dismissal still holds


async def test_unknown_keys_and_other_accounts(api, session, signup, verified_stores, w):
    await three_ask_the_size(session, w)
    [p] = await proposals(api, w)
    for path in ("accept", "dismiss"):
        r = await api.post(
            f"{URL}/0123456789ab/{path}", json={"answer": "Une réponse."}, headers=w.shop.headers
        )
        assert r.status_code == 404 and code(r) == "proposal_not_found", path
    # another verified store never sees, accepts or dismisses this store's proposal
    rival = await open_store(session, signup, verified_stores, name="Autre Boutique")
    assert await proposals(api, w, rival.headers) == []
    for path in ("accept", "dismiss"):
        r = await api.post(
            f"{URL}/{p['key']}/{path}", json={"answer": "Une réponse."}, headers=rival.headers
        )
        assert r.status_code == 404 and code(r) == "proposal_not_found", path
    # an account without a store, and a signed-out visitor
    assert (await api.get(URL, headers=w.headers[0])).status_code in (403, 404)
    assert (await api.get(URL)).status_code == 401
    assert (await api.post(f"{URL}/{p['key']}/dismiss")).status_code == 401
    assert await proposals(api, w) != []  # nothing was changed by any of it
