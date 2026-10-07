"""A store's audience (DSH-5, `GET /me/store/audience`): people, views and what readers did, where
products were seen, from which governorate, at which hour, the store's community posts, and the
change against the period before. Numbers only: never who looked; a place or a governorate with
fewer than 5 people shows no number ("moins de 5"); a store reads only its own audience."""

import re
from datetime import UTC, date, datetime, time, timedelta

import pytest
from sqlalchemy import func, update

from app.core.tz import TUNIS, tunis_today
from app.models.catalogue import ProductComment
from app.models.community import Post, Reaction, StoreFollow
from app.models.ownership import OwnershipPeriod
from app.models.system import Setting
from tests.db.catalogue_factory import make_product
from tests.db.store_analysis_world import (
    AUDIENCE,
    buyer,
    code,
    community,
    get_json,
    make_post,
    open_store,
    people_keys,
    relax_limits,
    views,
)
from tests.db.store_page_world import comment_on, read

pytestmark = pytest.mark.integration

DAY = timedelta(days=1)
LONG_AGO = timedelta(days=40)  # the month before a 30-day period


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def other_shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Autre boutique")


@pytest.fixture
async def robe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Robe lin beige")


@pytest.fixture
async def jupe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Jupe plissée")


def at(day: date, hour: int, minute: int = 10) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=TUNIS)


def by_key(rows: list[dict], key: str) -> dict:
    return {r[key]: r for r in rows}


# ---------- the gate and the period ----------


async def test_only_the_verified_store_owner_reads_its_audience(api, session, signup, shop):
    headers, _ = await signup("22900033")
    r = await api.get(AUDIENCE, headers=headers)
    assert r.status_code == 404 and code(r) == "no_store"
    assert (await api.get(AUDIENCE)).status_code == 401
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    r = await api.get(AUDIENCE, headers=shop.headers)
    assert r.status_code == 403 and code(r) == "store_not_verified"


async def test_the_period_is_one_the_setting_offers(api, shop):
    r = await api.get(AUDIENCE, params={"days": 10}, headers=shop.headers)
    assert r.status_code == 422 and code(r) == "invalid_period"
    assert (await get_json(api, AUDIENCE, shop.headers))["days"] == 30
    for days in (7, 30, 90):
        assert (await get_json(api, AUDIENCE, shop.headers, days=days))["days"] == days


async def test_a_store_nobody_saw_has_a_quiet_audience(api, shop):
    out = await get_json(api, AUDIENCE, shop.headers)
    assert (out["people"], out["views"], out["interactions"], out["followers"]) == (0, 0, 0, 0)
    assert out["deltas"] == {"people": None, "views": None, "interactions": None, "followers": 0}
    assert out["places"] == [] and out["governorates"] == [] and out["posts"] == []
    assert [h["hour"] for h in out["hours"]] == list(range(24))
    assert [(a["kind"], a["n"]) for a in out["actions"]] == [
        ("save", 0),
        ("useful", 0),
        ("share", 0),
        ("question", 0),
        ("follow", 0),
    ]


# ---------- who saw it: people, places, governorates, hours ----------


@pytest.fixture
async def seen(session, shop, other_shop, robe, jupe):
    """What the store's products went through: 12 people in the Marché feed (8 from Tunis, 4 from
    Sfax; 5 opened), 3 of them also searched, 5 came to the store page (Ariana), 4 from the home;
    five other people a month before. Another store's products were seen by nine people."""
    today = tunis_today()
    feed = people_keys(12)
    await views(session, robe, feed[:8], governorate="tunis", opened=5, at=at(today, 21))
    await views(session, jupe, feed[8:], governorate="sfax", at=at(today, 21))
    await views(session, robe, feed[:3], place="market_search", at=at(today - DAY, 10, 15))
    page = people_keys(5)
    await views(
        session, jupe, page, place="store_page", governorate="ariana", at=at(today - 2 * DAY, 14, 0)
    )
    await views(session, robe, people_keys(4), place="home", at=at(today - 3 * DAY, 8, 5))
    await views(session, robe, people_keys(5), ago=LONG_AGO)
    theirs = await make_product(session, other_shop.profile.id, other_shop.user_id, name="Sac")
    await views(session, theirs, people_keys(9), governorate="tunis")
    return feed


