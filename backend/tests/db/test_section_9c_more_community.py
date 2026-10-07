"""Section 9c, part D2: the subjects of the week filter the community feed (`GET /feed?subject=`).
A subject is a key of `GET /communities/subjects`; only the posts that carry it come back."""

import uuid

from sqlalchemy import update

from app.models.community import Post
from tests.db.test_community_week import (  # noqa: F401  (relaxed_limits is an autouse fixture)
    at,
    code,
    make_community,
    new_post,
    raw_post,
    relaxed_limits,
    set_setting,
    stamp,
    world,
)

API = "/api/v1"


async def feed(api, **params) -> list[dict]:
    r = await api.get(f"{API}/feed", params={"tab": "latest", **params})
    assert r.status_code == 200, r.text
    return r.json()["items"]


def titles(items: list[dict]) -> set[str]:
    return {i["title"] for i in items}


async def test_a_subject_of_the_week_keeps_only_its_posts(api, session, signup):
    w = await world(api, session, signup)
    size_posts = ("Les tailles taillent petit ?", "Quelles tailles pour une robe ?")
    for title in size_posts:
        await new_post(api, w.a, title)
    await new_post(api, w.b, "Retard de livraison depuis cinq jours")
    await new_post(api, w.a, "Encore en retard ce matin")
    await new_post(api, w.a, "Un conseil", body="Filmez le colis #astuces")
    await new_post(api, w.b, "Un autre conseil", body="Toujours #Astuces avant de payer")
    await new_post(api, w.a, "Bonjour tout le monde")  # no subject at all

    everything = await feed(api)
    assert len(everything) == 7
    assert titles(await feed(api, subject="sizes")) == set(size_posts)
    assert titles(await feed(api, subject="late_delivery")) == {
        "Retard de livraison depuis cinq jours",
        "Encore en retard ce matin",
    }
    # a hashtag subject is found by its key
    assert titles(await feed(api, subject="astuces")) == {"Un conseil", "Un autre conseil"}


async def test_it_works_on_every_tab_and_with_the_other_filters(api, session, signup):
    w = await world(api, session, signup)
    await make_community(api, w.admin, "livraison", "Livraison")
    await new_post(api, w.a, "Les tailles, encore", kind="question")
    await new_post(api, w.a, "Taille unique ?")
    await new_post(api, w.a, "Un retard de livraison", community="livraison")
    await new_post(api, w.a, "Encore un retard de livraison", community="livraison")
    for tab in ("hot", "latest", "top", "most_discussed", "unanswered"):
        got = await feed(api, tab=tab, subject="sizes")
        assert titles(got) <= {"Les tailles, encore", "Taille unique ?"}, tab
    assert titles(await feed(api, subject="sizes", kind="question")) == {"Les tailles, encore"}
    # inside one community: only that community's subject posts
    assert titles(await feed(api, subject="late_delivery", community="livraison")) == {
        "Un retard de livraison",
        "Encore un retard de livraison",
    }
    assert await feed(api, subject="late_delivery", community="fashion") == []


async def test_a_key_the_week_does_not_list_finds_nothing(api, session, signup):
    w = await world(api, session, signup)
    await new_post(api, w.a, "Taille unique ?")  # one post: not a subject (needs two)
    await new_post(api, w.a, "Un mot seul", body="#unique")
    await new_post(api, w.a, "Un autre", body="#unique")  # a hashtag: a subject now
    assert await feed(api, subject="sizes") == []  # a lone post makes no subject
    assert titles(await feed(api, subject="unique")) == {"Un mot seul", "Un autre"}
    for key in ("nope", "0612345678", "arnaqueur", "  "):
        got = await feed(api, subject=key)
        assert (got == []) if key.strip() else (len(got) == 3), key


async def test_what_the_rules_forbid_is_never_a_subject_to_filter_on(api, session, signup):
    """A phone number or a label word hidden in a hashtag is not a subject, so it cannot filter."""
    w = await world(api, session, signup)
    for tag in ("#arnaqueur", "#tel22123456"):
        for i in range(2):
            await raw_post(
                session, w.a_id, uuid.UUID(w.fashion), f"Avec un mot {i}", body=f"voir {tag}"
            )
    await session.commit()
    for key in ("arnaqueur", "tel22123456", "22123456"):
        assert await feed(api, subject=key) == []


async def test_old_posts_and_hidden_ones_are_not_in_the_week(api, session, signup):
    w = await world(api, session, signup)
    old = await new_post(api, w.a, "Les tailles, encore")
    fresh = await new_post(api, w.a, "Taille unique ?")
    third = await new_post(api, w.b, "Quelle taille choisir ?")
    await stamp(session, Post, old, at(10))
    # two fresh posts keep the subject alive; the old one is outside the week
    assert titles(await feed(api, subject="sizes")) == {fresh["title"], third["title"]}
    # a hidden post leaves the feed and the subject with it
    await session.execute(
        update(Post).where(Post.id == uuid.UUID(third["id"])).values(status="hidden")
    )
    await session.commit()
    assert await feed(api, subject="sizes") == []  # one post left: no longer a subject


async def test_the_window_is_a_setting(api, session, signup):
    w = await world(api, session, signup)
    first = await new_post(api, w.a, "Les tailles, encore")
    await new_post(api, w.a, "Taille unique ?")
    await stamp(session, Post, first, at(3))
    assert len(await feed(api, subject="sizes")) == 2
    await set_setting(session, "community_subject_feed_days", 1)
    assert await feed(api, subject="sizes") == []  # the subject needs two posts inside one day


async def test_the_cursor_follows_the_subject(api, session, signup):
    w = await world(api, session, signup)
    for n in range(4):
        await new_post(api, w.a, f"Quelle taille pour le modèle {n} ?")
    page = await api.get(f"{API}/feed", params={"tab": "latest", "subject": "sizes", "limit": 2})
    assert page.status_code == 200 and len(page.json()["items"]) == 2
    cursor = page.json()["next_cursor"]
    # the same subject: the next page; another subject (or none): the cursor is refused
    nxt = await api.get(
        f"{API}/feed", params={"tab": "latest", "subject": "sizes", "limit": 2, "cursor": cursor}
    )
    assert nxt.status_code == 200 and len(nxt.json()["items"]) == 2
    assert not titles(nxt.json()["items"]) & titles(page.json()["items"])
    bad = await api.get(f"{API}/feed", params={"tab": "latest", "limit": 2, "cursor": cursor})
    assert bad.status_code == 422 and code(bad) == "invalid_cursor"
