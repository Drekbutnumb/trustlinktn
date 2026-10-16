"""Holes of "Ma boutique" (2026-10-16, package "ma-boutique-products-and-tabs"):

- Aujourd'hui, "Rappeler demain" / "Les remettre": a task without a hard deadline leaves the
  owner's queue until tomorrow morning; an order to confirm never does; the tiles still count all;
- Réglages, "Réponse automatique la nuit": one automatic answer per conversation and night, kept
  apart from the messages (never the store's own answer: no reply time, nothing marked answered);
- Réglages, "Congés prévus": the store pauses itself on the first day and reopens after the last;
  an owner's own pause is kept; resuming during the holidays ends them;
- Réglages, "Ce que vous recevrez lundi à 9 h": the Monday summary as it reads now;
- Réputation, the trust card as a square post image.

People and stores are invented."""

import io
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from PIL import Image
from sqlalchemy import func, select

from app.core.tz import TUNIS
from app.models.catalogue import ProductComment
from app.models.messaging import ConversationAutoReply, ConversationMessage
from app.models.stores import StoreDetails, StoreTaskSnooze
from app.models.users import User
from app.services.store_settings.holidays import run_holidays
from app.services.store_today import night_reply
from app.services.store_today.night_reply import window_start
from app.services.store_today.snooze import TaskSnoozeService, snooze_until
from app.services.store_today.weekly import next_summary_at, preview
from tests.db.conversations_world import make_talk, open_conversation, read_conversation, say
from tests.db.market_world import buyer, relax_limits
from tests.db.store_order_factory import make_market_order
from tests.db.store_settings_world import changes, get_settings_of
from tests.db.store_today_world import API, NOW, M, code, get_today, make_today, tasks, today_at

pytestmark = pytest.mark.integration

STORE = f"{API}/me/store"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await make_today(session, signup, verified_stores)


async def a_question(session, w, body: str = "Elle taille normalement ?") -> ProductComment:
    q = ProductComment(
        kind="question", body=body, product_id=w.product.id, author_user_id=w.buyer_id
    )
    session.add(q)
    await session.commit()
    return q


# ---------- "Rappeler demain" ----------


def test_a_task_put_off_comes_back_tomorrow_morning():
    late = datetime(2026, 10, 6, 23, 30, tzinfo=TUNIS)
    assert snooze_until(late, 8) == datetime(2026, 10, 7, 8, 0, tzinfo=TUNIS)
    # just after midnight in Tunis (still the day before in UTC): the next Tunis day
    early = datetime(2026, 10, 6, 23, 30, tzinfo=UTC)  # 00:30 on the 7th in Tunis
    assert snooze_until(early, 8) == datetime(2026, 10, 8, 8, 0, tzinfo=TUNIS)


