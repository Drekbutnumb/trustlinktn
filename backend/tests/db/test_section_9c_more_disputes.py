"""Section 9c, part D: "Pour vous" on the public disputes feed (D1) and the rows of "Mes litiges"
that say who the claim is about (D3). Invented stores and people only."""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import update

from app.core.crypto import get_crypto
from app.models.claims import Claim, DisputeFollow
from app.models.commerce import Order
from app.models.community import Community, CommunityFollow, Reaction, StoreFollow
from app.models.identity import Identifier
from app.models.stores import StoreDetails
from app.services.identity.service import IdentityService
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store

NOW = datetime.now(UTC)
HOURS = {  # hours since each store's dispute was published
    "followed": 40,
    "ordered": 30,
    "saved": 50,
    "category": 20,
    "rest_new": 1,
    "rest_old": 60,
}


@dataclass
class World:
    reader: dict
    reader_id: uuid.UUID
    other: dict  # a signed-in reader with no follows at all
    claimant_id: uuid.UUID
    stores: dict[str, Shop]
    cases: dict[str, str]  # store key -> the case number of its dispute
    claims: dict[str, Claim]


async def dispute(
    session, claimant_id, identifier: Identifier, case: str | None, hours: int, **fields
) -> Claim:
    """A public dispute against a store, as the checks and a moderator leave it (a row written
    directly: the projection of the feed is what is under test)."""
    cluster = await IdentityService(session, get_crypto()).cluster_id_of(identifier.id)
    values = {
        "title": f"Colis {case}",
        "direction": "buyer_to_seller",
        "visibility": "public",
        "status": "awaiting_response",
        "incident_date": date.today(),
        "platform_code": "instagram",
        "created_at": NOW - timedelta(hours=hours),
        **fields,
    }
    claim = Claim(
        claimant_user_id=claimant_id,
        target_identifier_id=identifier.id,
        target_cluster_id=cluster,
        case_number=case,
        **values,
    )
    session.add(claim)
    await session.flush()
    return claim


async def store_identifier(session, shop: Shop) -> Identifier:
    return await session.get_one(Identifier, shop.profile.identifier_id)


async def build(session, signup, verified_stores) -> World:
    reader, reader_id = await buyer(session, signup)
    other, _ = await buyer(session, signup)
    _, claimant_id = await buyer(session, signup)
    stores = {
        key: await open_store(session, signup, verified_stores, name=f"Boutique {key}")
        for key in HOURS
    }
    # her relations: a follow, an order, a saved product, a community of the category "fashion"
    session.add(StoreFollow(user_id=reader_id, profile_id=stores["followed"].profile.id))
    ordered = stores["ordered"]
    session.add(
        Order(
            reference="ORD-D1ORDR",
            store_profile_id=ordered.profile.id,
            seller_user_id=ordered.user_id,
            buyer_identifier_id=ordered.profile.identifier_id,
            buyer_user_id=reader_id,
            items=[],
            total=10,
            confirm_token=uuid.uuid4().hex,
        )
    )
    saved = stores["saved"]
    product = await make_product(session, saved.profile.id, saved.user_id)
    session.add(
        Reaction(user_id=reader_id, target_type="product", target_id=product.id, kind="save")
    )
    community = Community(slug="mode-d1", name="Mode", product_category_code="fashion")
    session.add(community)
    await session.flush()
    session.add(CommunityFollow(user_id=reader_id, community_id=community.id))
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == stores["category"].profile.id)
        .values(category_codes=["fashion"])
    )
    claims, cases = {}, {}
    for n, (key, hours) in enumerate(HOURS.items(), start=1):
        cases[key] = f"TL-2026-{n:04d}"
        ident = await store_identifier(session, stores[key])
        claims[key] = await dispute(session, claimant_id, ident, cases[key], hours)
    await session.commit()
    return World(reader, reader_id, other, claimant_id, stores, cases, claims)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await build(session, signup, verified_stores)