async def test_people_views_and_the_change_against_the_period_before(api, shop, seen):
    out = await get_json(api, AUDIENCE, shop.headers)
    assert out["people"] == 21 and out["views"] == 24  # 12 + 5 + 4 people; 3 searched twice
    assert out["deltas"]["people"] == 320.0 and out["deltas"]["views"] == 380.0
    longer = await get_json(api, AUDIENCE, shop.headers, days=90)
    assert longer["people"] == 26 and longer["views"] == 29
    assert longer["deltas"]["people"] is None  # nothing before the 90 days


async def test_a_place_under_five_people_shows_no_number(api, shop, seen):
    places = by_key((await get_json(api, AUDIENCE, shop.headers))["places"], "place")
    assert list(places) == [
        "market_feed",
        "store_page",
        "home",
        "market_search",
    ]  # most views first
    assert places["market_feed"] == {
        "place": "market_feed",
        "people": 12,
        "views": 12,
        "opens": 5,
        "under_five": False,
    }
    assert (
        places["store_page"]["people"] == 5 and places["store_page"]["under_five"] is False
    )  # exactly 5
    for hidden in ("home", "market_search"):  # 4 and 3 people: nothing that gives them away
        assert places[hidden] == {
            "place": hidden,
            "people": None,
            "views": None,
            "opens": None,
            "under_five": True,
        }


async def test_the_limit_is_a_setting(api, session, shop, seen):
    session.add(Setting(key="audience_min_people", value=3))
    await session.commit()
    places = by_key((await get_json(api, AUDIENCE, shop.headers))["places"], "place")
    assert all(p["under_five"] is False for p in places.values())  # 3 people are enough now
    assert (places["market_search"]["people"], places["home"]["people"]) == (3, 4)
    await session.merge(Setting(key="audience_min_people", value=6))
    await session.commit()
    out = await get_json(api, AUDIENCE, shop.headers)
    assert [p["under_five"] for p in out["places"]] == [False, True, True, True]  # 12 only
    assert [g["people"] for g in out["governorates"]] == [8, None, None]


async def test_governorates_are_people_and_hide_the_small_ones(api, shop, seen):
    govs = (await get_json(api, AUDIENCE, shop.headers))["governorates"]
    assert [(g["code"], g["people"], g["under_five"]) for g in govs] == [
        ("tunis", 8, False),
        ("ariana", 5, False),
        ("sfax", None, True),
    ]
    assert govs[0]["name"]["fr"] == "Tunis" and set(govs[0]["name"]) == {"fr", "ar", "en"}


async def test_views_by_hour_of_the_day_in_tunis_time(api, shop, seen):
    hours = {h["hour"]: h["views"] for h in (await get_json(api, AUDIENCE, shop.headers))["hours"]}
    assert hours[21] == 12 and hours[10] == 3 and hours[14] == 5 and hours[8] == 4
    assert sum(hours.values()) == 24


async def test_a_store_sees_only_its_own_audience(api, other_shop, seen):
    out = await get_json(api, AUDIENCE, other_shop.headers)
    assert (out["people"], out["views"]) == (9, 9)
    assert [g["code"] for g in out["governorates"]] == ["tunis"]


async def test_the_answer_never_says_who_looked(api, shop, seen):
    r = await api.get(AUDIENCE, headers=shop.headers)
    text = r.text
    assert not re.search(r"[0-9a-f]{32,}", text.replace("-", ""))  # no key, no id of a reader
    for key in seen:
        assert key not in text
    lowered = text.lower()
    for word in ("viewer", "user", "phone", "address", "score", "trust", "buyer"):
        assert word not in lowered, word


# ---------- what readers did ----------


@pytest.fixture
async def fans(session, signup):
    return [(await buyer(session, signup))[1] for _ in range(5)]


