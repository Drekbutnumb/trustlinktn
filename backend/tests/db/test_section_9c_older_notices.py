"""Section 9c, part F, F2 and F5: every event tells someone, and the morning summary.

F2 (NTF-2): the notification kinds the code sends are read from the source (`ast`) and compared
with `data/notification_groups.json`: every kind is in a group (with its outside-the-app sentence),
a `fixed` kind or `bell_only`; a kind that is sent and declared nowhere fails the test.
F5 (OQ 58): the morning summary counts the order book's orders too, and its message outside the app
says the two order numbers.

Hard rules under test: the sentence sent outside the app holds no name, no label and no text of the
payload, only the whole numbers the kind's own sentence asks for. People and stores are invented."""

import re
from datetime import datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.commerce import Order
from app.models.images import Notification
from app.models.users import User
from app.services.inbox import notify_user
from app.services.messaging import Notifier
from app.services.preferences.choices import QuietHours, write_choices
from app.services.preferences.delivery import Plan, plan_for, sentence_numbers
from app.services.preferences.groups import (
    LANGUAGES,
    all_kinds,
    bell_only_kinds,
    catalog,
    group_by_code,
    groups_for_kind,
    groups_of,
)
from app.services.preferences.send import deliver, notice_texts
from app.services.store_settings.summary import KIND, run_daily_summary
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer
from tests.db.store_order_factory import make_market_order
from tests.db.store_settings_world import open_store, relax_limits
from tests.db.test_preferences import account, bell, jobs_of
from tests.notification_kinds import sent_kinds

pytestmark = pytest.mark.integration

# Words that would label a person: never in a sentence sent to a phone.
LABELS = ("scam", "fraud", "arnaque", "escroc", "voleur", "coupable", "guilty", "نصاب", "احتيال")


# ---------- F2: the kinds the code sends ----------


def test_the_reader_finds_the_kinds_the_code_sends():
    scan = sent_kinds()
    assert scan.unreadable == []  # every call is read: a new way to write one extends the reader
    assert len(scan.kinds) > 50
    for kind in (
        "order.placed",  # a literal
        "account.new_sign_in",  # a constant of the module
        "claim.response",  # a helper's parameter, read from its callers
        "product.approved",  # a local variable
        "store.refused",  # one of two literals
        "ticket.answered",  # a constant imported from another module
        "message.new",  # a bell row written straight
    ):
        assert kind in scan.kinds, kind
    assert all(where for where in scan.kinds.values())


def test_every_kind_the_code_sends_is_declared():
    """A kind sent by the app must be in a group, a `fixed` kind, or `bell_only` of the file."""
    declared = all_kinds() | bell_only_kinds()
    missing = {k: sorted(w) for k, w in sent_kinds().kinds.items() if k not in declared}
    assert not missing, (
        "place these kinds in data/notification_groups.json (a group with its sentence, a fixed "
        f"kind, or bell_only with the reason): {missing}"
    )


def test_a_kind_is_declared_in_one_way_only():
    cat = catalog()
    assert not (set(cat.fixed) & set(cat.index)), "a kind is both fixed and in a group"
    assert not (bell_only_kinds() & all_kinds()), "a kind is both bell-only and placed"
    assert all(reason.strip() for reason in cat.bell_only.values())  # each says why
    assert bell_only_kinds() == {"claim.turn_overdue"}  # the staff's own queue, nothing else


def _sentences(kind: str) -> list[dict[str, str]]:
    cat = catalog()
    if kind in cat.fixed:
        return [cat.fixed[kind].text]
    found = []
    for audience, code in groups_for_kind(kind).items():
        group = group_by_code(audience, code)
        assert group is not None
        found.append(group.sentences(kind))
    return found


def test_every_sent_kind_has_its_sentence_outside_the_app_in_three_languages():
    for kind in sent_kinds().kinds:
        if kind in bell_only_kinds():
            continue
        sentences = _sentences(kind)
        assert sentences, kind
        for texts in sentences:
            assert set(texts) >= set(LANGUAGES), kind
            assert all(texts[lang].strip() for lang in LANGUAGES), kind


def test_no_sentence_labels_anyone():
    cat = catalog()
    texts = [*cat.generic.values()]
    texts += [t for f in cat.fixed.values() for t in f.text.values()]
    for audience in ("buyer", "store"):
        for group in groups_of(audience):
            texts += list(group.text.values())
            texts += [t for per_kind in group.kind_text.values() for t in per_kind.values()]
    assert len(texts) > 50
    for text in texts:
        assert not [w for w in LABELS if w in text.lower()], text


def test_a_kinds_own_sentence_belongs_to_a_kind_of_its_group():
    for audience in ("buyer", "store"):
        for group in groups_of(audience):
            assert set(group.kind_text) <= set(group.kinds), (audience, group.code)
            for kind, texts in group.kind_text.items():
                assert set(texts) >= set(LANGUAGES), kind
                # the same numbers in every language, and only names a summary can give
                names = {frozenset(group.numbers_of(kind))}
                assert len(names) == 1


