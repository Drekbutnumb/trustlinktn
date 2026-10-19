import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.stores import Governorate, StoreDelivery, StoreDeliveryZone, StoreDetails
from app.services.identity.service import IdentityService
from app.services.store_page.page import open_now
from tests.db.catalogue_factory import make_product
from tests.db.market_world import code, relax_limits
from tests.db.store_page_world import (
    API,
    buyer,
    finished_order,
    moderator,
    open_store,
    public_dispute,
)

pytestmark = pytest.mark.integration

PAGE = f"{API}/public/stores"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def get_page(api, slug="chic-store", headers=None, **params):
    r = await api.get(f"{PAGE}/{slug}", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


async def test_an_open_verified_store_has_a_page_without_signing_in(api, session, chic):
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(
            tagline="Robes et sacs choisis à Tunis.",
            description="Une petite boutique, depuis 2023.",
            category_codes=["fashion", "beauty"],
            hashtags=["robes", "lin"],
            tint_code="terracotta",
            layout_code="vitrine",
            return_policy_code="exchange_7d",
            faq=[{"question": "Livrez-vous à Sfax ?", "answer": "Oui, en 2 jours."}],
        )
    )
    await session.commit()
    page = await get_page(api)
    assert page["slug"] == "chic-store" and page["name"] == "Chic Store"
    assert page["profile_id"] == str(chic.profile.id) and page["status"] == "open"
    assert page["tagline"] == "Robes et sacs choisis à Tunis."
    assert page["type"]["code"] == "resell" and set(page["type"]["name"]) == {"fr", "ar", "en"}
    assert [c["code"] for c in page["categories"]] == ["fashion", "beauty"]
    assert page["hashtags"] == ["robes", "lin"]
    assert page["tint_code"] == "terracotta" and page["layout_code"] == "vitrine"
    assert page["returns"]["code"] == "exchange_7d" and page["returns"]["own"] is False
    assert set(page["returns"]["text"]) == {"fr", "ar", "en"}
    assert page["faq"] == [{"q": "Livrez-vous à Sfax ?", "a": "Oui, en 2 jours."}]
    assert page["viewer"] == {
        "signed_in": False,
        "follows": False,
        "notify_products": False,
        "is_owner": False,
        "you_and_store": None,
        "preview": False,
    }
    text = str(page)
    assert str(chic.user_id) not in text and "owner_user_id" not in text


async def test_a_store_without_a_current_verification_has_no_page(api, session, chic):
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == chic.profile.id)
        .values(ended_at=datetime.now(UTC), ended_reason="test")
    )
    await session.commit()
    r = await api.get(f"{PAGE}/chic-store")
    assert r.status_code == 404 and code(r) == "store_not_found"
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == chic.profile.id)
        .values(ended_at=None, valid_until=datetime.now(UTC) - timedelta(days=1))
    )
    await session.commit()
    assert (await api.get(f"{PAGE}/chic-store")).status_code == 404


async def test_a_store_not_open_yet_has_no_page(api, session, chic):
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(status="in_preparation")
    )
    await session.commit()
    r = await api.get(f"{PAGE}/chic-store")
    assert r.status_code == 404 and code(r) == "store_not_found"
    for tail in ("products", "reviews", "disputes"):
        assert (await api.get(f"{PAGE}/chic-store/{tail}")).status_code == 404
    assert (await api.get(f"{PAGE}/by-profile/{chic.profile.id}")).status_code == 404


async def test_an_unknown_short_name_is_a_404_and_names_are_case_free(api, chic):
    assert (await api.get(f"{PAGE}/nobody")).status_code == 404
    assert (await get_page(api, "CHIC-STORE"))["slug"] == "chic-store"