async def test_what_readers_did_saves_useful_shares_questions_and_new_followers(
    api, session, shop, other_shop, robe, jupe, fans
):
    a, b, c, d, e = fans
    old = datetime.now(UTC) - LONG_AGO
    # saves: three now, one a month before
    for user, product in ((a, robe), (b, robe), (a, jupe)):
        session.add(
            Reaction(user_id=user, target_type="product", target_id=product.id, kind="save")
        )
    session.add(
        Reaction(user_id=c, target_type="product", target_id=robe.id, kind="save", created_at=old)
    )
    # the store's post: four "utile" (upvote), one helpful, two shares, one save of the post
    fashion = await community(session)
    post = await make_post(
        session, shop.user_id, fashion, shop=shop, title="Arrivage de lin", ago=2 * DAY
    )
    on_post = [(u, "upvote") for u in (a, b, c, d)] + [
        (a, "helpful"),
        (a, "share"),
        (b, "share"),
        (e, "save"),
    ]
    for user, kind in on_post:
        session.add(Reaction(user_id=user, target_type="post", target_id=post.id, kind=kind))
    await session.commit()
    for user in (a, b, c):
        await read(session, user, post)
    await comment_on(session, a, post)
    await comment_on(session, b, post)
    # questions under its products (a store's own answer is not a question), one a month before
    for body in ("Livrez-vous à Gabès ?", "Existe-t-elle en XL ?"):
        session.add(
            ProductComment(product_id=robe.id, author_user_id=a, kind="question", body=body)
        )
    session.add(
        ProductComment(
            product_id=robe.id,
            author_user_id=b,
            kind="question",
            body="Et en bleu ?",
            created_at=old,
        )
    )
    session.add(
        ProductComment(
            product_id=robe.id,
            author_user_id=shop.user_id,
            store_profile_id=shop.profile.id,
            kind="comment",
            body="Oui, nous livrons partout.",
        )
    )
    # followers: three now, one a month before
    for user in (a, b, c):
        session.add(StoreFollow(user_id=user, profile_id=shop.profile.id))
    session.add(StoreFollow(user_id=d, profile_id=shop.profile.id, created_at=old))
    session.add(StoreFollow(user_id=d, profile_id=other_shop.profile.id))  # another store's
    await session.commit()

    out = await get_json(api, AUDIENCE, shop.headers)
    assert {x["kind"]: x["n"] for x in out["actions"]} == {
        "save": 3,
        "useful": 5,
        "share": 2,
        "question": 2,
        "follow": 3,
    }
    assert out["interactions"] == 15 and out["followers"] == 4
    # before: one save, one question, one follower = 3 interactions
    assert out["deltas"]["interactions"] == 400.0 and out["deltas"]["followers"] == 3
    # the store's post, with the owner's numbers (7 reactions of every kind but the save... 8)
    [row] = out["posts"]
    assert row["post_id"] == str(post.id) and row["title"] == "Arrivage de lin"
    assert row["community_name"] == "Fashion"
    assert (row["views"], row["comments"]) == (3, 2) and row["reactions"] == 8
    other = await get_json(api, AUDIENCE, other_shop.headers)
    assert other["followers"] == 1 and other["interactions"] == 1 and other["posts"] == []
    assert [a["n"] for a in other["actions"] if a["kind"] == "follow"] == [1]  # only the follow


async def test_the_posts_of_the_period_are_the_store_s_visible_ones(api, session, shop, other_shop):
    fashion = await community(session)
    await make_post(session, shop.user_id, fashion, shop=shop, title="Hier", ago=1 * DAY)
    await make_post(session, shop.user_id, fashion, shop=shop, title="Avant-hier", ago=2 * DAY)
    await make_post(session, shop.user_id, fashion, shop=shop, title="Trop ancien", ago=LONG_AGO)
    hidden = await make_post(session, shop.user_id, fashion, shop=shop, title="Retiré", ago=1 * DAY)
    await session.execute(update(Post).where(Post.id == hidden.id).values(removed_at=func.now()))
    await make_post(
        session, other_shop.user_id, fashion, shop=other_shop, title="Autre", ago=1 * DAY
    )
    await session.commit()
    out = await get_json(api, AUDIENCE, shop.headers)
    assert [p["title"] for p in out["posts"]] == ["Hier", "Avant-hier"]  # newest first
    session.add(Setting(key="audience_posts_max", value=1))
    await session.commit()
    assert [p["title"] for p in (await get_json(api, AUDIENCE, shop.headers))["posts"]] == ["Hier"]
