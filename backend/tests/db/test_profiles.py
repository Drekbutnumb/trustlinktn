"""The buyer profile (ACC-1): the public profile by nickname, its three lists (posts, reviews,
communities), my own profile with its bio guard, tint, governorate and two switches.

Hard rules under test: a profile is reached by its nickname only (no list, no search, no
suggestion of people); an unknown, suspended or deleted account is a plain 404; a store's nickname
answers with its page; the public profile never carries orders, parcels, disputes, a phone, an
e-mail or a full name; the two numbers she may show are off at the start; a label word or a phone
number is refused in the line about herself."""

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.main import app
from app.models.commerce import StoreRating
from app.models.community import Comment, Community, CommunityFollow, Post
from app.models.system import Setting
from app.models.users import User
from tests.db.market_world import API, buyer
from tests.db.profiles_world import (
    ME,
    PUBLIC,
    World,
    code,
    deliver,
    make_world,
    place,
    public,
)


@pytest.fixture
async def w(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


PUBLIC_KEYS = {
    "kind",
    "nickname",
    "bio",
    "tint_code",
    "member_since",
    "confirmed",
    "counts",
    "useful_received",
    "shown",
    "viewer",
    "record",
    "order",
    "watermark",
}


async def community(session, slug: str, name: str | None = None, **fields) -> Community:
    c = Community(slug=slug, name=name or slug.title(), **fields)
    session.add(c)
    await session.commit()
    return c


async def post(session, author: uuid.UUID, c: Community, title: str = "Un avis", **fields) -> Post:
    p = Post(community_id=c.id, author_user_id=author, kind="discussion", title=title, **fields)
    session.add(p)
    await session.commit()
    return p


async def comment(session, p: Post, author: uuid.UUID, **fields) -> Comment:
    c = Comment(post_id=p.id, author_user_id=author, body="Merci pour le conseil.", **fields)
    session.add(c)
    await session.commit()
    return c


async def rate(session, w: World, order, **fields) -> StoreRating:
    values = {
        "profile_id": w.shop.profile.id,
        "rater_user_id": w.buyer_id,
        "proof_type": "order",
        "order_id": order.id,
        "matches_photos": 5,
        "delivery_time": 4,
        "communication": 5,
        "packaging": 4,
        "comment": "Robe conforme, emballage soigné.",
        "status": "published",
        **fields,
    }
    r = StoreRating(**values)
    session.add(r)
    await session.commit()
    return r


async def patch(api, headers, **body):
    return await api.patch(f"{ME}/profile", json=body, headers=headers)


async def set_user(session, user_id, **values):
    await session.execute(update(User).where(User.id == user_id).values(**values))
    await session.commit()


# ---------- reaching a profile ----------


async def test_an_unknown_nickname_is_a_404(api):
    r = await public(api, "nobody.here")
    assert r.status_code == 404 and code(r) == "profile_not_found"


async def test_suspended_and_deleted_accounts_are_the_same_404_as_an_unknown_one(api, session, w):
    unknown = await public(api, "nobody.here")
    for status in ("suspended", "deleted"):
        await set_user(session, w.buyer_id, status=status)
        r = await public(api, w.nickname)
        assert r.status_code == 404 and code(r) == "profile_not_found"
        assert r.json() == unknown.json()
        for tail in ("posts", "reviews", "communities"):
            assert (await api.get(f"{PUBLIC}/{w.nickname}/{tail}")).status_code == 404
    await set_user(session, w.buyer_id, status="active")
    assert (await public(api, w.nickname)).status_code == 200


async def test_the_nickname_is_read_in_any_case_and_a_badly_shaped_one_is_a_404(api, w):
    assert (await public(api, w.nickname.upper())).json()["nickname"] == w.nickname
    for bad in ("a", "has space", "x" * 25, "Ünï", "a;b", "a%00b"):
        r = await public(api, bad)
        assert r.status_code == 404 and code(r) == "profile_not_found", bad


async def test_there_is_no_list_search_or_suggestion_of_people(api, w):
    for url in (PUBLIC, f"{PUBLIC}/", f"{PUBLIC}?q={w.nickname}", f"{API}/profiles"):
        assert (await api.get(url)).status_code in (404, 405), url
    paths = app.openapi()["paths"]
    mine = {p: ops for p, ops in paths.items() if "/public/profiles" in p}
    assert mine, "the profile routes are part of the API"
    for path, ops in mine.items():
        assert "{nickname}" in path, path  # always one person, by name
        for op in ops.values():
            names = {p["name"] for p in op.get("parameters", [])}
            assert not names & {"q", "query", "search", "name", "offset"}, path


# ---------- what the public sees ----------


async def test_the_public_profile_of_a_new_buyer(api, w):
    body = (await public(api, w.nickname)).json()
    assert set(body) == PUBLIC_KEYS
    assert body["kind"] == "buyer" and body["nickname"] == w.nickname
    assert body["bio"] is None and body["tint_code"] is None
    assert body["confirmed"] == {"phone": True, "email": False}
    assert body["counts"] == {"posts": 0, "reviews": 0, "communities": 0}
    assert body["useful_received"] == 0
    assert body["shown"] == {"finished_orders": None, "governorate": None}
    assert body["viewer"] == {"signed_in": False, "is_self": False, "record_visible": False}
    assert body["record"] is None and body["order"] is None and body["watermark"] is None


async def test_the_email_is_confirmed_only_when_it_was(api, session, w):
    await set_user(session, w.buyer_id, email_verified_at=datetime.now(UTC))
    assert (await public(api, w.nickname)).json()["confirmed"] == {"phone": True, "email": True}


async def test_member_since_is_the_month_the_account_was_made(api, session, w):
    await set_user(session, w.buyer_id, created_at=datetime(2025, 3, 14, 10, 0, tzinfo=UTC))
    assert (await public(api, w.nickname)).json()["member_since"] == "2025-03"
    # Tunis time: the first minutes of a month in UTC are already that month in Tunisia (UTC+1).
    await set_user(session, w.buyer_id, created_at=datetime(2025, 4, 30, 23, 30, tzinfo=UTC))
    assert (await public(api, w.nickname)).json()["member_since"] == "2025-05"


async def test_the_public_profile_carries_no_order_phone_email_or_name(api, session, w):
    order = await place(session, w, "confirmed")
    await deliver(session, order)
    await post(session, w.buyer_id, await community(session, "mode"))
    raw = (await public(api, w.nickname)).text
    for secret in (
        str(order.id),
        order.reference,
        "Test Member",  # the full name of the sign-up form
        "@example.test",  # her e-mail
        "Robe lin",  # what she bought
        "Ariana",  # where it went
        "Jasmins",  # the delivery address
        "+216",  # a phone number
    ):
        assert secret not in raw, secret
    assert set(json.loads(raw)) == PUBLIC_KEYS  # nothing more than the contract


async def test_the_viewer_flags(api, session, signup, w):
    me = (await public(api, w.nickname, w.buyer_headers)).json()["viewer"]
    assert me == {"signed_in": True, "is_self": True, "record_visible": False}
    other_headers, _ = await buyer(session, signup)
    seen = (await public(api, w.nickname, other_headers)).json()["viewer"]
    assert seen == {"signed_in": True, "is_self": False, "record_visible": False}


async def test_a_bad_token_is_a_401_not_a_silent_public_view(api, w):
    r = await public(api, w.nickname, {"Authorization": "Bearer nope"})
    assert r.status_code == 401


# ---------- a store's nickname is its page ----------


async def test_a_verified_stores_nickname_answers_with_its_page_only(api, session, w):
    shop_nick = (await session.get_one(User, w.shop.user_id)).nickname
    r = await public(api, shop_nick)
    assert r.status_code == 200
    assert r.json() == {"kind": "store", "nickname": shop_nick, "slug": w.shop.details.slug}
    for tail in ("posts", "reviews", "communities"):  # its posts and reviews are on its page
        assert (await api.get(f"{PUBLIC}/{shop_nick}/{tail}")).status_code == 404


async def test_an_account_without_a_verified_store_is_a_buyer_profile(api, session, signup, w):
    """A store account before its verification has a buyer's rights only (hard rule)."""
    _, user_id = await signup("22333444")
    await set_user(session, uuid.UUID(user_id), account_type="store")
    nick = (await session.get_one(User, uuid.UUID(user_id))).nickname
    body = (await public(api, nick)).json()
    assert body["kind"] == "buyer" and body["nickname"] == nick


# ---------- her posts ----------


async def test_her_posts_are_the_visible_ones_written_as_herself(api, session, signup, w):
    c = await community(session, "mode", "Mode")
    _, other_id = await buyer(session, signup)
    mine = [await post(session, w.buyer_id, c, f"Mon avis {i}") for i in range(3)]
    await post(session, w.buyer_id, c, "Masqué", status="hidden")
    await post(session, w.buyer_id, c, "Retiré", status="removed")
    await post(session, w.buyer_id, c, "Comme boutique", store_profile_id=w.shop.profile.id)
    await post(session, uuid.UUID(str(other_id)), c, "Pas à elle")
    archived = await community(session, "vieux", "Vieux", archived_at=datetime.now(UTC))
    await post(session, w.buyer_id, archived, "Dans une communauté fermée")

    r = await api.get(f"{PUBLIC}/{w.nickname}/posts")
    assert r.status_code == 200, r.text
    titles = [p["title"] for p in r.json()["items"]]
    assert titles == ["Mon avis 2", "Mon avis 1", "Mon avis 0"]  # newest first, nothing else
    assert {p["id"] for p in r.json()["items"]} == {str(p.id) for p in mine}
    assert (await public(api, w.nickname)).json()["counts"]["posts"] == 3


async def test_her_posts_page_with_a_cursor_and_no_repeat(api, session, w):
    c = await community(session, "mode")
    for i in range(5):
        await post(session, w.buyer_id, c, f"Post {i}")
    first = (await api.get(f"{PUBLIC}/{w.nickname}/posts", params={"limit": 2})).json()
    assert len(first["items"]) == 2 and first["next_cursor"]
    second = (
        await api.get(
            f"{PUBLIC}/{w.nickname}/posts", params={"limit": 2, "cursor": first["next_cursor"]}
        )
    ).json()
    third = (
        await api.get(
            f"{PUBLIC}/{w.nickname}/posts", params={"limit": 2, "cursor": second["next_cursor"]}
        )
    ).json()
    ids = [p["id"] for page in (first, second, third) for p in page["items"]]
    assert len(ids) == 5 == len(set(ids)) and third["next_cursor"] is None
    r = await api.get(f"{PUBLIC}/{w.nickname}/posts", params={"cursor": "garbage"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_a_shared_dispute_is_never_on_a_profile(api, session, signup, verified_stores):
    from tests.db.test_community_shared_disputes import BUYER, share
    from tests.db.test_community_shared_disputes import world as dispute_world

    d = await dispute_world(api, signup, session, verified_stores)
    r = await share(api, d.h["buyer"], d.case, body="Voilà ce qui s'est passé pour moi.")
    assert r.status_code == 201, r.text
    from tests.signup_flow import nickname_for

    nick = nickname_for(BUYER)
    assert (await api.get(f"{PUBLIC}/{nick}/posts")).json()["items"] == []
    assert (await public(api, nick)).json()["counts"]["posts"] == 0


# ---------- useful received ----------


async def test_useful_received_counts_visible_posts_and_comments_of_hers(api, session, signup, w):
    c = await community(session, "mode")
    _, other_id = await buyer(session, signup)
    other = uuid.UUID(str(other_id))
    await post(session, w.buyer_id, c, "A", helpful_count=3)
    await post(session, w.buyer_id, c, "B hidden", helpful_count=20, status="hidden")
    await post(
        session, w.buyer_id, c, "C store", helpful_count=7, store_profile_id=w.shop.profile.id
    )
    theirs = await post(session, other, c, "D")
    await comment(session, theirs, w.buyer_id, helpful_count=4)
    await comment(session, theirs, w.buyer_id, helpful_count=9, status="removed")
    await comment(session, theirs, other, helpful_count=50)
    assert (await public(api, w.nickname)).json()["useful_received"] == 3 + 4


# ---------- her reviews ----------


async def test_her_reviews_are_the_published_ones_each_a_verified_purchase(api, session, signup, w):
    o1 = await deliver(session, await place(session, w, "confirmed"))
    o2 = await deliver(session, await place(session, w, "confirmed"), shown=False)
    o3 = await deliver(session, await place(session, w, "confirmed"))
    o4 = await deliver(session, await place(session, w, "confirmed"))
    await rate(session, w, o1, store_reply="Merci beaucoup !")
    await rate(session, w, o2, comment="Un peu en retard.")
    await rate(session, w, o3, status="pending")
    await rate(session, w, o4, status="rejected")

    r = await api.get(f"{PUBLIC}/{w.nickname}/reviews")
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert len(items) == 2 and r.json()["next_cursor"] is None
    first = next(i for i in items if i["store_reply"])
    assert first["store"] == {"name": "Chic Store", "slug": "chic-store"}
    assert first["criteria"] == {
        "matches_photos": 5,
        "delivery_time": 4,
        "communication": 5,
        "packaging": 4,
    }
    assert first["stars"] == 4.5
    assert (
        first["verified_purchase"] is True and first["text"] == "Robe conforme, emballage soigné."
    )
    assert first["text_hidden"] is False and first["store_reply_hidden"] is False
    assert first["as_pictured"] is True  # both sides answered: shown
    hidden_fact = next(i for i in items if not i["store_reply"])
    assert hidden_fact["as_pictured"] is None  # the buyer's answer waits for the store's
    assert (await public(api, w.nickname)).json()["counts"]["reviews"] == 2


async def test_a_review_with_a_label_word_keeps_its_scores_and_hides_its_text(api, session, w):
    order = await deliver(session, await place(session, w, "confirmed"))
    await rate(
        session, w, order, comment="Ce vendeur est un scammer", store_reply="Nous contestons"
    )
    [item] = (await api.get(f"{PUBLIC}/{w.nickname}/reviews")).json()["items"]
    assert item["text"] is None and item["text_hidden"] is True
    assert item["criteria"]["matches_photos"] == 5
    assert item["store_reply"] == "Nous contestons"


async def test_her_reviews_page_and_never_show_another_buyers(api, session, signup, w):
    for i in range(3):
        order = await deliver(session, await place(session, w, "confirmed"))
        await rate(
            session, w, order, created_at=datetime.now(UTC) - timedelta(days=i), comment=f"Avis {i}"
        )
    other = World(w.shop, *(await buyer(session, signup)), "x", w.product)
    other_order = await deliver(session, await place(session, other, "confirmed"))
    await rate(session, other, other_order, comment="Pas à elle")
    first = (await api.get(f"{PUBLIC}/{w.nickname}/reviews", params={"limit": 2})).json()
    assert [i["text"] for i in first["items"]] == ["Avis 0", "Avis 1"] and first["next_cursor"]
    rest = (
        await api.get(
            f"{PUBLIC}/{w.nickname}/reviews", params={"limit": 2, "cursor": first["next_cursor"]}
        )
    ).json()
    assert [i["text"] for i in rest["items"]] == ["Avis 2"] and rest["next_cursor"] is None


# ---------- her communities ----------


async def test_her_communities_are_the_live_ones_she_joined_by_name(api, session, w):
    names = {"zeta": "Zeta", "alpha": "Alpha", "mid": "Milieu"}
    rows = {slug: await community(session, slug, name) for slug, name in names.items()}
    archived = await community(session, "closed", "Ancienne", archived_at=datetime.now(UTC))
    await community(session, "not-joined", "Autre")
    for c in (*rows.values(), archived):
        session.add(CommunityFollow(user_id=w.buyer_id, community_id=c.id))
    await session.commit()
    r = await api.get(f"{PUBLIC}/{w.nickname}/communities")
    assert r.status_code == 200, r.text
    assert [c["name"] for c in r.json()["items"]] == ["Alpha", "Milieu", "Zeta"]
    assert (await public(api, w.nickname)).json()["counts"]["communities"] == 3
    page = (await api.get(f"{PUBLIC}/{w.nickname}/communities", params={"limit": 2})).json()
    assert len(page["items"]) == 2 and page["next_cursor"]
    last = (
        await api.get(
            f"{PUBLIC}/{w.nickname}/communities",
            params={"limit": 2, "cursor": page["next_cursor"]},
        )
    ).json()
    assert [c["name"] for c in last["items"]] == ["Zeta"] and last["next_cursor"] is None


# ---------- the two switches ----------


async def test_the_two_numbers_are_off_until_she_turns_them_on(api, session, w):
    await deliver(session, await place(session, w, "confirmed"))
    await deliver(session, await place(session, w, "confirmed"))
    await deliver(session, await place(session, w, "confirmed"), shown=False)  # not finished
    shown = (await public(api, w.nickname)).json()["shown"]
    assert shown == {"finished_orders": None, "governorate": None}

    r = await patch(
        api, w.buyer_headers, governorate_code="sfax", switches={"show_finished_orders": True}
    )
    assert r.status_code == 200, r.text
    shown = (await public(api, w.nickname)).json()["shown"]
    assert shown["finished_orders"] == 2  # that number only
    assert shown["governorate"] is None  # its own switch is still off

    await patch(api, w.buyer_headers, switches={"show_governorate": True})
    shown = (await public(api, w.nickname)).json()["shown"]
    assert shown["governorate"]["code"] == "sfax"
    assert set(shown["governorate"]["name"]) == {"fr", "ar", "en"}

    await patch(api, w.buyer_headers, switches={"show_finished_orders": False})
    shown = (await public(api, w.nickname)).json()["shown"]
    assert shown["finished_orders"] is None and shown["governorate"]["code"] == "sfax"
    await patch(api, w.buyer_headers, switches={"show_governorate": False})
    assert (await public(api, w.nickname)).json()["shown"] == {
        "finished_orders": None,
        "governorate": None,
    }


async def test_a_switch_on_without_a_governorate_shows_nothing(api, w):
    await patch(api, w.buyer_headers, switches={"show_governorate": True})
    assert (await public(api, w.nickname)).json()["shown"]["governorate"] is None


async def test_the_default_of_the_switches_is_a_setting_and_her_own_choice_wins(api, session, w):
    session.add(
        Setting(
            key="profile_switch_defaults",
            value={"show_finished_orders": True, "show_governorate": False},
        )
    )
    await session.commit()
    await deliver(session, await place(session, w, "confirmed"))
    assert (await public(api, w.nickname)).json()["shown"]["finished_orders"] == 1
    mine = (await api.get(f"{ME}/profile", headers=w.buyer_headers)).json()
    assert mine["switches"] == {"show_finished_orders": True, "show_governorate": False}
    await patch(api, w.buyer_headers, switches={"show_finished_orders": False})
    assert (await public(api, w.nickname)).json()["shown"]["finished_orders"] is None


# ---------- my profile ----------


async def test_my_profile_needs_an_account(api):
    assert (await api.get(f"{ME}/profile")).status_code == 401
    assert (await api.patch(f"{ME}/profile", json={"bio": "x"})).status_code == 401
    assert (await api.get(f"{ME}/record")).status_code == 401


async def test_my_profile_is_the_public_one_plus_my_switches(api, w):
    body = (await api.get(f"{ME}/profile", headers=w.buyer_headers)).json()
    public_body = (await public(api, w.nickname)).json()
    for key in ("nickname", "bio", "tint_code", "member_since", "confirmed", "counts", "shown"):
        assert body[key] == public_body[key]
    assert body["switches"] == {"show_finished_orders": False, "show_governorate": False}
    assert body["governorate"] is None and body["public_kind"] == "buyer"


async def test_a_store_owners_profile_says_its_nickname_opens_the_store(api, w):
    body = (await api.get(f"{ME}/profile", headers=w.shop.headers)).json()
    assert body["public_kind"] == "store"


async def test_the_line_about_herself_is_saved_cleaned_and_shown(api, w):
    r = await patch(api, w.buyer_headers, bio="  Je commande surtout\n de la   déco.  ")
    assert r.status_code == 200, r.text
    assert r.json()["bio"] == "Je commande surtout de la déco."
    assert (await public(api, w.nickname)).json()["bio"] == "Je commande surtout de la déco."


async def test_the_line_takes_120_characters_and_no_more(api, w):
    assert (await patch(api, w.buyer_headers, bio="é" * 120)).status_code == 200
    r = await patch(api, w.buyer_headers, bio="é" * 121)
    assert r.status_code == 422 and code(r) == "invalid_input"
    assert (await public(api, w.nickname)).json()["bio"] == "é" * 120  # unchanged


async def test_the_line_can_be_cleared(api, w):
    await patch(api, w.buyer_headers, bio="Une ligne")
    assert (await patch(api, w.buyer_headers, bio=None)).json()["bio"] is None
    await patch(api, w.buyer_headers, bio="Une ligne")
    assert (await patch(api, w.buyer_headers, bio="   ")).json()["bio"] is None


async def test_a_phone_number_is_refused_in_the_line(api, w):
    for text in ("Appelez-moi au 22 123 456", "whatsapp +216 98 765 432", "tel 22123456"):
        r = await patch(api, w.buyer_headers, bio=text)
        assert r.status_code == 422, text
        err = r.json()["error"]
        assert err["code"] == "phone_number_not_allowed" and err["field"] == "bio"
        assert err["spans"], text
    assert (await public(api, w.nickname)).json()["bio"] is None


async def test_a_label_word_is_refused_in_the_line_even_in_warn_mode(api, session, w):
    r = await patch(api, w.buyer_headers, bio="Je dénonce les scammers de la région")
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "accusation_not_allowed" and err["field"] == "bio"
    assert err["suggest"] == "file_claim" and err["spans"]
    # The community setting that only warns does not make a profile line a place for labels.
    session.add(Setting(key="community_label_words_action", value="warn"))
    await session.commit()
    r = await patch(api, w.buyer_headers, bio="Je dénonce les scammers de la région")
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert (await public(api, w.nickname)).json()["bio"] is None


async def test_an_ordinary_line_with_digits_and_a_year_goes_through(api, w):
    r = await patch(api, w.buyer_headers, bio="Membre depuis 2019, 3 enfants, taille 42.")
    assert r.status_code == 200, r.text


async def test_the_tint_is_one_of_the_six(api, w):
    for tint in ("sable", "terracotta", "olive", "ocean", "prune", "ardoise"):
        r = await patch(api, w.buyer_headers, tint_code=tint)
        assert r.status_code == 200 and r.json()["tint_code"] == tint
    assert (await public(api, w.nickname)).json()["tint_code"] == "ardoise"
    r = await patch(api, w.buyer_headers, tint_code="fuchsia")
    assert r.status_code == 422 and code(r) == "invalid_tint"
    assert (await patch(api, w.buyer_headers, tint_code=None)).json()["tint_code"] is None


async def test_the_governorate_is_a_known_one(api, w):
    r = await patch(api, w.buyer_headers, governorate_code="sfax")
    assert r.status_code == 200 and r.json()["governorate"]["code"] == "sfax"
    r = await patch(api, w.buyer_headers, governorate_code="atlantis")
    assert r.status_code == 422 and code(r) == "invalid_governorate"
    assert (await api.get(f"{ME}/profile", headers=w.buyer_headers)).json()["governorate"][
        "code"
    ] == "sfax"
    assert (await patch(api, w.buyer_headers, governorate_code=None)).json()["governorate"] is None


async def test_a_patch_changes_only_what_it_sends(api, w):
    await patch(
        api,
        w.buyer_headers,
        bio="Une ligne",
        tint_code="olive",
        governorate_code="tunis",
        switches={"show_finished_orders": True, "show_governorate": True},
    )
    r = await patch(api, w.buyer_headers, switches={"show_governorate": False})
    body = r.json()
    assert body["bio"] == "Une ligne" and body["tint_code"] == "olive"
    assert body["switches"] == {"show_finished_orders": True, "show_governorate": False}
    assert body["governorate"]["code"] == "tunis"
    r = await patch(api, w.buyer_headers)  # nothing to change
    assert r.status_code == 200 and r.json()["bio"] == "Une ligne"


async def test_my_own_preferences_are_left_alone(api, session, w):
    """The switches live next to the other preferences: saving one does not touch the others."""
    await api.patch(
        f"{ME}", json={"preferences": {"personalization": False}}, headers=w.buyer_headers
    )
    await patch(api, w.buyer_headers, switches={"show_governorate": True})
    me = (await api.get(f"{ME}", headers=w.buyer_headers)).json()
    assert me["preferences"]["personalization"] is False
    prefs = (await session.get_one(User, w.buyer_id, populate_existing=True)).preferences
    assert prefs["profile"]["show_governorate"] is True and prefs["personalization"] is False


async def test_a_suspended_account_reads_its_profile_but_cannot_change_it(api, session, w):
    await set_user(session, w.buyer_id, status="suspended")
    assert (await api.get(f"{ME}/profile", headers=w.buyer_headers)).status_code == 200
    r = await patch(api, w.buyer_headers, bio="Une ligne")
    assert r.status_code == 403 and code(r) == "account_inactive"


async def test_a_tint_or_governorate_that_was_switched_off_is_refused(api, session, w):
    from app.models.stores import Governorate, StoreTint

    await session.execute(update(StoreTint).where(StoreTint.code == "prune").values(active=False))
    await session.execute(
        update(Governorate).where(Governorate.code == "sfax").values(active=False)
    )
    await session.commit()
    try:
        r = await patch(api, w.buyer_headers, tint_code="prune")
        assert r.status_code == 422 and code(r) == "invalid_tint"
        r = await patch(api, w.buyer_headers, governorate_code="sfax")
        assert r.status_code == 422 and code(r) == "invalid_governorate"
    finally:
        # lookup tables are not truncated between tests: switch them back on for the others
        await session.execute(
            update(StoreTint).where(StoreTint.code == "prune").values(active=True)
        )
        await session.execute(
            update(Governorate).where(Governorate.code == "sfax").values(active=True)
        )
        await session.commit()