async def test_a_paused_store_is_shown_with_its_state_and_its_products(api, session, chic):
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    before = await get_page(api)
    assert before["counts"]["products"] == 1 and before["showcase"]["new"]
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(status="paused")
    )
    await session.commit()
    page = await get_page(api)
    assert page["status"] == "paused" and page["name"] == "Chic Store"
    assert page["counts"]["products"] == 1
    assert [p["name"] for p in page["showcase"]["new"]] == ["Robe lin beige"]
    listing = (await api.get(f"{PAGE}/chic-store/products")).json()
    assert [c["name"] for c in listing["items"]] == ["Robe lin beige"]
    assert listing["items"][0]["orderable"] is False


async def test_a_closed_store_keeps_its_page_without_shop_or_products(api, session, chic):
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(
            status="closed", closed_at=datetime.now(UTC), has_shop=True, shop_address="12 rue X"
        )
    )
    await session.commit()
    page = await get_page(api)
    assert page["status"] == "closed" and page["name"] == "Chic Store"
    assert page["shop"] is None
    assert page["counts"]["products"] == 0 and page["showcase"]["new"] == []
    assert page["facts"] and page["counts"]["reviews"] == 0
    assert (await api.get(f"{PAGE}/chic-store/products")).json()["items"] == []
    for tail in ("reviews", "disputes"):
        assert (await api.get(f"{PAGE}/chic-store/{tail}")).status_code == 200
    assert (await api.get(f"{PAGE}/by-profile/{chic.profile.id}")).status_code == 200


async def test_by_profile_gives_the_short_name(api, session, chic):
    r = await api.get(f"{PAGE}/by-profile/{chic.profile.id}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["slug"], body["linked"]) == ("chic-store", False) and body["name"]
    assert (await api.get(f"{PAGE}/by-profile/{uuid.uuid4()}")).status_code == 404
    assert (await api.get(f"{PAGE}/by-profile/not-a-uuid")).status_code == 422
    await session.execute(
        update(StoreDetails).where(StoreDetails.profile_id == chic.profile.id).values(slug=None)
    )
    await session.commit()
    assert (await api.get(f"{PAGE}/by-profile/{chic.profile.id}")).status_code == 404


async def test_routes_next_to_the_short_name_are_still_routes(api, session, chic):
    r = await api.get(f"{PAGE}/ratings", params={"url": chic.profile.url})
    assert r.status_code == 200 and "items" in r.json()
    r = await api.get(f"{PAGE}/{chic.profile.id}/disputes")
    assert r.status_code == 200 and r.json() == {"items": [], "next_cursor": None}
    assert (await api.get(f"{PAGE}/{uuid.uuid4()}/disputes")).status_code == 404


async def test_a_store_verified_by_a_code_shows_its_accounts(
    api, session, signup, verified_stores, chic
):
    page = await get_page(api)
    v = page["verification"]
    assert v["kind"] == "social" and v["verified_at"]
    assert [a["platform"] for a in v["accounts"]] == ["instagram"]
    assert v["accounts"][0]["url"] == chic.profile.url
    assert page["platform"] == "instagram" and page["handle"] == chic.profile.current_handle
    ident, _ = await IdentityService(session, get_crypto()).add(
        "profile", "https://www.facebook.com/chic.store.tn/"
    )
    second = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    challenge = OwnershipChallenge(
        user_id=chic.user_id,
        profile_id=second.id,
        code="TL-ABCDEF",
        status="verified",
        method="bio_code",
        expires_at=datetime.now(UTC),
    )
    session.add(challenge)
    await session.flush()
    session.add(
        OwnershipPeriod(
            profile_id=second.id,
            user_id=chic.user_id,
            challenge_id=challenge.id,
            started_at=datetime.now(UTC) - timedelta(days=3),
            valid_until=datetime.now(UTC) + timedelta(days=80),
        )
    )
    await session.commit()
    accounts = (await get_page(api))["verification"]["accounts"]
    assert {a["platform"] for a in accounts} == {"instagram", "facebook"}
    assert (await get_page(api))["facts"]["since"] == v["verified_at"]


async def test_a_store_born_here_is_native_with_no_account_elsewhere(api, session, chic):
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == chic.profile.id)
        .values(verification_kind="native")
    )
    await session.execute(
        update(Profile).where(Profile.id == chic.profile.id).values(platform_code="trustlinktn")
    )
    await session.commit()
    v = (await get_page(api))["verification"]
    assert v["kind"] == "native"
    assert v["accounts"] == []


