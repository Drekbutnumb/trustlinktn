"""The week of a community (COM-5): its numbers, the last visit, my communities' pulse, the
subjects of the week and "for you here"."""

import uuid
from contextlib import contextmanager
from datetime import UTC, datetime, time, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import event, select, update

from app.core.tz import TUNIS, tunis_today
from app.models.community import Comment, Community, CommunityFollow, Post
from app.models.images import Notification
from app.models.system import Setting
from app.models.users import User
from app.services.settings import drop_settings_cache
from tests.signup_flow import nickname_for

API = "/api/v1"
ADMIN, MOD, ANIM, A, B, C, V = (
    "22920001",
    "22920002",
    "22920003",
    "22920004",
    "22920005",
    "22920006",
    "22920007",
)


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    for key, value in {
        "community_posts_per_hour": 1000,
        "community_posts_per_day": 1000,
        "community_comments_per_hour": 1000,
        "community_comments_per_day": 1000,
        "community_new_account_limit_factor": 1.0,
        "community_subjects_cache_seconds": 0,  # tests change the posts between two calls
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


async def member(signup, session, phone: str, role: str | None = None):
    headers, uid = await signup(phone)
    values: dict = {"created_at": datetime.now(UTC) - timedelta(days=30)}
    if role:
        values["role_code"] = role
    await session.execute(update(User).where(User.id == uuid.UUID(uid)).values(**values))
    await session.commit()
    return headers, uuid.UUID(uid)


async def set_setting(session, key: str, value):
    row = await session.get(Setting, key)
    if row is None:
        session.add(Setting(key=key, value=value))
    else:
        row.value = value
    await session.commit()


def code(r) -> str:
    return r.json()["error"]["code"]


async def make_community(api, admin, slug: str, name: str | None = None) -> str:
    r = await api.post(
        f"{API}/communities", json={"slug": slug, "name": name or slug.title()}, headers=admin
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def new_post(api, headers, title, community="fashion", body="", **extra):
    payload = {"community": community, "title": title, "body": body, **extra}
    r = await api.post(f"{API}/posts", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def new_comment(api, headers, post, body="Une réponse.", **extra):
    r = await api.post(
        f"{API}/posts/{post['id']}/comments", json={"body": body, **extra}, headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()


def at(days_ago: int, hour: int = 12, minute: int = 0) -> datetime:
    """A moment of a Tunis day, `days_ago` days back (0 = today)."""
    day = tunis_today() - timedelta(days=days_ago)
    return datetime.combine(day, time(hour, minute), tzinfo=TUNIS)


def day(days_ago: int) -> str:
    return (tunis_today() - timedelta(days=days_ago)).isoformat()


async def stamp(session, model, row, when: datetime):
    await session.execute(
        update(model).where(model.id == uuid.UUID(row["id"])).values(created_at=when)
    )
    await session.commit()


async def follow(api, headers, slug: str):
    r = await api.put(f"{API}/communities/{slug}/follow", headers=headers)
    assert r.status_code == 200, r.text


async def follow_since(session, user_id, slug: str, when: datetime):
    community_id = await session.scalar(select(Community.id).where(Community.slug == slug))
    await session.execute(
        update(CommunityFollow)
        .where(CommunityFollow.user_id == user_id, CommunityFollow.community_id == community_id)
        .values(created_at=when)
    )
    await session.commit()


async def world(api, session, signup):
    w = SimpleNamespace()
    w.admin, w.admin_id = await member(signup, session, ADMIN, role="admin")
    w.mod, w.mod_id = await member(signup, session, MOD, role="moderator")
    w.a, w.a_id = await member(signup, session, A)
    w.b, w.b_id = await member(signup, session, B)
    w.c, w.c_id = await member(signup, session, C)
    w.v, w.v_id = await member(signup, session, V)
    w.fashion = await make_community(api, w.admin, "fashion", "Fashion")
    return w


# ---------- the week ----------


async def test_the_week_counts_the_last_seven_tunis_days(api, session, signup):
    w = await world(api, session, signup)
    today = await new_post(api, w.a, "Aujourd'hui")
    yesterday = await new_post(api, w.a, "Hier")
    three = await new_post(api, w.a, "Il y a trois jours")
    old = await new_post(api, w.a, "Il y a dix jours")
    just_in = await new_post(api, w.a, "Juste après minuit")  # 00:30 in Tunis: today
    just_out = await new_post(api, w.a, "Juste avant minuit")  # 23:59 in Tunis: yesterday
    hidden = await new_post(api, w.a, "Masquée")
    await new_post(api, w.a, "Une question sans réponse", kind="question")
    answered = await new_post(api, w.a, "Une question avec réponse", kind="question")
    for post, when in (
        (yesterday, at(1)),
        (three, at(3)),
        (old, at(10)),
        (just_in, at(0, 0, 30)),
        (just_out, at(1, 23, 59)),
        (answered, at(2)),
    ):
        await stamp(session, Post, post, when)
    await session.execute(
        update(Post).where(Post.id == uuid.UUID(hidden["id"])).values(status="hidden")
    )
    await session.commit()

    await new_comment(api, w.b, today)
    await new_comment(api, w.c, today)
    under_answered = await new_comment(api, w.b, answered)
    await stamp(session, Comment, under_answered, at(2))
    await new_comment(api, w.c, old)  # written today, under an old post: a reply of the week
    for headers in (w.b, w.c, w.v):
        await follow(api, headers, "fashion")
    await follow_since(session, w.b_id, "fashion", at(10))  # joined before the week

    r = await api.get(f"{API}/communities/fashion/week")
    assert r.status_code == 200, r.text
    week = r.json()
    assert [d["date"] for d in week["days"]] == [day(n) for n in range(6, -1, -1)]
    per_day = {d["date"]: (d["posts"], d["replies"]) for d in week["days"]}
    assert per_day[day(0)] == (3, 3)  # three posts, the replies of today incl. the old post's
    assert per_day[day(1)] == (2, 0)
    assert per_day[day(2)] == (1, 1)
    assert per_day[day(3)] == (1, 0)
    assert per_day[day(4)] == per_day[day(5)] == per_day[day(6)] == (0, 0)
    assert week["posts"] == 7 and week["replies"] == 4  # the old and the hidden posts are out
    assert week["new_members"] == 2  # b joined before the week
    assert week["questions"] == {"posted": 2, "answered": 1, "open": 1}
    assert week["since_last_visit"] is None  # signed out

    # The author is no member of it: nothing "since the last visit".
    r = await api.get(f"{API}/communities/fashion/week", headers=w.a)
    assert r.json()["since_last_visit"] is None
    assert (await api.get(f"{API}/communities/nope/week")).status_code == 404

    await api.put(f"{API}/communities/fashion/archived", json={}, headers=w.admin)
    assert (await api.get(f"{API}/communities/fashion/week")).status_code == 200  # still readable


async def test_since_last_visit_starts_at_the_last_visit_or_the_day_of_joining(
    api, session, signup
):
    w = await world(api, session, signup)
    await follow(api, w.v, "fashion")
    await follow_since(session, w.v_id, "fashion", at(5))
    before = await new_post(api, w.a, "Avant mon arrivée")
    recent = await new_post(api, w.a, "Récente")
    mine = await new_post(api, w.v, "La mienne")
    await stamp(session, Post, before, at(6))
    await stamp(session, Post, recent, at(2))
    await stamp(session, Post, mine, at(1))
    theirs = await new_comment(api, w.b, mine)
    await stamp(session, Comment, theirs, at(1))
    await new_comment(api, w.v, recent)  # my own reply: never new for me

    week = (await api.get(f"{API}/communities/fashion/week", headers=w.v)).json()
    assert week["since_last_visit"] == {"posts": 1, "replies": 1}  # not mine, not before I joined

    r = await api.post(f"{API}/communities/fashion/visit", headers=w.v)
    assert r.status_code == 200, r.text
    visit = r.json()
    assert visit["following"] is True and visit["last_visit_at"]
    # Never opened before: what is new counts from the day of joining.
    assert abs(datetime.fromisoformat(visit["new_since"]) - at(5)) < timedelta(seconds=2)
    week = (await api.get(f"{API}/communities/fashion/week", headers=w.v)).json()
    assert week["since_last_visit"] == {"posts": 0, "replies": 0}

    await new_post(api, w.a, "Nouvelle")
    await new_comment(api, w.b, recent, "Nouvelle réponse")
    week = (await api.get(f"{API}/communities/fashion/week", headers=w.v)).json()
    assert week["since_last_visit"] == {"posts": 1, "replies": 1}
    second = (await api.post(f"{API}/communities/fashion/visit", headers=w.v)).json()
    previous = datetime.fromisoformat(visit["last_visit_at"])
    assert datetime.fromisoformat(second["new_since"]) == previous

    # Not a member: nothing is kept.
    r = await api.post(f"{API}/communities/fashion/visit", headers=w.c)
    assert r.json() == {"following": False, "last_visit_at": None, "new_since": None}
    other = (await api.get(f"{API}/communities/fashion/week", headers=w.c)).json()
    assert other["since_last_visit"] is None
    assert (await api.post(f"{API}/communities/fashion/visit")).status_code == 401
    assert (await api.post(f"{API}/communities/nope/visit", headers=w.v)).status_code == 404


# ---------- my communities ----------


@contextmanager
def count_queries(engine):
    statements: list[str] = []

    def before(conn, cursor, statement, params, context, executemany):
        statements.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", before)
    try:
        yield statements
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", before)


async def test_my_communities_carry_the_news_and_the_pulse(api, session, signup, engine):
    w = await world(api, session, signup)
    await make_community(api, w.admin, "livraison", "Livraison")
    for slug in ("fashion", "livraison"):
        await follow(api, w.v, slug)
        await follow_since(session, w.v_id, slug, at(6))
    await new_post(api, w.a, "Une question", kind="question")  # today, unanswered
    elsewhere = await new_post(api, w.a, "Une autre", community="livraison")
    discussion = await new_post(api, w.a, "Une discussion")
    answered = await new_post(api, w.a, "Une question répondue", kind="question")
    mine = await new_post(api, w.v, "La mienne")
    await stamp(session, Post, elsewhere, at(3))
    for post in (discussion, answered, mine):
        await stamp(session, Post, post, at(1))
    await new_comment(api, w.b, answered, "Une réponse")

    r = await api.get(f"{API}/me/communities", headers=w.v)
    assert r.status_code == 200, r.text
    rows = {c["slug"]: c for c in r.json()}
    assert set(rows) == {"fashion", "livraison"}
    fashion, livraison = rows["fashion"], rows["livraison"]
    assert fashion["viewer"]["following"] is True and fashion["animateurs"] == []
    assert fashion["new_since_visit"] == 3  # the question, the discussion, the answered one
    assert fashion["unanswered"] == 1  # only the first question has no reply
    assert livraison["new_since_visit"] == 1 and livraison["unanswered"] == 0
    assert fashion["last_visit_at"] is None
    assert [d["date"] for d in fashion["pulse"]] == [day(n) for n in range(6, -1, -1)]
    assert [d["posts"] for d in fashion["pulse"]] == [0, 0, 0, 0, 0, 3, 1]  # yesterday, today
    assert [d["posts"] for d in livraison["pulse"]] == [0, 0, 0, 1, 0, 0, 0]

    await api.post(f"{API}/communities/fashion/visit", headers=w.v)
    rows = {c["slug"]: c for c in (await api.get(f"{API}/me/communities", headers=w.v)).json()}
    assert rows["fashion"]["new_since_visit"] == 0 and rows["fashion"]["last_visit_at"]
    assert rows["livraison"]["new_since_visit"] == 1
    assert (await api.get(f"{API}/me/communities")).status_code == 401

    # The same number of queries whatever the number of communities I follow.
    async def queries() -> int:
        session.expunge_all()
        drop_settings_cache(session)  # a request has its own session in production
        with count_queries(engine) as statements:
            r = await api.get(f"{API}/me/communities", headers=w.v)
        assert r.status_code == 200
        return len(statements)

    two = await queries()
    for slug in ("extra1", "extra2", "extra3"):
        await make_community(api, w.admin, slug)
        await follow(api, w.v, slug)
    assert await queries() == two


# ---------- subjects ----------


async def raw_post(session, author_id, community_id, title, body="", ai_facts=None):
    """A post written straight in the database (texts the rules would refuse today)."""
    session.add(
        Post(
            community_id=community_id,
            author_user_id=author_id,
            kind="discussion",
            title=title,
            body=body,
            ai_facts=ai_facts,
        )
    )
    await session.flush()


async def subjects(api, **params) -> dict[str, int]:
    r = await api.get(f"{API}/communities/subjects", params=params)
    assert r.status_code == 200, r.text
    return {s["key"]: s["posts"] for s in r.json()}


async def test_subjects_come_from_words_hashtags_and_ai_topics(
    api, session, signup, verified_stores
):
    w = await world(api, session, signup)
    handle = (await verified_stores.add(w.c_id)).current_handle  # a store's name
    nick = nickname_for(B)  # a member's name
    fashion_id = uuid.UUID(w.fashion)

    for title in ("Les tailles taillent petit ?", "Quelles tailles pour une robe ?"):
        await new_post(api, w.a, title)
    await new_post(api, w.b, "المقاس غير مناسب")  # Arabic: "the size", with its prefix
    await new_post(api, w.a, "Retard de livraison depuis cinq jours")
    await new_post(api, w.a, "Encore en retard ce matin")
    await new_post(api, w.a, "Un conseil", body="Filmez le colis #astuces")
    await new_post(api, w.b, "Un autre conseil", body="Toujours #Astuces avant de payer")
    await new_post(api, w.a, "Un mot seul", body="#unique")
    # What the rules refuse today, or a store / a member used as a "subject": never listed.
    for tag in (f"#{handle}", f"#{nick}", "#arnaqueur", "#22123456", "#tel22123456"):
        for i in range(2):
            await raw_post(session, w.a_id, fashion_id, f"Avec un mot {i}", body=f"voir {tag}")
    for topics in (["retour produit"], ["retour produit", "arnaque"]):
        await raw_post(session, w.a_id, fashion_id, "Sans mot", ai_facts={"topics": topics})
    await session.commit()

    found = await subjects(api)
    assert found == {"sizes": 3, "late_delivery": 2, "astuces": 2, "retour-produit": 2}
    shown = {s["key"]: s["label"] for s in (await api.get(f"{API}/communities/subjects")).json()}
    assert shown["sizes"] == "tailles" and shown["astuces"] == "astuces"
    assert shown["retour-produit"] == "retour produit"
    for banned in (handle.lower(), nick, "arnaqueur", "arnaque", "22123456", "unique"):
        assert banned not in str(found).lower()
    assert next(iter(found)) == "sizes"  # the most talked about first

    # Settings: how many subjects, how many posts they need.
    await set_setting(session, "community_subjects_max", 2)
    assert len(await subjects(api)) == 2
    await set_setting(session, "community_subjects_max", 8)
    await set_setting(session, "community_subjects_min_posts", 1)
    assert "unique" in await subjects(api)
    assert not {"arnaqueur", "22123456", nick} & set(await subjects(api))


async def test_subjects_can_be_scoped_to_a_community_and_a_period(api, session, signup):
    w = await world(api, session, signup)
    await make_community(api, w.admin, "livraison", "Livraison")
    old = await new_post(api, w.a, "Les tailles, encore")
    await new_post(api, w.a, "Taille unique ?")
    await new_post(api, w.a, "Un retard de livraison", community="livraison")
    await new_post(api, w.a, "Encore un retard de livraison", community="livraison")
    await stamp(session, Post, old, at(3))

    assert await subjects(api) == {"sizes": 2, "late_delivery": 2}
    assert await subjects(api, community="fashion") == {"sizes": 2}
    assert await subjects(api, community="livraison") == {"late_delivery": 2}
    assert await subjects(api, days=1) == {"late_delivery": 2}
    assert await subjects(api, community="fashion", days=1) == {}
    r = await api.get(f"{API}/communities/subjects", params={"community": "nope"})
    assert r.status_code == 404 and code(r) == "community_not_found"
    assert (await api.get(f"{API}/communities/subjects", params={"days": 0})).status_code == 422

    # Hidden posts say nothing; an archived community leaves the general list only.
    await session.execute(
        update(Post).where(Post.id == uuid.UUID(old["id"])).values(status="hidden")
    )
    await session.commit()
    assert await subjects(api, community="fashion") == {}
    await api.put(f"{API}/communities/livraison/archived", json={}, headers=w.admin)
    assert await subjects(api) == {}
    assert await subjects(api, community="livraison") == {"late_delivery": 2}


async def test_the_lexicon_is_a_setting(api, session, signup):
    w = await world(api, session, signup)
    await new_post(api, w.a, "Frigo en panne")
    await new_post(api, w.a, "Le frigo fait du bruit")
    assert await subjects(api) == {}
    await set_setting(
        session,
        "community_subject_lexicon",
        [{"key": "appliances", "label": "électroménager", "words": ["frigo", "lave-linge"]}],
    )
    assert await subjects(api) == {"appliances": 2}
    labels = [s["label"] for s in (await api.get(f"{API}/communities/subjects")).json()]
    assert labels == ["électroménager"]
    # An entry whose label is a label word is left out.
    await set_setting(
        session,
        "community_subject_lexicon",
        [{"key": "bad", "label": "arnaqueur", "words": ["frigo"]}],
    )
    assert await subjects(api) == {}


async def test_subjects_are_kept_for_a_while(api, session, signup, redis):
    w = await world(api, session, signup)
    await set_setting(session, "community_subjects_cache_seconds", 120)
    await new_post(api, w.a, "Les tailles taillent petit ?")
    await new_post(api, w.a, "Quelles tailles pour une robe ?")
    assert await subjects(api) == {"sizes": 2}
    await new_post(api, w.a, "Un retard de livraison")
    await new_post(api, w.a, "Encore un retard de livraison")
    assert await subjects(api) == {"sizes": 2}  # the same for everyone, kept
    assert await redis.keys("community:subjects:*")
    await set_setting(session, "community_subjects_cache_seconds", 0)
    assert await subjects(api) == {"sizes": 2, "late_delivery": 2}


# ---------- for you here ----------


async def test_for_you_groups_the_unread_notifications_by_post(api, session, signup):
    w = await world(api, session, signup)
    p1 = await new_post(api, w.a, "Où acheter ?")
    p2 = await new_post(api, w.a, "Quelle taille ?", kind="question")
    await new_comment(api, w.b, p1)
    await new_comment(api, w.c, p1)
    await new_comment(api, w.b, p1, "Encore moi")
    await new_comment(api, w.b, p2)
    await new_comment(api, w.a, p1, "Ma propre réponse")  # tells nobody new about my posts

    body = (await api.get(f"{API}/me/communities/for-you", headers=w.a)).json()
    assert "phone" not in str(body).lower()
    assert set(body) == {
        "answers_to_my_posts",
        "replies_to_my_comments",
        "accepted",
        "new_in_my_communities",
        "animated",
    }
    lines = body["answers_to_my_posts"]
    assert lines["count"] == 4
    assert {x["post"]["id"]: x["count"] for x in lines["posts"]} == {p1["id"]: 3, p2["id"]: 1}
    assert lines["posts"][0]["post"]["id"] == p2["id"]  # the newest one first
    assert lines["posts"][0]["post"]["community"]["slug"] == "fashion"
    assert body["replies_to_my_comments"] == {"count": 0, "posts": []}
    assert body["accepted"] == {"count": 0, "items": []}
    assert body["animated"] == []
    assert (await api.get(f"{API}/me/communities/for-you", headers=w.b)).json()[
        "answers_to_my_posts"
    ] == {"count": 0, "posts": []}
    assert (await api.get(f"{API}/me/communities/for-you")).status_code == 401

    # Capped lines, the count stays whole.
    await set_setting(session, "community_for_you_max_items", 1)
    capped = (await api.get(f"{API}/me/communities/for-you", headers=w.a)).json()
    assert capped["answers_to_my_posts"]["count"] == 4
    assert len(capped["answers_to_my_posts"]["posts"]) == 1

    # Once the bell is read, the lines are gone.
    await session.execute(
        update(Notification).where(Notification.user_id == w.a_id).values(read_at=datetime.now(UTC))
    )
    await session.commit()
    body = (await api.get(f"{API}/me/communities/for-you", headers=w.a)).json()
    assert body["answers_to_my_posts"] == {"count": 0, "posts": []}


async def test_for_you_has_replies_and_accepted_answers(api, session, signup):
    w = await world(api, session, signup)
    question = await new_post(api, w.c, "Que faire d'un colis abîmé ?", kind="question")
    mine = await new_comment(api, w.a, question, "Refusez-le à la livraison.")
    await new_comment(api, w.b, question, "Merci, c'est noté.", parent_id=mine["id"])
    accepted = await api.put(
        f"{API}/posts/{question['id']}/accepted-answer",
        json={"comment_id": mine["id"]},
        headers=w.c,
    )
    assert accepted.status_code == 200, accepted.text

    body = (await api.get(f"{API}/me/communities/for-you", headers=w.a)).json()
    assert body["replies_to_my_comments"]["count"] == 1
    assert body["replies_to_my_comments"]["posts"][0]["post"]["id"] == question["id"]
    assert body["accepted"]["count"] == 1
    item = body["accepted"]["items"][0]
    assert item["post"]["id"] == question["id"] and item["comment_id"] == mine["id"]
    assert body["answers_to_my_posts"]["count"] == 0
    # The asker: the answer and the reply under it; nothing accepted for them.
    asker = (await api.get(f"{API}/me/communities/for-you", headers=w.c)).json()
    assert asker["answers_to_my_posts"]["count"] == 2 and asker["accepted"]["count"] == 0


async def test_for_you_new_posts_and_questions_in_my_communities(api, session, signup):
    w = await world(api, session, signup)
    await make_community(api, w.admin, "livraison", "Livraison")
    await make_community(api, w.admin, "tailles", "Tailles")
    for slug in ("fashion", "livraison"):
        await follow(api, w.v, slug)
        await follow_since(session, w.v_id, slug, at(4))
    await new_post(api, w.a, "Une question", kind="question")
    await new_post(api, w.a, "Une réponse attendue", kind="question", community="livraison")
    await new_post(api, w.a, "Une discussion")
    await new_post(api, w.v, "Ma question", kind="question")
    await new_post(api, w.a, "Hors de mes communautés", community="tailles")
    answered = await new_post(api, w.a, "Déjà répondue", kind="question")
    await new_comment(api, w.b, answered, "Voilà")

    body = (await api.get(f"{API}/me/communities/for-you", headers=w.v)).json()
    news = body["new_in_my_communities"]
    assert news["posts"] == 4  # not mine, not in #tailles
    assert news["unanswered"] == 2  # not mine, not the answered one
    assert {c["community"]["slug"]: (c["posts"], c["unanswered"]) for c in news["communities"]} == {
        "fashion": (3, 1),
        "livraison": (1, 1),
    }
    assert news["communities"][0]["community"]["slug"] == "fashion"  # most new posts first

    await api.post(f"{API}/communities/fashion/visit", headers=w.v)
    await api.post(f"{API}/communities/livraison/visit", headers=w.v)
    news = (await api.get(f"{API}/me/communities/for-you", headers=w.v)).json()[
        "new_in_my_communities"
    ]
    assert news["posts"] == 0
    # The questions are still waiting for an answer.
    assert {c["community"]["slug"]: c["unanswered"] for c in news["communities"]} == {
        "fashion": 1,
        "livraison": 1,
    }
    # A member who follows nothing has nothing here.
    nothing = (await api.get(f"{API}/me/communities/for-you", headers=w.c)).json()
    assert nothing["new_in_my_communities"] == {"posts": 0, "unanswered": 0, "communities": []}


async def test_an_animateur_sees_how_much_is_waiting_for_a_look(api, session, signup):
    w = await world(api, session, signup)
    await make_community(api, w.admin, "livraison", "Livraison")
    anim, _ = await member(signup, session, ANIM)
    r = await api.post(
        f"{API}/admin/communities/{w.fashion}/animateurs",
        json={"nickname": nickname_for(ANIM)},
        headers=w.admin,
    )
    assert r.status_code == 201, r.text
    await set_setting(session, "community_reports_to_hide", 10)  # reports alone hide nothing here
    post = await new_post(api, w.a, "Une publication")
    other = await new_post(api, w.a, "Une autre")
    reply = await new_comment(api, w.c, post, "Une réponse")
    elsewhere = await new_post(api, w.a, "Ailleurs", community="livraison")
    for target_type, target_id, who in (
        ("post", post["id"], w.b),
        ("post", post["id"], w.c),  # the same post twice counts once
        ("comment", reply["id"], w.b),
        ("post", elsewhere["id"], w.b),  # another community: not theirs
    ):
        r = await api.post(
            f"{API}/content-reports",
            json={"target_type": target_type, "target_id": target_id, "reason": "spam"},
            headers=who,
        )
        assert r.status_code == 201, r.text
    # The animateur's own hide is not something "to look at" for them.
    hide = await api.post(
        f"{API}/posts/{other['id']}/animateur-hide", json={"reason_code": "spam"}, headers=anim
    )
    assert hide.status_code == 200, hide.text

    body = (await api.get(f"{API}/me/communities/for-you", headers=anim)).json()
    assert [(x["community"]["slug"], x["open_reports"]) for x in body["animated"]] == [
        ("fashion", 2)
    ]
    assert (await api.get(f"{API}/me/communities/for-you", headers=w.b)).json()["animated"] == []
    # What a moderator has decided no longer waits.
    r = await api.post(
        f"{API}/moderation/content/post/{post['id']}/decision",
        json={"action": "dismiss"},
        headers=w.mod,
    )
    assert r.status_code == 200, r.text
    body = (await api.get(f"{API}/me/communities/for-you", headers=anim)).json()
    assert [(x["community"]["slug"], x["open_reports"]) for x in body["animated"]] == [
        ("fashion", 1)
    ]
