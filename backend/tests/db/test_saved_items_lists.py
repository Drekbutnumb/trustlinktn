"""A member's lists on the saved page (SAV-1): "Cadeaux", "Pour la maison". Private, at most
`saved_lists_max`, a thing is in one list or none, deleting a list loses nothing."""

import uuid

import pytest
from sqlalchemy import select

from app.models.saved import SavedDetail, SavedList
from app.models.system import Setting
from app.services.saved.lists import SavedListService, clean_name
from tests.db.market_world import API, code
from tests.db.saved_items_world import build, item, page, put, save_post, save_product

pytestmark = pytest.mark.integration
LISTS = f"{API}/me/saved/lists"


@pytest.fixture
async def w(session, signup, verified_stores):
    return await build(session, signup, verified_stores)


async def make(api, headers, name: str) -> dict:
    r = await api.post(LISTS, json={"name": name}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def mine(api, headers) -> dict:
    r = await api.get(LISTS, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- the routes ----------


async def test_make_and_read_lists_in_order(api, w):
    assert await mine(api, w.member) == {"lists": [], "max": 12}
    gifts = await make(api, w.member, "Cadeaux")
    home = await make(api, w.member, "Pour la maison")
    assert gifts["name"] == "Cadeaux" and gifts["count"] == 0 and home["sort"] > gifts["sort"]
    got = await mine(api, w.member)
    assert [x["name"] for x in got["lists"]] == ["Cadeaux", "Pour la maison"]
    assert (await page(api, w.member))["lists"] == got["lists"]  # the page carries them too


async def test_a_list_counts_what_is_in_it_whatever_the_kind(api, w):
    gifts = await make(api, w.member, "Cadeaux")
    await save_product(api, w.member, w.robe)
    await save_post(api, w.member, w.post)
    await save_product(api, w.member, w.jupe)
    for type_, ident in (("product", w.robe.id), ("post", w.post.id)):
        await put(api, w.member, type_, ident, list_id=gifts["id"])
    assert (await mine(api, w.member))["lists"][0]["count"] == 2
    inside = await page(api, w.member, list=gifts["id"])
    assert sorted(i["type"] for i in inside["items"]) == ["post", "product"]
    assert inside["counts"]["all"] == 3  # the tabs are over everything
    outside = await page(api, w.member, list="none")
    assert [i["key"] for i in outside["items"]] == [f"product:{w.jupe.id}"]
    assert len((await page(api, w.member, list="all"))["items"]) == 3


async def test_names_are_one_clean_line(api, w):
    got = await make(api, w.member, "   Pour   la   maison  ")
    assert got["name"] == "Pour la maison"
    for bad in ("", "   ", "x" * 41):
        r = await api.post(LISTS, json={"name": bad}, headers=w.member)
        assert r.status_code == 422, bad
    r = await api.post(LISTS, json={"name": "pour LA maison"}, headers=w.member)
    assert r.status_code == 409 and code(r) == "list_name_taken"  # any case
    # another member may use the same name
    assert (await make(api, w.other, "Pour la maison"))["name"] == "Pour la maison"


async def test_at_most_saved_lists_max(api, w, session):
    session.add(Setting(key="saved_lists_max", value=2))
    await session.commit()
    await make(api, w.member, "A")
    await make(api, w.member, "B")
    r = await api.post(LISTS, json={"name": "C"}, headers=w.member)
    assert r.status_code == 409 and code(r) == "too_many_lists"
    assert (await mine(api, w.member))["max"] == 2
    assert len((await mine(api, w.other))["lists"]) == 0  # the limit is per member
    assert (await make(api, w.other, "C"))["name"] == "C"


async def test_rename_and_move(api, w):
    a, b = await make(api, w.member, "A"), await make(api, w.member, "B")
    r = await api.patch(f"{LISTS}/{a['id']}", json={"name": " Été "}, headers=w.member)
    assert r.status_code == 200 and r.json()["name"] == "Été" and r.json()["count"] == 0
    r = await api.patch(f"{LISTS}/{a['id']}", json={"sort": 5}, headers=w.member)
    assert r.json()["name"] == "Été" and r.json()["sort"] == 5
    assert [x["name"] for x in (await mine(api, w.member))["lists"]] == ["B", "Été"]
    r = await api.patch(f"{LISTS}/{a['id']}", json={"name": "b"}, headers=w.member)
    assert r.status_code == 409 and code(r) == "list_name_taken"
    r = await api.patch(f"{LISTS}/{a['id']}", json={"name": "Été"}, headers=w.member)
    assert r.status_code == 200  # its own name again is no clash
    assert (
        await api.patch(f"{LISTS}/{b['id']}", json={"name": ""}, headers=w.member)
    ).status_code == 422


async def test_deleting_a_list_sends_its_things_back_to_none(api, w, session):
    gifts, home = await make(api, w.member, "Cadeaux"), await make(api, w.member, "Maison")
    await save_product(api, w.member, w.robe)
    await save_product(api, w.member, w.jupe)
    await put(api, w.member, "product", w.robe.id, list_id=gifts["id"], note="garde la note")
    await put(api, w.member, "product", w.jupe.id, list_id=home["id"])
    r = await api.delete(f"{LISTS}/{gifts['id']}", headers=w.member)
    assert r.status_code == 200 and r.json() == {"id": gifts["id"], "released": 1}
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["list_id"] is None and got["note"] == "garde la note"  # nothing is lost
    assert (await item(api, w.member, f"product:{w.jupe.id}"))["list_id"] == home["id"]
    assert [x["name"] for x in (await mine(api, w.member))["lists"]] == ["Maison"]
    # soft: the row stays with its removal date, and the name can be used again
    row = await session.get(SavedList, uuid.UUID(gifts["id"]))
    assert row.removed_at is not None
    assert (await make(api, w.member, "Cadeaux"))["name"] == "Cadeaux"
    gone = await api.get(LISTS, headers=w.member)
    assert (
        gifts["id"] not in str(gone.json())
        and (await page(api, w.member))["lists"][0]["count"] == 1
    )
    r = await api.get(f"{API}/me/saved/items", params={"list": gifts["id"]}, headers=w.member)
    assert r.status_code == 404 and code(r) == "list_not_found"
    r = await put(api, w.member, "product", w.robe.id, list_id=gifts["id"])
    assert r.status_code == 404 and code(r) == "list_not_found"


async def test_lists_are_private(api, w):
    gifts = await make(api, w.member, "Cadeaux")
    assert (await mine(api, w.other))["lists"] == []
    r = await api.patch(f"{LISTS}/{gifts['id']}", json={"name": "Mine"}, headers=w.other)
    assert r.status_code == 404 and code(r) == "list_not_found"
    r = await api.delete(f"{LISTS}/{gifts['id']}", headers=w.other)
    assert r.status_code == 404 and code(r) == "list_not_found"
    assert (await mine(api, w.member))["lists"][0]["name"] == "Cadeaux"
    r = await api.delete(f"{LISTS}/{uuid.uuid4()}", headers=w.member)
    assert r.status_code == 404
    assert (await api.get(LISTS)).status_code == 401


# ---------- the service ----------


def test_clean_name():
    assert clean_name("  a   b ") == "a b"
    assert clean_name("é" * 40) == "é" * 40
    for bad in ("", "  ", "x" * 41):
        with pytest.raises(Exception) as err:
            clean_name(bad)
        assert err.value.code == "invalid_name"


async def test_service_get_update_remove(session, w):
    from app.models.users import User

    user = await session.get(User, w.member_id)
    svc = SavedListService(session)
    row = await svc.create(user, "Cadeaux")
    assert (await svc.get(user, row.id)).name == "Cadeaux"
    assert [r.name for r in await svc.mine(user)] == ["Cadeaux"]
    await svc.update(user, row.id, name="Été", sort=3)
    assert (await svc.get(user, row.id)).sort == 3
    session.add(
        SavedDetail(user_id=user.id, target_type="product", target_id=w.robe.id, list_id=row.id)
    )
    await session.flush()
    assert await svc.remove(user, row.id) == 0  # nothing saved there (a row of no live save)
    detail = await session.scalar(select(SavedDetail))
    assert detail.list_id is None  # whatever points at it is released
    other = await session.get(User, w.other_id)
    with pytest.raises(Exception) as err:
        await svc.get(other, row.id)
    assert err.value.code == "list_not_found"