def at(weekday: int, hour: int, minute: int = 0) -> datetime:
    from app.core.tz import TUNIS

    return datetime(2026, 10, 5 + weekday, hour, minute, tzinfo=TUNIS)


def test_open_now_reads_the_hours_at_tunis_time():
    hours = {
        "mon": [["09:00", "13:00"], ["15:00", "19:00"]],
        "tue": [],
        "sat": [["10:00", "14:00"]],
    }
    assert open_now(hours, at(0, 10)) is True
    assert open_now(hours, at(0, 13)) is False
    assert open_now(hours, at(0, 14, 30)) is False
    assert open_now(hours, at(0, 15)) is True
    assert open_now(hours, at(1, 11)) is False
    assert open_now(hours, at(2, 11)) is False
    assert open_now(hours, at(5, 10, 30)) is True
    assert open_now(hours, at(0, 9, 30).astimezone(UTC)) is True
    assert open_now({"appointment": True}, at(0, 10)) is None
    assert open_now({}, at(0, 10)) is None and open_now(None, at(0, 10)) is None


async def test_the_real_shop_is_shown_only_when_the_store_has_one(api, session, chic):
    assert (await get_page(api))["shop"] is None
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(
            has_shop=True,
            shop_address="12 avenue Habib Bourguiba",
            shop_governorate_code="tunis",
            shop_hours={"appointment": True},
            maps_url="https://maps.app.goo.gl/abc123",
        )
    )
    await session.commit()
    shop = (await get_page(api))["shop"]
    assert shop["address"] == "12 avenue Habib Bourguiba"
    assert shop["governorate"]["code"] == "tunis" and set(shop["governorate"]["name"]) == {
        "fr",
        "ar",
        "en",
    }
    assert shop["maps_url"] == "https://maps.app.goo.gl/abc123"
    assert shop["hours"] == {"days": {}, "appointment": True} and shop["open_now"] is None
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(
            shop_hours={
                d: [["00:00", "23:59"]] for d in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
            }
        )
    )
    await session.commit()
    assert (await get_page(api))["shop"]["open_now"] is True


async def test_a_store_with_its_own_return_words_says_so(api, session, chic):
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(
            return_policy_code=None, return_policy_text="Échange sous 5 jours, article non porté."
        )
    )
    await session.commit()
    r = (await get_page(api))["returns"]
    assert r["own"] is True and r["code"] is None and r["name"] is None
    assert r["text"]["fr"] == r["text"]["en"] == "Échange sous 5 jours, article non porté."


async def test_delivery_by_governorate_is_the_quote_for_each_one(api, session, chic):
    page = await get_page(api)
    d = page["delivery"]
    assert d["ships_from"] == "tunis" and d["modes"] == ["carrier"]
    assert len(d["governorates"]) == 24
    assert {(g["fee"], g["delay_days"]) for g in d["governorates"]} == {("7.000", 2)}

    async def agrees():
        listed = {g["code"]: g for g in (await get_page(api))["delivery"]["governorates"]}
        for code_ in await session.scalars(select(Governorate.code).where(Governorate.active)):
            q = await api.get(
                f"{API}/stores/{chic.profile.id}/delivery-quote", params={"governorate": code_}
            )
            body = q.json()
            if body["served"]:
                assert (
                    listed[code_]["fee"] == body["fee"]
                    and listed[code_]["delay_days"] == body["delay_days"]
                )
            else:
                assert code_ not in listed

    await agrees()
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == chic.profile.id)
        .values(fee_plan_code="flat_south", south_fee="10.000")
    )
    await session.commit()
    fees = {g["code"]: g["fee"] for g in (await get_page(api))["delivery"]["governorates"]}
    assert fees["gabes"] == "10.000" and fees["tunis"] == "7.000"
    await agrees()
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == chic.profile.id)
        .values(fee_plan_code="per_governorate")
    )
    session.add_all(
        [
            StoreDeliveryZone(
                profile_id=chic.profile.id,
                governorate_code="tunis",
                served=True,
                fee="5.000",
                delay_days=1,
            ),
            StoreDeliveryZone(
                profile_id=chic.profile.id,
                governorate_code="sfax",
                served=True,
                fee="8.000",
                delay_days=None,
            ),
            StoreDeliveryZone(
                profile_id=chic.profile.id,
                governorate_code="sousse",
                served=False,
                fee=None,
                delay_days=None,
            ),
        ]
    )
    await session.commit()
    zones = {g["code"]: g for g in (await get_page(api))["delivery"]["governorates"]}
    assert set(zones) == {"tunis", "sfax"}
    assert zones["tunis"]["delay_days"] == 1 and zones["sfax"]["delay_days"] == 2
    await agrees()
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == chic.profile.id)
        .values(fee_plan_code=None)
    )
    await session.commit()
    assert (await get_page(api))["delivery"] == {
        "ships_from": None,
        "modes": [],
        "governorates": [],
    }