async def test_a_question_waits_until_tomorrow_then_comes_back(api, session, w):
    q = await a_question(session, w)
    key = f"question:{q.id}"
    today = await get_today(api, w)
    [task] = tasks(today, "question")
    assert task["key"] == key and task["snoozable"] is True
    assert today["snoozed"] == 0 and today["snoozed_until"] is None

    r = await api.post(f"{STORE}/today/tasks/{key}/snooze", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    until = datetime.fromisoformat(r.json()["until"])
    assert until.astimezone(TUNIS).hour == 8 and until > datetime.now(UTC)
    again = await api.post(f"{STORE}/today/tasks/{key}/snooze", headers=w.shop.headers)
    assert again.json() == r.json()  # the same snooze, no second row
    assert await session.scalar(select(func.count()).select_from(StoreTaskSnooze)) == 1

    today = await get_today(api, w)
    assert tasks(today, "question") == []
    assert today["snoozed"] == 1 and today["snoozed_until"] is not None
    assert today["tiles"]["questions"] == 1  # the tiles still count everything

    r = await api.delete(f"{STORE}/today/snoozes", headers=w.shop.headers)
    assert r.status_code == 200 and r.json() == {"restored": 1}
    today = await get_today(api, w)
    assert [t["key"] for t in tasks(today, "question")] == [key] and today["snoozed"] == 0
    row = await session.scalar(select(StoreTaskSnooze))
    await session.refresh(row)
    assert row.cleared_at is not None  # never deleted


async def test_a_put_off_task_is_back_the_next_morning(session, w):
    q = await a_question(session, w)
    user = await session.get_one(User, w.shop.user_id)
    out = await TaskSnoozeService(session).snooze(user, f"question:{q.id}", now=NOW)
    await session.commit()
    assert out.until == datetime(2026, 10, 7, 7, 0, tzinfo=UTC)  # 8:00 in Tunis
    assert tasks(await today_at(session, w, NOW), "question") == []
    later = await today_at(session, w, datetime(2026, 10, 7, 8, 30, tzinfo=TUNIS))
    assert len(tasks(later, "question")) == 1 and later["snoozed"] == 0


async def test_an_order_to_confirm_never_waits_and_only_the_owner_puts_off(api, session, signup, w):
    order = await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(w.product, M, 1)],
    )
    [task] = tasks(await get_today(api, w), "order_to_confirm")
    assert task["snoozable"] is False
    r = await api.post(
        f"{STORE}/today/tasks/order_to_confirm:{order.id}/snooze", headers=w.shop.headers
    )
    assert (r.status_code, code(r)) == (422, "task_not_snoozable")
    r = await api.post(
        f"{STORE}/today/tasks/question:{uuid.uuid4()}/snooze", headers=w.shop.headers
    )
    assert (r.status_code, code(r)) == (404, "task_not_found")
    headers, _ = await buyer(session, signup)
    r = await api.post(f"{STORE}/today/tasks/question:{uuid.uuid4()}/snooze", headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")


# ---------- the night reply ----------


def test_the_quiet_window():
    def at(day: int, hour: int) -> datetime:
        return datetime(2026, 10, day, hour, 15, tzinfo=TUNIS)

    assert window_start(at(6, 23), 22, 8) == datetime(2026, 10, 6, 22, 0, tzinfo=TUNIS)
    assert window_start(at(7, 3), 22, 8) == datetime(2026, 10, 6, 22, 0, tzinfo=TUNIS)
    assert window_start(at(7, 8), 22, 8) is None
    assert window_start(at(7, 12), 22, 8) is None
    assert window_start(at(7, 2), 1, 6) == datetime(2026, 10, 7, 1, 0, tzinfo=TUNIS)
    assert window_start(at(7, 7), 1, 6) is None
    assert window_start(at(7, 7), 5, 5) is None


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


def in_the_night(monkeypatch, inside: bool = True) -> None:
    """The clock of the window: every message is written inside it (or outside of it)."""
    monkeypatch.setattr(
        night_reply,
        "window_start",
        lambda now, _from, _until: now - timedelta(hours=1) if inside else None,
    )


async def test_a_buyer_writing_at_night_gets_one_automatic_answer(api, session, talk, monkeypatch):
    in_the_night(monkeypatch)
    r = await api.put(f"{STORE}/rules", json={"night_reply": True}, headers=talk.shop.headers)
    assert r.status_code == 200 and r.json()["night_reply"] is True

    c = await open_conversation(
        api, talk.headers, product_id=str(talk.product.id), body="La robe existe en XL ?"
    )
    await say(api, talk.headers, c["id"], "Et en vert ?")
    stream = await read_conversation(api, talk.headers, c["id"])
    items = [(i["side"], i["mine"], i["body"]) for i in stream["items"]]
    text = "Réponse automatique : nous répondons demain matin."
    assert items == [
        ("buyer", True, "La robe existe en XL ?"),
        ("store", False, text),
        ("buyer", True, "Et en vert ?"),
    ]  # once per conversation and night
    mine = await read_conversation(api, talk.shop.headers, c["id"])
    assert [i["mine"] for i in mine["items"]] == [False, True, False]

    # never a message of the store's: no reply time, the buyer still waits for an answer
    assert await session.scalar(select(func.count()).select_from(ConversationAutoReply)) == 1
    store_messages = select(func.count()).where(ConversationMessage.side == "store")
    assert await session.scalar(store_messages) == 0
    todo = await api.get(
        f"{API}/me/conversations", params={"filter": "todo"}, headers=talk.shop.headers
    )
    assert todo.status_code == 200 and [x["id"] for x in todo.json()["items"]] == [c["id"]]


async def test_no_night_answer_when_the_rule_is_off_or_by_day(api, session, talk, monkeypatch):
    in_the_night(monkeypatch)
    c = await open_conversation(
        api, talk.headers, product_id=str(talk.product.id), body="Bonsoir ?"
    )
    assert await session.scalar(select(func.count()).select_from(ConversationAutoReply)) == 0

    await api.put(f"{STORE}/rules", json={"night_reply": True}, headers=talk.shop.headers)
    in_the_night(monkeypatch, inside=False)
    await say(api, talk.headers, c["id"], "Encore une question")
    assert await session.scalar(select(func.count()).select_from(ConversationAutoReply)) == 0


async def test_the_store_awake_at_night_gets_no_automatic_answer(api, session, talk, monkeypatch):
    in_the_night(monkeypatch)
    c = await open_conversation(
        api, talk.headers, product_id=str(talk.product.id), body="Bonsoir, dispo ?"
    )
    await say(api, talk.shop.headers, c["id"], "Oui, disponible.")
    await api.put(f"{STORE}/rules", json={"night_reply": True}, headers=talk.shop.headers)
    await say(api, talk.headers, c["id"], "Merci !")
    assert await session.scalar(select(func.count()).select_from(ConversationAutoReply)) == 0


# ---------- the planned holidays ----------


def today_tunis() -> date:
    return datetime.now(TUNIS).date()


async def holidays(api, w, first: date, last: date):
    return await api.put(
        f"{STORE}/holidays",
        json={"first_day": first.isoformat(), "last_day": last.isoformat()},
        headers=w.shop.headers,
    )


async def status_of(session, w) -> tuple[str, str | None]:
    d = await session.get_one(StoreDetails, w.shop.profile.id, populate_existing=True)
    return d.status, d.pause_source


async def test_holidays_that_start_today_pause_the_store_then_it_reopens(api, session, w):
    first = today_tunis()
    r = await holidays(api, w, first, first + timedelta(days=2))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "paused" and out["paused_by"] == "holiday"
    assert out["holidays"] == {
        "first_day": first.isoformat(),
        "last_day": (first + timedelta(days=2)).isoformat(),
    }
    assert {c.field for c in await changes(session, w.shop.profile.id)} >= {"holidays", "status"}

    await run_holidays(session, datetime.now(UTC) + timedelta(days=1))
    await session.commit()
    assert await status_of(session, w) == ("paused", "holiday")  # still inside

    paused, reopened = await run_holidays(session, datetime.now(UTC) + timedelta(days=3))
    await session.commit()
    assert (paused, reopened) == (0, 1)
    assert await status_of(session, w) == ("open", None)
    out = await get_settings_of(api, w.shop.headers)
    assert out["status"] == "open" and out["holidays"] is None and out["paused_by"] is None


async def test_future_holidays_start_by_themselves(api, session, w):
    first = today_tunis() + timedelta(days=1)
    r = await holidays(api, w, first, first + timedelta(days=1))
    assert r.json()["status"] == "open" and r.json()["holidays"]["first_day"] == first.isoformat()
    paused, _ = await run_holidays(session, datetime.now(UTC) + timedelta(days=1))
    await session.commit()
    assert paused == 1 and await status_of(session, w) == ("paused", "holiday")


async def test_the_owners_own_pause_is_kept_when_holidays_end(api, session, w):
    first = today_tunis() + timedelta(days=1)
    await holidays(api, w, first, first + timedelta(days=1))
    r = await api.post(f"{STORE}/pause", headers=w.shop.headers)
    assert r.json()["paused_by"] == "owner"
    await run_holidays(session, datetime.now(UTC) + timedelta(days=1))
    await run_holidays(session, datetime.now(UTC) + timedelta(days=4))
    await session.commit()
    assert await status_of(session, w) == ("paused", "owner")
    out = await get_settings_of(api, w.shop.headers)
    assert out["holidays"] is None  # over: cleared


async def test_resuming_during_holidays_ends_them(api, session, w):
    first = today_tunis()
    await holidays(api, w, first, first + timedelta(days=3))
    r = await api.post(f"{STORE}/resume", headers=w.shop.headers)
    assert r.status_code == 200 and r.json()["status"] == "open" and r.json()["holidays"] is None
    await run_holidays(session, datetime.now(UTC))
    await session.commit()
    assert await status_of(session, w) == ("open", None)


async def test_cancelling_holidays_reopens_the_store_they_paused(api, session, w):
    first = today_tunis()
    await holidays(api, w, first, first + timedelta(days=3))
    r = await api.delete(f"{STORE}/holidays", headers=w.shop.headers)
    assert r.status_code == 200
    assert r.json()["status"] == "open" and r.json()["holidays"] is None


async def test_holidays_are_checked(api, session, signup, verified_stores, w):
    today = today_tunis()
    for first, last in (
        (today + timedelta(days=3), today + timedelta(days=1)),  # the last before the first
        (today - timedelta(days=2), today + timedelta(days=1)),  # a first day in the past
        (today, today + timedelta(days=60)),  # 61 days
    ):
        r = await holidays(api, w, first, last)
        assert (r.status_code, code(r)) == (422, "holidays_invalid"), (first, last)
    headers, user_id = await buyer(session, signup)
    await verified_stores.add(user_id)  # a store still in preparation
    r = await api.put(
        f"{STORE}/holidays",
        json={"first_day": today.isoformat(), "last_day": today.isoformat()},
        headers=headers,
    )
    assert (r.status_code, code(r)) == (409, "store_not_open")


# ---------- the Monday summary, previewed ----------


def test_the_next_summary_is_next_monday_at_nine():
    tuesday = datetime(2026, 10, 6, 10, 0, tzinfo=TUNIS)
    assert next_summary_at(tuesday, 9) == datetime(2026, 10, 12, 9, 0, tzinfo=TUNIS)
    monday_early = datetime(2026, 10, 12, 8, 0, tzinfo=TUNIS)
    assert next_summary_at(monday_early, 9) == datetime(2026, 10, 12, 9, 0, tzinfo=TUNIS)


async def test_the_preview_says_last_weeks_numbers(api, session, signup, w):
    await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(w.product, M, 2)],
        created_ago=timedelta(days=7),  # always inside the last whole week
    )
    r = await api.get(f"{STORE}/weekly-summary/preview", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["on"] is True and out["would_send"] is True and out["orders"] == 1
    assert out["best_product"] == {"id": str(w.product.id), "name": "Robe lin beige"}
    start, end = date.fromisoformat(out["week_start"]), date.fromisoformat(out["week_end"])
    assert start.weekday() == 0 and (end - start).days == 6
    assert datetime.fromisoformat(out["next_at"]) > datetime.now(UTC)
    assert "phone" not in str(out)

    user = await session.get_one(User, w.shop.user_id)
    quiet = await preview(session, user, now=datetime.now(TUNIS) + timedelta(days=21))
    assert quiet.orders == 0 and quiet.best_product is None

    headers, _ = await buyer(session, signup)
    r = await api.get(f"{STORE}/weekly-summary/preview", headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")


# ---------- the trust card, as a square post ----------


async def test_the_trust_card_as_a_square_post(api, w):
    card = (await api.post(f"{API}/stores/cards", json={}, headers=w.shop.headers)).json()
    slug = card["slug"]
    page = (await api.get(f"{API}/public/cards/{slug}")).json()
    assert page["post_url"].endswith(f"/cards/{slug}/post.png")
    post = await api.get(f"{API}/public/cards/{slug}/post.png")
    assert post.status_code == 200 and post.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(post.content)).size == (1080, 1080)
    r = await api.delete(f"{API}/stores/cards/{card['id']}", headers=w.shop.headers)
    assert r.status_code == 204
    assert (await api.get(f"{API}/public/cards/{slug}/post.png")).status_code == 404