def test_a_moderator_decision_and_a_ticket_have_their_own_sentence():
    """The group's sentence would be untrue of them ("someone replied to one of your posts")."""
    plan = Plan(group=group_by_code("buyer", "msgs"))
    text = notice_texts("ticket.answered", plan, "en", "http://app.test")[0]
    assert text == "The support team answered your ticket."
    assert (
        notice_texts("message.new", plan, "en", "http://app.test")[0] == "You have a new message."
    )
    replies = Plan(group=group_by_code("buyer", "replies"))
    text = notice_texts("content.hidden", replies, "fr", "http://app.test")[0]
    assert text == "Un modérateur a masqué l'un de vos contenus."
    stock = Plan(group=group_by_code("store", "stock"))
    assert "refusé" in notice_texts("product.refused", stock, "fr", "http://app.test")[0]
    assert notice_texts("store.verified", Plan(), "fr", "http://app.test")[0] == (
        "Votre boutique est vérifiée."
    )


async def test_the_kinds_that_were_bell_only_now_reach_her_by_her_choices(session, signup):
    _, user = await account(session, signup, confirmed=True)
    # a ticket answer: the `msgs` choices (bell + WhatsApp by default, no e-mail)
    await notify_user(session, user.id, "ticket.answered", {"ticket_id": "t"})
    await session.commit()
    assert [j.payload["channel"] for j in await jobs_of(session, user, "ticket.answered")] == [
        "whatsapp"
    ]
    assert len(await bell(session, user, "ticket.answered")) == 1
    # the store's verification: its own channels (bell, WhatsApp, e-mail), no switch
    await notify_user(session, user.id, "store.verified", {"profile_id": "p"})
    await session.commit()
    channels = {j.payload["channel"] for j in await jobs_of(session, user, "store.verified")}
    assert channels == {"whatsapp", "email"}
    # a moderation decision on her post: `replies` is bell only until she turns the rest on
    await notify_user(session, user.id, "content.removed", {"target_id": "x"})
    await session.commit()
    assert await jobs_of(session, user, "content.removed") == []
    write_choices(user, {"replies": {"email": True}})
    await session.commit()
    await notify_user(session, user.id, "content.removed", {"target_id": "x"})
    await session.commit()
    assert [j.payload["channel"] for j in await jobs_of(session, user, "content.removed")] == [
        "email"
    ]


async def test_the_staffs_own_queue_stays_in_the_bell(session, signup):
    _, user = await account(session, signup, confirmed=True)
    await notify_user(session, user.id, "claim.turn_overdue", {"claim_id": "c"})
    await session.commit()
    assert len(await bell(session, user, "claim.turn_overdue")) == 1
    assert await jobs_of(session, user) == []
    plan = await plan_for(session, user.id, "claim.turn_overdue")
    assert (plan.app, plan.external, plan.group) == (True, (), None)


# ---------- F5: the morning summary ----------

MORNING = datetime(2026, 10, 6, 8, 10, tzinfo=TUNIS)
M = {"colour": "beige", "size_clothes": "m"}


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


class Fakes:
    def __init__(self, sms, mail):
        self.sms, self.mail = sms, mail
        self.notifier = Notifier(sms, None)


@pytest.fixture
def fakes(sms, mail):
    return Fakes(sms, mail)


async def place(session, signup, shop, robe, *steps, book: bool = False) -> Order:
    _, who = await buyer(session, signup)
    order = await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=who,
        lines=[(robe, M, 1)],
        steps=steps,
    )
    if book:  # the store recorded it in its order book
        await session.execute(update(Order).where(Order.id == order.id).values(source="book"))
        await session.commit()
    return order


async def a_store_with_orders(session, signup, shop) -> None:
    robe = await make_product(
        session, shop.profile.id, shop.user_id, name="Robe lin beige", stock={("beige", "m"): 30}
    )
    await place(session, signup, shop, robe)  # to confirm, from the Marché
    await place(session, signup, shop, robe, book=True)  # to confirm, from the order book
    await place(session, signup, shop, robe, "confirmed")  # to hand over, Marché
    await place(session, signup, shop, robe, "confirmed", book=True)  # to hand over, order book
    await place(session, signup, shop, robe, "confirmed", "shipped")  # on its way: nobody waits
    await place(session, signup, shop, robe, "cancelled")  # over


async def test_the_summary_counts_the_order_book_with_the_marche(session, signup, shop):
    await a_store_with_orders(session, signup, shop)
    assert await run_daily_summary(session, now=MORNING) == 1
    await session.commit()
    [note] = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == shop.user_id, Notification.kind == KIND
            )
        )
    )
    assert note.payload["orders_to_confirm"] == 2  # the Marché's and the order book's
    assert note.payload["parcels_to_hand_over"] == 2  # confirmed, not shipped yet
    assert set(note.payload) == {
        "profile_id",
        "date",
        "orders_to_confirm",
        "parcels_to_hand_over",
        "questions_unanswered",
        "low_stock",
    }