async def feed(api, headers=None, **params) -> dict:
    r = await api.get(f"{API}/public/disputes", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


def order_of(page: dict) -> list[str]:
    return [i["case_number"] for i in page["items"]]


def mine_first(c: dict[str, str]) -> list[str]:
    """What "Pour vous" gives the reader of the world."""
    return [c["ordered"], c["followed"], c["saved"], c["category"], c["rest_new"], c["rest_old"]]


# ---------- D1: "Pour vous" ----------


async def test_for_you_puts_my_stores_first_then_my_categories_then_the_rest(api, w):
    page = await feed(api, w.reader, sort="for_you")
    # group 0 (followed, ordered from, saved: newest first), group 1 (the category), the rest
    assert order_of(page) == mine_first(w.cases)


async def test_newest_stays_the_default_and_anonymous_gets_newest(api, w):
    c = w.cases
    newest = [c["rest_new"], c["category"], c["ordered"], c["followed"], c["saved"], c["rest_old"]]
    page = await feed(api, w.reader)
    assert order_of(page) == newest
    anonymous = await feed(api, None, sort="for_you")
    assert order_of(anonymous) == newest  # anonymous: the newest, whatever was asked
    nobody = await feed(api, w.other, sort="for_you")  # signed in, nothing followed
    assert order_of(nobody) == newest


async def test_for_you_pages_keep_the_order_and_miss_nothing(api, w):
    for size in (1, 2, 4):
        got, cursor = [], None
        for _ in range(10):
            extra = {"cursor": cursor} if cursor else {}
            page = await feed(api, w.reader, sort="for_you", limit=size, **extra)
            got += order_of(page)
            cursor = page["next_cursor"]
            if not cursor:
                break
        assert got == mine_first(w.cases), size


async def test_a_cursor_of_the_other_order_is_refused(api, w):
    first = await feed(api, w.reader, limit=1)
    for params in (
        {"sort": "for_you", "cursor": first["next_cursor"]},  # a newest cursor, for_you asked
        {"cursor": (await feed(api, w.reader, sort="for_you", limit=1))["next_cursor"]},
        {"sort": "for_you", "cursor": "g9:abc"},
    ):
        r = await api.get(f"{API}/public/disputes", params=params, headers=w.reader)
        assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_a_dispute_i_follow_comes_first_too(api, session, w):
    c = w.cases
    session.add(DisputeFollow(user_id=w.reader_id, claim_id=w.claims["rest_old"].id))
    await session.commit()
    got = order_of(await feed(api, w.reader, sort="for_you"))
    # the followed dispute is "mine" whoever it is about, and 60 hours old: last of the group
    assert got[:4] == [c["ordered"], c["followed"], c["saved"], c["rest_old"]]
    assert got[4:] == [c["category"], c["rest_new"]]


async def test_filters_and_not_interested_still_apply_in_for_you(api, w):
    c = w.cases
    r = await api.post(f"{API}/public/disputes/{c['followed']}/not-interested", headers=w.reader)
    assert r.status_code == 200, r.text
    got = order_of(await feed(api, w.reader, sort="for_you"))
    assert c["followed"] not in got and got[0] == c["ordered"]
    assert order_of(await feed(api, w.reader, sort="for_you", against="company")) == []
    only = order_of(await feed(api, w.reader, sort="for_you", platform="instagram"))
    assert only == got  # every store of the world is on Instagram


async def test_a_renamed_store_keeps_its_group(api, session, w):
    """A dispute filed under the store's earlier name is still about the store she follows."""
    identity = IdentityService(session, get_crypto())
    old, _ = await identity.add("profile", "https://www.instagram.com/old_followed_name/")
    followed = await store_identifier(session, w.stores["followed"])
    await identity.add_edge(old.id, followed.id, "same_account")
    await dispute(session, w.claimant_id, old, "TL-2026-0099", 100)  # the oldest of all
    await session.commit()
    got = order_of(await feed(api, w.reader, sort="for_you"))
    assert got.index("TL-2026-0099") < got.index(w.cases["category"])
    assert got.index("TL-2026-0099") > got.index(w.cases["saved"])  # still after the newer ones


async def test_a_dispute_about_a_person_is_never_in_the_feed(api, session, w):
    identity = IdentityService(session, get_crypto())
    number, _ = await identity.add("phone", "55123123")
    await dispute(session, w.claimant_id, number, "TL-2026-0098", 2, direction="buyer_to_seller")
    await session.commit()
    for params in ({}, {"sort": "for_you"}):
        assert "TL-2026-0098" not in order_of(await feed(api, w.reader, **params))


# ---------- D3: who a row of "Mes litiges" is about ----------


async def test_my_claims_say_the_store_and_never_name_a_person(
    api, session, signup, verified_stores, w
):
    reporter, reporter_id = await buyer(session, signup)
    identity = IdentityService(session, get_crypto())
    shop = await open_store(session, signup, verified_stores, name="Chic Store D3")
    number, _ = await identity.add("phone", "55123124")
    store = await store_identifier(session, shop)
    await dispute(session, reporter_id, store, "TL-2026-0501", 5)  # a public thread
    await dispute(  # a seller's number: private, lookup only
        session, reporter_id, number, None, 6, visibility="private", incident_date=date(2026, 1, 3)
    )
    await session.commit()

    rows = (await api.get(f"{API}/me/claims", headers=reporter)).json()
    assert len(rows) == 2
    for r in rows:
        assert set(r["target"]) == {"kind", "name"}
    by_case = {r["case_number"]: r["target"] for r in rows}
    assert by_case["TL-2026-0501"] == {"kind": "store", "name": "Chic Store D3"}
    assert by_case[None] == {"kind": "person", "name": None}
    assert "55123124" not in str(rows)  # the number is not in the list either


async def test_the_store_sees_its_own_name_and_a_buyer_is_a_person(
    api, session, signup, verified_stores
):
    shop = await open_store(session, signup, verified_stores, name="Boutique D3 Soeur")
    _, reporter_id = await buyer(session, signup)
    identity = IdentityService(session, get_crypto())
    buyer_number, _ = await identity.add("phone", "55123125")
    store = await store_identifier(session, shop)
    await dispute(session, reporter_id, store, "TL-2026-0502", 4)
    # the store reports a buyer's number: seller -> buyer, private, a person in the list
    await dispute(
        session,
        shop.user_id,
        buyer_number,
        None,
        3,
        direction="seller_to_buyer",
        visibility="private",
        reporter_role="store",
    )
    await session.commit()
    against = (await api.get(f"{API}/me/claims-against", headers=shop.headers)).json()
    assert {r["case_number"]: r["target"] for r in against} == {
        "TL-2026-0502": {"kind": "store", "name": "Boutique D3 Soeur"}
    }
    filed = (await api.get(f"{API}/me/claims", headers=shop.headers)).json()
    assert [r["target"] for r in filed] == [{"kind": "person", "name": None}]


async def test_a_delivery_company_is_named_in_the_list(api, session, signup):
    headers, user_id = await buyer(session, signup)
    identity = IdentityService(session, get_crypto())
    company, _ = await identity.add("carrier", "intigo")
    await dispute(
        session,
        user_id,
        company,
        "TL-2026-0503",
        2,
        direction="to_delivery",
        carrier_code="intigo",
        reporter_role="store",
    )
    await session.commit()
    [row] = (await api.get(f"{API}/me/claims", headers=headers)).json()
    assert row["target"] == {"kind": "company", "name": "Intigo"}
