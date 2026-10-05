"""Comptes que vous ne voulez plus voir (ACC-7): hiding changes only what she reads. A hidden
account's posts, comments, answers and questions no longer show to her (feed, search, a post's
comments, the thread under a product) and she is not told of what it writes; everybody else sees
the same as before, and nothing else moves (orders, messages around an order, disputes, a store's
facts). The list, the limit, hiding twice and showing again keep the history (`removed_at`)."""

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import select, update

from app.models.community import Comment, Post
from app.models.images import Notification
from app.models.system import Setting
from app.models.users import User, UserHide
from tests.db.account_data_world import (
    API,
    BASE,
    code,
    make_community,
    make_person,
    new_post,
    relax_limits,
    reply,
    titles,
)
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, open_store
from tests.db.test_market_comments import say as product_say

pytestmark = pytest.mark.integration

HIDDEN_KEYS = {"nickname", "name", "since"}


@pytest.fixture(autouse=True)
async def world(session):
    await relax_limits(session)
    await make_community(session)


async def kinds(session, user_id) -> list[str]:
    rows = await session.scalars(
        select(Notification.kind)
        .where(Notification.user_id == uuid.UUID(str(user_id)))
        .order_by(Notification.created_at, Notification.id)
    )
    return list(rows)


async def hide(api, who, nickname, expect=200):
    r = await api.post(f"{API}/hidden-accounts", json={"nickname": nickname}, headers=who.headers)
    assert r.status_code == expect, r.text
    return r