async def test_counts_are_facts_and_followers_are_only_a_number(api, session, signup, chic):
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    await make_product(session, chic.profile.id, chic.user_id, name="Sac cabas", status="draft")
    (hf, uf), (hg, ug) = await buyer(session, signup), await buyer(session, signup)
    for h in (hf, hg):
        r = await api.put(f"{API}/stores/{chic.profile.id}/follow", headers=h)
        assert r.status_code == 200, r.text
    mod = await moderator(signup, session)
    await public_dispute(api, signup, session, chic, mod)
    page = await get_page(api)
    assert page["counts"] == {
        "followers": 2,
        "products": 1,
        "posts": 0,
        "reviews": 0,
        "disputes": 1,
    }
    assert str(uf) not in str(page) and str(ug) not in str(page)


async def test_the_reader_sees_her_follow_and_only_her_own_orders_and_disputes(
    api, session, signup, chic
):
    headers, user_id = await buyer(session, signup)
    stranger, stranger_id = await buyer(session, signup)
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    mine = [
        await finished_order(session, chic, user_id, product, received_ago=timedelta(days=d))
        for d in (30, 20, 10, 8, 6, 4, 2)
    ]
    await finished_order(session, chic, stranger_id, product)
    mod = await moderator(signup, session)
    ids_dispute = await public_dispute(api, signup, session, chic, mod)
    page = await get_page(api, headers=headers)
    me = page["viewer"]
    assert me["signed_in"] is True and me["is_owner"] is False and me["follows"] is False
    orders = me["you_and_store"]["orders"]
    assert orders["count"] == 7 and len(orders["items"]) == 5
    refs = [o["reference"] for o in orders["items"]]
    assert refs == [o.reference for o in reversed(mine)][:5]
    first = orders["items"][0]
    assert set(first) == {"id", "reference", "status", "status_name", "created_at"}
    assert first["status"] == "delivered" and set(first["status_name"]) == {"fr", "ar", "en"}
    assert me["you_and_store"]["disputes"] == {"count": 0, "items": []}
    assert str(ids_dispute["user_id"]) not in str(page)

    mine_dispute = await public_dispute(
        api, signup, session, chic, mod, reporter=(headers, user_id), title="Ma robe"
    )
    disputes = (await get_page(api, headers=headers))["viewer"]["you_and_store"]["disputes"]
    assert disputes["count"] == 1
    d = disputes["items"][0]
    assert set(d) == {"id", "title", "state", "case_number", "created_at"}
    assert d["id"] == mine_dispute["claim_id"] and d["case_number"].startswith("TL-")
    theirs = (await get_page(api, headers=stranger))["viewer"]["you_and_store"]
    assert theirs["orders"]["count"] == 1 and theirs["disputes"]["count"] == 0

    r = await api.put(f"{API}/stores/{chic.profile.id}/follow", headers=headers)
    assert r.status_code == 200
    assert (await get_page(api, headers=headers))["viewer"]["follows"] is True


