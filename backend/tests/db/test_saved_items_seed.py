import pytest

from app.demo.seed import Seeder
from app.storage import create_s3_client

pytestmark = pytest.mark.integration
API = "/api/v1"
AMIRA, YOUSSEF = "22 510 101", "23 510 102"


async def test_amiras_saved_page(api, signup, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_emails=["extra.mod@exemple.tn"])
    await session.commit()
    amira, _ = await signup(AMIRA)
    r = await api.get(f"{API}/me/saved/items", params={"limit": 60}, headers=amira)
    assert r.status_code == 200, r.text
    out = r.json()
    by_type: dict[str, list[dict]] = {}
    for it in out["items"]:
        by_type.setdefault(it["type"], []).append(it)
    c = out["counts"]
    assert (c["product"], c["post"], c["store"], c["dispute"]) == (3, 2, 1, 1), c
    assert c["all"] == len(out["items"]) == 7 + c["search"]
    assert all(it["available"] for it in out["items"])

    robe = next(p for p in by_type["product"] if p["item"]["name"].startswith("Robe lin"))
    assert robe["changes"]["price_at_save"] == "99.000" and robe["changes"]["price_now"] == "89.000"
    assert robe["changes"]["dropped_by"] == "10.000" and robe["unseen"] is True
    assert robe["alert_price"] is True and robe["item"]["store"]["name"] == "Chic Store"
    montre = next(p for p in by_type["product"] if p["item"]["name"].startswith("Montre"))
    assert montre["changes"]["back_in_stock"] is True and montre["unseen"] is True
    assert montre["note"].startswith("Idée cadeau")
    plateau = next(p for p in by_type["product"] if p["item"]["name"].startswith("Plateau"))
    assert plateau["unseen"] is False and plateau["changes"]["dropped_by"] is None
    assert plateau["note"].startswith("Pour le salon")

    lists = {x["name"]: x for x in out["lists"]}
    assert set(lists) == {"Cadeaux", "Pour la maison"}
    assert lists["Cadeaux"]["count"] == 1 and lists["Pour la maison"]["count"] == 1
    assert montre["list_id"] == lists["Cadeaux"]["id"]
    assert plateau["list_id"] == lists["Pour la maison"]["id"]
    assert [i["key"] for i in (await _page(api, amira, list=lists["Cadeaux"]["id"]))] == [
        montre["key"]
    ]

    assert any(p["note"] for p in by_type["post"])
    [store] = by_type["store"]
    assert store["item"]["name"] == "Chic Store" and store["changes"]["new_products"] >= 3
    assert store["unseen"] is True
    [dispute] = by_type["dispute"]
    assert dispute["item"]["claimant"]["kind"] in ("buyer", "store")
    assert dispute["key"] == f"dispute:{dispute['item']['case_number']}"

    badge = (await api.get(f"{API}/me/counters", headers=amira)).json()["saved_unseen"]
    assert badge == c["unseen"] >= 3
    r = await api.post(f"{API}/me/saved/seen", json={}, headers=amira)
    assert r.json()["unseen"] == 0
    assert (await api.get(f"{API}/me/counters", headers=amira)).json()["saved_unseen"] == 0
    again = {i["key"]: i for i in await _page(api, amira)}
    assert again[robe["key"]]["changes"]["dropped_by"] == "10.000"

    youssef, _ = await signup(YOUSSEF)
    mine = (await api.get(f"{API}/me/saved/items", params={"limit": 60}, headers=youssef)).json()
    assert mine["lists"] == [] and not [i for i in mine["items"] if i["note"]]
    assert not {i["key"] for i in mine["items"]} & {i["key"] for i in again.values()}

    assert any(what.startswith("Step 28") for what, _ in seeder.cheat)


async def _page(api, headers, **params) -> list[dict]:
    r = await api.get(f"{API}/me/saved/items", params={"limit": 60, **params}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]