async def hidden_list(api, who) -> dict:
    r = await api.get(f"{API}/hidden-accounts", headers=who.headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- the list ----------


async def test_hide_list_and_show_again(api, session, signup):
    amira = await make_person(session, signup)
    sami = await make_person(session, signup)
    leila = await make_person(session, signup)
    assert await hidden_list(api, amira) == {"items": [], "limit": 200}

    r = await hide(api, amira, sami.nickname)
    assert set(r.json()) == HIDDEN_KEYS
    assert r.json()["nickname"] == sami.nickname and r.json()["name"] is None
    first_since = r.json()["since"]
    await hide(api, amira, "@" + leila.nickname.upper())  # with the "@", any case
    again = await hide(api, amira, sami.nickname)  # twice is fine: the first date stays
    assert again.json()["since"] == first_since

    listed = await hidden_list(api, amira)
    assert [i["nickname"] for i in listed["items"]] == [leila.nickname, sami.nickname]
    rows = list(await session.scalars(select(UserHide).where(UserHide.user_id == amira.user_id)))
    assert len(rows) == 2  # not three: hiding twice wrote nothing

    r = await api.delete(f"{API}/hidden-accounts/{sami.nickname}", headers=amira.headers)
    assert r.status_code == 204 and r.content == b""
    assert [i["nickname"] for i in (await hidden_list(api, amira))["items"]] == [leila.nickname]
    # The row stays, with the day it ended; hiding again writes a new live row.
    await session.commit()
    row = await session.scalar(
        select(UserHide)
        .where(UserHide.user_id == amira.user_id, UserHide.hidden_user_id == sami.user_id)
        .execution_options(populate_existing=True)
    )
    assert row.removed_at is not None
    await hide(api, amira, sami.nickname)
    rows = list(
        await session.scalars(
            select(UserHide).where(
                UserHide.user_id == amira.user_id, UserHide.hidden_user_id == sami.user_id
            )
        )
    )
    assert sorted(r.removed_at is None for r in rows) == [False, True]
    # Showing again an account she was not hiding is nothing (and not an error).
    r = await api.delete(f"{API}/hidden-accounts/{leila.nickname}", headers=amira.headers)
    assert r.status_code == 204
    r = await api.delete(f"{API}/hidden-accounts/{leila.nickname}", headers=amira.headers)
    assert r.status_code == 204


async def test_hiding_errors_and_the_limit(api, session, signup):
    amira = await make_person(session, signup)
    sami = await make_person(session, signup)
    leila = await make_person(session, signup)
    karim = await make_person(session, signup)

    r = await hide(api, amira, "nobody.here", expect=404)
    assert code(r) == "not_found"
    r = await api.delete(f"{API}/hidden-accounts/nobody.here", headers=amira.headers)
    assert r.status_code == 404 and code(r) == "not_found"
    r = await hide(api, amira, amira.nickname, expect=422)
    assert code(r) == "cannot_hide_self"
    r = await api.post(f"{API}/hidden-accounts", json={"nickname": ""}, headers=amira.headers)
    assert r.status_code == 422
    for call in (
        api.get(f"{API}/hidden-accounts"),
        api.post(f"{API}/hidden-accounts", json={"nickname": sami.nickname}),
        api.delete(f"{API}/hidden-accounts/{sami.nickname}"),
    ):
        assert (await call).status_code == 401

    session.add(Setting(key="hidden_accounts_max", value=2))
    await session.commit()
    await hide(api, amira, sami.nickname)
    await hide(api, amira, leila.nickname)
    r = await hide(api, amira, karim.nickname, expect=409)
    assert code(r) == "too_many_hidden"
    await hide(api, amira, leila.nickname)  # already hidden: not counted twice
    assert (await hidden_list(api, amira))["limit"] == 2
    # Showing one again makes room.
    await api.delete(f"{API}/hidden-accounts/{sami.nickname}", headers=amira.headers)
    await hide(api, amira, karim.nickname)


async def test_a_store_is_named_in_the_list(api, session, signup, verified_stores):
    amira = await make_person(session, signup)
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    shop_nick = (await session.get(User, shop.user_id)).nickname
    r = await hide(api, amira, shop_nick)
    assert r.json()["name"] == "Chic Store"
    assert (await hidden_list(api, amira))["items"][0]["name"] == "Chic Store"


# ---------- what she reads ----------


async def test_the_feed_leaves_a_hidden_accounts_posts_out(api, session, signup):
    amira = await make_person(session, signup)
    sami = await make_person(session, signup)
    leila = await make_person(session, signup)
    await new_post(api, sami, "Post de Sami")
    await new_post(api, leila, "Post de Leila")
    assert set(await titles(api, amira)) == {"Post de Sami", "Post de Leila"}

    await hide(api, amira, sami.nickname)
    for tab in ("latest", "hot"):
        assert await titles(api, amira, tab) == ["Post de Leila"]
    # Only her own reading changes: others, and the signed-out reader, still see everything.
    assert set(await titles(api, leila)) == {"Post de Sami", "Post de Leila"}
    r = await api.get(f"{BASE}/feed", params={"tab": "latest"})
    assert len(r.json()["items"]) == 2
    # The post itself is untouched (no status change, no counter).
    assert (await session.scalar(select(Post.status).where(Post.title == "Post de Sami"))) == (
        "visible"
    )
    # A community's own list and the search leave it out too.
    r = await api.get(
        f"{BASE}/feed", params={"tab": "latest", "community": "fashion"}, headers=amira.headers
    )
    assert [p["title"] for p in r.json()["items"]] == ["Post de Leila"]
    r = await api.get(
        f"{BASE}/search", params={"q": "Post de", "type": "posts"}, headers=amira.headers
    )
    assert [p["title"] for p in r.json()["posts"]["items"]] == ["Post de Leila"]

    # Showing the account again brings the posts back.
    await api.delete(f"{API}/hidden-accounts/{sami.nickname}", headers=amira.headers)
    assert set(await titles(api, amira)) == {"Post de Sami", "Post de Leila"}


async def test_a_posts_comments_and_answers_leave_a_hidden_account_out(api, session, signup):
    amira = await make_person(session, signup)
    sami = await make_person(session, signup)
    leila = await make_person(session, signup)
    pid = (await new_post(api, leila, "Un conseil ?", kind="question"))["id"]
    from_sami = (await reply(api, sami, pid, "Réponse de Sami")).json()
    from_leila = (await reply(api, leila, pid, "Réponse de Leila")).json()
    await reply(api, leila, pid, "Leila répond à Sami", parent_id=from_sami["id"])
    await reply(api, sami, pid, "Sami répond à Leila", parent_id=from_leila["id"])

    def bodies(page):
        out = []
        for c in page["items"]:
            out.append(c["body"])
            out += [r["body"] for r in c["replies"]]
        return out

    r = await api.get(f"{BASE}/posts/{pid}/comments", headers=amira.headers)
    assert sorted(bodies(r.json())) == [
        "Leila répond à Sami",
        "Réponse de Leila",
        "Réponse de Sami",
        "Sami répond à Leila",
    ]
    await hide(api, amira, sami.nickname)
    r = await api.get(f"{BASE}/posts/{pid}/comments", headers=amira.headers)
    assert bodies(r.json()) == ["Réponse de Leila"]  # Sami's words, and what hangs under his
    # An accepted answer by a hidden account is not pinned for her either.
    await api.put(
        f"{BASE}/posts/{pid}/accepted-answer",
        json={"comment_id": from_sami["id"]},
        headers=leila.headers,
    )
    r = await api.get(f"{BASE}/posts/{pid}/comments", headers=amira.headers)
    assert bodies(r.json()) == ["Réponse de Leila"]
    # Everyone else still reads it all; so does the signed-out reader.
    for headers in (leila.headers, {}):
        r = await api.get(f"{BASE}/posts/{pid}/comments", headers=headers)
        assert "Réponse de Sami" in bodies(r.json())
    assert (
        await session.scalar(select(Comment.status).where(Comment.id == uuid.UUID(from_sami["id"])))
        == "visible"
    )


async def test_questions_under_a_product_leave_a_hidden_account_out(
    api, session, signup, verified_stores
):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    veste = await make_product(session, shop.profile.id, shop.user_id, name="Veste en jean")
    amira_headers, _ = await buyer(session, signup)
    sami_headers, sami_id = await buyer(session, signup)
    leila_headers, _ = await buyer(session, signup)
    sami_nick = (await session.get(User, sami_id)).nickname
    await product_say(api, sami_headers, veste, "Question de Sami", kind="question")
    await product_say(api, leila_headers, veste, "Question de Leila", kind="question")

    async def questions(headers):
        r = await api.get(f"{BASE}/market/products/{veste.id}/comments", headers=headers)
        assert r.status_code == 200, r.text
        return sorted(c["body"] for c in r.json()["items"])

    assert await questions(amira_headers) == ["Question de Leila", "Question de Sami"]
    r = await api.post(
        f"{API}/hidden-accounts", json={"nickname": sami_nick}, headers=amira_headers
    )
    assert r.status_code == 200
    assert await questions(amira_headers) == ["Question de Leila"]
    assert await questions({}) == ["Question de Leila", "Question de Sami"]
    assert await questions(leila_headers) == ["Question de Leila", "Question de Sami"]


# ---------- what she is told ----------


async def test_she_is_not_told_of_what_a_hidden_account_writes(api, session, signup):
    amira = await make_person(session, signup)
    sami = await make_person(session, signup)
    leila = await make_person(session, signup)
    pid = (await new_post(api, amira, "Mon post"))["id"]
    mine = (await reply(api, amira, pid, "Mon commentaire")).json()
    await api.put(f"{BASE}/posts/{pid}/follow", headers=amira.headers)
    # Before: Sami's comment and reply tell her.
    await reply(api, sami, pid, "Avant le masquage")
    await reply(api, sami, pid, "Avant, en réponse", parent_id=mine["id"])
    assert "community.comment" in await kinds(session, amira.user_id)
    assert "community.reply" in await kinds(session, amira.user_id)

    await hide(api, amira, sami.nickname)
    await session.execute(
        update(Notification)
        .where(Notification.user_id == amira.user_id)
        .values(read_at=datetime.now(UTC))
    )
    await session.commit()
    before = await kinds(session, amira.user_id)
    await reply(api, sami, pid, "Après le masquage")
    await reply(api, sami, pid, "Après, en réponse", parent_id=mine["id"])
    await reply(api, sami, pid, f"Après, @{amira.nickname} je vous cite")
    assert await kinds(session, amira.user_id) == before  # nothing new, of any community kind
    # Someone she does not hide still tells her.
    await reply(api, leila, pid, "Leila écrit")
    after = await kinds(session, amira.user_id)
    assert len(after) == len(before) + 1 and after[-1] in {
        "community.comment",
        "community.followed_reply",
    }


async def test_a_store_is_not_told_of_a_question_from_an_account_it_hides(
    api, session, signup, verified_stores
):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    veste = await make_product(session, shop.profile.id, shop.user_id, name="Veste en jean")
    sami_headers, sami_id = await buyer(session, signup)
    leila_headers, _ = await buyer(session, signup)
    sami_nick = (await session.get(User, sami_id)).nickname
    r = await api.post(f"{API}/hidden-accounts", json={"nickname": sami_nick}, headers=shop.headers)
    assert r.status_code == 200
    await product_say(api, sami_headers, veste, "Question cachée", kind="question")
    assert "product.comment" not in await kinds(session, shop.user_id)
    await product_say(api, leila_headers, veste, "Question visible", kind="question")
    assert await kinds(session, shop.user_id) == ["product.comment"]


# ---------- what stays the same ----------


async def test_hiding_changes_nothing_but_what_she_reads(api, session, signup, verified_stores):
    """She hides the store she ordered from: her order, its page and its facts are unchanged."""
    from tests.db.conversations_world import make_talk, order_of

    talk = await make_talk(session, signup, verified_stores)
    order = await order_of(session, talk, "confirmed")
    orders_before = (await api.get(f"{BASE}/me/orders", headers=talk.headers)).json()
    store_nick = (await session.get(User, talk.shop.user_id)).nickname
    r = await api.post(
        f"{API}/hidden-accounts", json={"nickname": store_nick}, headers=talk.headers
    )
    assert r.status_code == 200 and r.json()["name"] == "Chic Store"
    assert (await api.get(f"{BASE}/me/orders", headers=talk.headers)).json() == orders_before
    assert [o["reference"] for o in orders_before] == [order.reference]
    r = await api.get(f"{BASE}/public/stores/{talk.shop.details.slug}")
    assert r.status_code == 200, r.text
