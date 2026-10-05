"""A store's ready replies (MSG-5): the defaults a new store starts with (in the owner's language),
add / change / remove (soft), the limit, the label-word rule, who may touch them, and the list that
comes with a conversation on the store's side. The variables `{pseudo}`, `{commande}` and `{jour}`
stay raw: the page fills them in."""

import uuid

import pytest
from sqlalchemy import select, update

from app.models.messaging import ReadyReply
from app.models.users import User
from app.services.conversations.ready_replies import default_replies
from tests.db.conversations_world import (
    API,
    code,
    make_talk,
    open_conversation,
    read_conversation,
    say,
    set_settings,
)
from tests.db.market_world import buyer, open_store

pytestmark = pytest.mark.integration
URL = f"{API}/me/store/ready-replies"


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


async def titles(api, headers) -> list[str]:
    r = await api.get(URL, headers=headers)
    assert r.status_code == 200, r.text
    return [i["title"] for i in r.json()["items"]]


async def language(session, user_id, lang: str) -> None:
    await session.execute(update(User).where(User.id == user_id).values(language=lang))
    await session.commit()


async def test_a_new_store_starts_with_the_defaults_in_its_owners_language(api, session, talk):
    await language(session, talk.shop.user_id, "fr")
    r = await api.get(URL, headers=talk.shop.headers)
    items = r.json()["items"]
    assert len(items) == len(default_replies()) == 4
    assert [i["title"] for i in items][:2] == ["Disponible", "Délai de livraison"]
    assert all(i["id"] and i["body"] for i in items)
    # the variables stay as written, for the page to fill
    joined = " ".join(i["body"] for i in items)
    assert "{pseudo}" in joined and "{commande}" in joined and "{jour}" in joined
    # the defaults are the store's own rows now: a second read does not add them again
    assert await titles(api, talk.shop.headers) == [i["title"] for i in items]
    rows = await session.scalars(
        select(ReadyReply).where(ReadyReply.profile_id == talk.shop.profile.id)
    )
    assert len(list(rows)) == 4


async def test_the_defaults_come_in_french_arabic_and_english(
    api, session, signup, verified_stores
):
    seen = {}
    for lang in ("ar", "en", "fr"):
        shop = await open_store(session, signup, verified_stores, name=f"Shop {lang}")
        await language(session, shop.user_id, lang)
        seen[lang] = (await titles(api, shop.headers))[0]
    assert seen == {"ar": "متوفر", "en": "Available", "fr": "Disponible"}


async def test_a_store_adds_changes_and_removes_its_replies(api, session, talk):
    await language(session, talk.shop.user_id, "fr")
    h = talk.shop.headers
    r = await api.post(
        URL, json={"title": "Retour", "body": "Bonjour {pseudo}, le retour est gratuit."}, headers=h
    )
    assert r.status_code == 201, r.text
    mine = r.json()
    assert mine["title"] == "Retour" and mine["body"] == "Bonjour {pseudo}, le retour est gratuit."
    assert (await titles(api, h))[-1] == "Retour" and len(
        await titles(api, h)
    ) == 5  # defaults kept
    # change one (a part, or both)
    r = await api.patch(f"{URL}/{mine['id']}", json={"title": "Retours"}, headers=h)
    assert r.status_code == 200 and r.json()["title"] == "Retours"
    assert r.json()["body"] == "Bonjour {pseudo}, le retour est gratuit."
    r = await api.patch(f"{URL}/{mine['id']}", json={"body": "Retour sous 7 jours."}, headers=h)
    assert r.json()["body"] == "Retour sous 7 jours."
    # remove: soft, it leaves the list
    r = await api.delete(f"{URL}/{mine['id']}", headers=h)
    assert r.status_code == 204
    assert "Retours" not in await titles(api, h)
    row = await session.get(ReadyReply, uuid.UUID(mine["id"]))
    assert row.removed_at is not None and row.body == "Retour sous 7 jours."
    r = await api.delete(f"{URL}/{mine['id']}", headers=h)
    assert r.status_code == 404
    r = await api.patch(f"{URL}/{mine['id']}", json={"title": "x"}, headers=h)
    assert r.status_code == 404
    # a store that removed them all has none: the defaults do not come back
    for item in (await api.get(URL, headers=h)).json()["items"]:
        assert (await api.delete(f"{URL}/{item['id']}", headers=h)).status_code == 204
    assert await titles(api, h) == []


async def test_replies_are_a_limited_list_without_label_words(api, session, talk):
    h = talk.shop.headers
    await set_settings(session, ready_replies_max=5)
    assert len(await titles(api, h)) == 4
    ok = await api.post(URL, json={"title": "Cinq", "body": "Un de plus."}, headers=h)
    assert ok.status_code == 201
    full = await api.post(URL, json={"title": "Six", "body": "Trop."}, headers=h)
    assert full.status_code == 409 and code(full) == "ready_replies_full"
    # a label word could never be sent: refused here too
    await set_settings(session, ready_replies_max=20)
    r = await api.post(
        URL, json={"title": "Mauvais", "body": "Cet acheteur est un scammer"}, headers=h
    )
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert r.json()["error"]["field"] == "body"
    r = await api.post(URL, json={"title": "   ", "body": "Texte"}, headers=h)
    assert r.status_code == 422 and code(r) == "invalid_ready_reply"
    r = await api.post(URL, json={"title": "", "body": "Texte"}, headers=h)
    assert r.status_code == 422  # the shape itself
    first = (await api.get(URL, headers=h)).json()["items"][0]
    r = await api.patch(f"{URL}/{first['id']}", json={"body": "Voleur et escroc"}, headers=h)
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"


async def test_only_a_verified_store_has_ready_replies_and_only_its_own(
    api, session, signup, talk, verified_stores
):
    buyer_headers, _ = await buyer(session, signup)
    for call in (
        lambda h: api.get(URL, headers=h),
        lambda h: api.post(URL, json={"title": "A", "body": "B"}, headers=h),
    ):
        r = await call(buyer_headers)
        assert r.status_code == 404 and code(r) == "no_store"
    assert (await api.get(URL)).status_code == 401
    # another store cannot read, change or remove mine
    first = (await api.get(URL, headers=talk.shop.headers)).json()["items"][0]
    other = await open_store(session, signup, verified_stores, name="Mode Sfax")
    assert first["id"] not in [
        i["id"] for i in (await api.get(URL, headers=other.headers)).json()["items"]
    ]
    r = await api.patch(f"{URL}/{first['id']}", json={"title": "Pris"}, headers=other.headers)
    assert r.status_code == 404
    assert (await api.delete(f"{URL}/{first['id']}", headers=other.headers)).status_code == 404
    assert (await api.get(URL, headers=talk.shop.headers)).json()["items"][0]["title"] == first[
        "title"
    ]


async def test_the_store_side_of_a_conversation_comes_with_the_replies(api, session, talk):
    await language(session, talk.shop.user_id, "fr")
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id), body="Bonjour")
    assert c["ready_replies"] is None  # the buyer has none
    mine = (await read_conversation(api, talk.shop.headers, c["id"]))["conversation"]
    assert [r["title"] for r in mine["ready_replies"]] == await titles(api, talk.shop.headers)
    reply = mine["ready_replies"][0]
    assert set(reply) == {"id", "title", "body"}
    # picking one is writing its text: the variables are the page's to fill, they go as typed
    sent = (await say(api, talk.shop.headers, c["id"], reply["body"])).json()
    assert sent["body"] == reply["body"] and "{pseudo}" in sent["body"]