async def test_parcels_to_hand_over_alone_is_enough_for_a_summary(session, signup, shop):
    robe = await make_product(
        session, shop.profile.id, shop.user_id, name="Robe lin beige", stock={("beige", "m"): 30}
    )
    await place(session, signup, shop, robe, "confirmed")
    assert await run_daily_summary(session, now=MORNING) == 1
    await session.commit()
    [note] = list(await session.scalars(select(Notification).where(Notification.kind == KIND)))
    assert (note.payload["orders_to_confirm"], note.payload["parcels_to_hand_over"]) == (0, 1)


async def test_the_message_outside_the_app_says_the_two_order_numbers(session, signup, shop, fakes):
    await a_store_with_orders(session, signup, shop)
    assert await run_daily_summary(session, now=MORNING) == 1
    await session.commit()
    owner = await session.get_one(User, shop.user_id)
    [job] = await jobs_of(session, owner, KIND)
    assert job.payload["channel"] == "whatsapp"
    # only the two numbers its sentence asks for go with the message: no id, no date, no store
    assert job.payload["numbers"] == {"orders_to_confirm": 2, "parcels_to_hand_over": 2}
    assert "profile_id" not in str(job.payload) and "date" not in job.payload

    fakes.sms.sent.clear()
    result = await deliver(
        session,
        fakes.notifier,
        fakes.mail,
        get_crypto(),
        get_settings(),
        user_id=shop.user_id,
        kind=KIND,
        channel="whatsapp",
        numbers=job.payload["numbers"],
    )
    assert result == "sent:sms"  # no WhatsApp in the tests: the SMS fallback
    [(_, text)] = fakes.sms.sent
    assert text == (
        "TrustLinkTN : Votre résumé du matin : 2 commande(s) à confirmer, 2 colis à remettre."
    )
    assert not [w for w in LABELS if w in text.lower()]


def test_the_sentence_needs_its_numbers_or_falls_back_to_the_groups():
    plan = Plan(group=group_by_code("store", "orders"))
    numbers = {"orders_to_confirm": 4, "parcels_to_hand_over": 0}
    fr = notice_texts(KIND, plan, "fr", "http://app.test", numbers)[0]
    assert fr == "Votre résumé du matin : 4 commande(s) à confirmer, 0 colis à remettre."
    en = notice_texts(KIND, plan, "en", "http://app.test", numbers)[0]
    assert en == "Your morning summary: 4 order(s) to confirm, 0 parcel(s) to hand over."
    assert re.search(r"4.*0", notice_texts(KIND, plan, "ar", "http://app.test", numbers)[0])
    # a job queued before the numbers existed: the group's own sentence, never a broken one
    old = notice_texts(KIND, plan, "fr", "http://app.test", None)[0]
    assert old == "Une commande de votre boutique attend votre attention."
    # the other kinds of the group keep the group's sentence
    assert notice_texts("order.placed", plan, "fr", "http://app.test", numbers)[0] == old


def test_only_whole_numbers_of_the_payload_leave_the_app():
    plan = Plan(group=group_by_code("store", "orders"))
    payload = {
        "orders_to_confirm": 3,
        "parcels_to_hand_over": True,  # a boolean is not a number
        "questions_unanswered": 9,  # not in the sentence
        "profile_id": "p",
    }
    assert sentence_numbers(plan, KIND, payload) == {"orders_to_confirm": 3}
    assert sentence_numbers(plan, "order.placed", payload) == {}  # a kind with no own sentence
    assert sentence_numbers(Plan(), KIND, payload) == {}  # no group
    assert sentence_numbers(plan, KIND, None) == {}


async def test_a_held_summary_keeps_its_numbers(session, signup, shop, fakes):
    owner = await session.get_one(User, shop.user_id)
    write_choices(owner, quiet=QuietHours(22, 7), set_quiet=True)
    await session.commit()
    at = datetime(2026, 10, 6, 23, 0, tzinfo=TUNIS)
    numbers = {"orders_to_confirm": 1, "parcels_to_hand_over": 5}
    fakes.sms.sent.clear()
    result = await deliver(
        session,
        fakes.notifier,
        fakes.mail,
        get_crypto(),
        get_settings(),
        user_id=shop.user_id,
        kind=KIND,
        channel="whatsapp",
        now=at,
        numbers=numbers,
    )
    assert result == "held" and fakes.sms.sent == []
    [job] = await jobs_of(session, owner, KIND)
    assert job.payload["numbers"] == numbers  # waits with its numbers until the quiet hours end
    assert datetime.fromisoformat(job.payload["run_after"]) > at - timedelta(days=1)