async def test_the_owner_sees_her_page_as_the_owner_without_you_and_store(api, session, chic):
    page = await get_page(api, headers=chic.headers)
    assert page["viewer"]["is_owner"] is True and page["viewer"]["you_and_store"] is None
    assert page["facts"] == (await get_page(api))["facts"]


async def test_a_bad_token_is_refused_like_everywhere_so_the_app_can_refresh_it(api, chic):
    r = await api.get(f"{PAGE}/chic-store", headers={"Authorization": "Bearer nonsense"})
    assert r.status_code == 401


async def test_cards_carry_the_delivery_total_for_the_asked_governorate(api, session, chic):
    await make_product(
        session, chic.profile.id, chic.user_id, name="Robe lin beige", price="89.000"
    )
    page = await get_page(api, governorate="tunis")
    card = page["showcase"]["new"][0]
    assert card["delivery"]["fee"] == "7.000" and card["delivery"]["total"] == "96.000"
    assert (await get_page(api))["showcase"]["new"][0]["delivery"] is None
    r = await api.get(f"{PAGE}/chic-store", params={"governorate": "atlantis"})
    assert r.status_code == 422 and code(r) == "unknown_governorate"
    listing = (await api.get(f"{PAGE}/chic-store/products", params={"governorate": "sfax"})).json()
    assert listing["items"][0]["delivery"]["total"] == "96.000"


async def test_a_short_name_comes_from_the_name_is_unique_and_never_a_route(session, signup):
    from app.services.store_page.slugs import RESERVED, ensure_slug, free_slug

    assert await free_slug(session, "Chic Côrner !") == "chic-corner"
    assert await free_slug(session, "متجر") == "store"
    _, user_id = await buyer(session, signup)
    ident, _ = await IdentityService(session, get_crypto()).add(
        "profile", "https://www.instagram.com/some.shop.tn/"
    )
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    details = StoreDetails(
        profile_id=profile.id, owner_user_id=user_id, name="Chic Store", slug="chic-store"
    )
    session.add(details)
    await session.commit()
    assert await free_slug(session, "Chic Store") == "chic-store-2"
    assert {"ratings", "by-profile"} <= RESERVED
    assert await free_slug(session, "Ratings") == "ratings-2"
    assert await ensure_slug(session, details, "x") is False and details.slug == "chic-store"
    details.slug = None
    assert await ensure_slug(session, details, "fallback") is True and details.slug == "chic-store"
    details.name, details.slug = None, None
    assert await ensure_slug(session, details, "chic.store.demo") is True
    assert details.slug == "chic-store-demo"


async def test_a_verified_store_with_a_name_gets_its_short_name_when_it_saves_its_details(
    api, session, signup, verified_stores
):
    headers, user_id = await buyer(session, signup)
    profile = await verified_stores.add(user_id)
    session.add(StoreDetails(profile_id=profile.id, owner_user_id=user_id, name="Atelier Lina"))
    await session.commit()
    r = await api.patch(
        f"{API}/me/store/details", json={"tagline": "Du fait main."}, headers=headers
    )
    assert r.status_code == 200, r.text
    details = await session.get(StoreDetails, profile.id, populate_existing=True)
    assert details.slug == "atelier-lina"
    from app.models.stores import StoreDetailChange

    logged = await session.scalars(
        select(StoreDetailChange).where(
            StoreDetailChange.profile_id == profile.id, StoreDetailChange.field == "slug"
        )
    )
    assert [c.new_value for c in logged] == ["atelier-lina"]
    await api.patch(
        f"{API}/me/store/details", json={"tagline": "Du fait main, à Tunis."}, headers=headers
    )
    assert (
        await session.get(StoreDetails, profile.id, populate_existing=True)
    ).slug == "atelier-lina"
    other_headers, other_id = await buyer(session, signup)
    other = await verified_stores.add(other_id)
    await api.patch(
        f"{API}/me/store/details", json={"tagline": "Une phrase."}, headers=other_headers
    )
    assert (await session.get(StoreDetails, other.id)).slug is None
