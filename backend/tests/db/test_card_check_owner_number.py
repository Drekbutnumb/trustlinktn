import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.commerce import Order
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.users import User
from app.services.identity.service import IdentityService
from app.services.ownership import new_code
from tests.db.test_commerce import new_order
from tests.db.test_lookup import age, file
from tests.db.test_public_disputes import published_unverified

OWNER, BIZ, READER = "98765432", "22123456", "55123456"
CLAIMANT, OTHER_CLAIMANT = "23456789", "24567890"
OWNER_SHOWN, BIZ_SHOWN = "+216 98 765 432", "+216 22 123 456"


async def owner_linked(session, user_id: str, store) -> None:
    owner = await session.get_one(User, uuid.UUID(user_id))
    await IdentityService(session, get_crypto()).add_edge(
        owner.phone_identifier_id,
        store.identifier_id,
        "owner_linked",
        source_type="ownership",
        respect_removed=False,
    )
    await session.commit()


async def other_verified_page(session, user_id: str, url: str) -> Profile:
    ident, _ = await IdentityService(session, get_crypto()).add("profile", url)
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    now = datetime.now(UTC)
    challenge = OwnershipChallenge(
        user_id=uuid.UUID(user_id),
        profile_id=profile.id,
        code=new_code(),
        status="verified",
        method="screenshot",
        expires_at=now,
    )
    session.add(challenge)
    await session.flush()
    session.add(
        OwnershipPeriod(
            profile_id=profile.id,
            user_id=uuid.UUID(user_id),
            challenge_id=challenge.id,
            started_at=now - timedelta(days=10),
            valid_until=now + timedelta(days=60),
        )
    )
    await session.commit()
    await owner_linked(session, user_id, profile)
    return profile


async def owned_store(signup, session, verified_stores):
    headers, user_id = await signup(OWNER)
    store = await verified_stores.add(user_id)
    await owner_linked(session, user_id, store)
    return headers, user_id, store


async def publish_business_number(api, sms, headers, store) -> None:
    base = f"/api/v1/stores/{store.id}/business-phone"
    r = await api.post(f"{base}/start", json={"phone": BIZ}, headers=headers)
    assert r.status_code == 202, r.text
    r = await api.post(
        f"{base}/verify", json={"phone": BIZ, "code": sms.last_code()}, headers=headers
    )
    assert r.status_code == 200, r.text


async def card_slug(api, headers) -> str:
    r = await api.post("/api/v1/stores/cards", json={}, headers=headers)
    assert r.status_code in (200, 201), r.text
    return r.json()["slug"]


async def matches(api, slug: str, value: str):
    r = await api.post(f"/api/v1/public/cards/{slug}/check", json={"value": value})
    assert r.status_code == 200, r.text
    return r.json()["match"]


async def test_card_check_never_confirms_the_owners_sign_in_number(
    api, sms, signup, session, verified_stores
):
    headers, _, store = await owned_store(signup, session, verified_stores)
    await publish_business_number(api, sms, headers, store)
    slug = await card_slug(api, headers)

    assert await matches(api, slug, OWNER) is False
    assert await matches(api, slug, OWNER_SHOWN) is False
    assert await matches(api, slug, f"https://wa.me/216{OWNER}") is False
    assert await matches(api, slug, BIZ_SHOWN) is True
    assert await matches(api, slug, f"https://wa.me/216{BIZ}") is True
    assert await matches(api, slug, store.url) is True


async def test_card_check_matches_the_pages_the_owner_verified(
    api, signup, session, verified_stores
):
    headers, user_id, store = await owned_store(signup, session, verified_stores)
    slug = await card_slug(api, headers)
    other_page = await other_verified_page(
        session, user_id, "https://www.facebook.com/the.same.store.tn"
    )
    identity = IdentityService(session, get_crypto())
    old_handle, _ = await identity.add("profile", "https://www.instagram.com/store_old_handle/")
    await identity.add_edge(old_handle.id, store.identifier_id, "same_account")
    chat_number, _ = await identity.add("phone", "29000111")
    await identity.add_edge(chat_number.id, store.identifier_id, "same_claim")
    await session.commit()

    assert await matches(api, slug, other_page.url) is True
    assert await matches(api, slug, "instagram.com/store_old_handle") is True
    assert await matches(api, slug, "29 000 111") is False
    assert await matches(api, slug, OWNER) is False
    assert await matches(api, slug, "https://www.instagram.com/someone.else/") is False


async def lookup_phone(api, headers, phone: str) -> dict:
    r = await api.post("/api/v1/lookup/phone", json={"phone": phone}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_phone_lookup_of_the_owners_number_gives_only_its_own_facts(
    api, sms, signup, session, verified_stores
):
    owner, _, store = await owned_store(signup, session, verified_stores)
    await publish_business_number(api, sms, owner, store)
    order_id = (await new_order(api, owner))["order"]["id"]
    await session.execute(
        update(Order)
        .where(Order.id == uuid.UUID(order_id))
        .values(status="delivered", buyer_received_at=datetime.now(UTC))
    )
    await session.commit()
    claimant, claimant_id = await signup(CLAIMANT)
    await age(session, claimant_id)
    await published_unverified(
        session, await file(api, claimant, {"type": "profile", "value": store.url})
    )
    reader, _ = await signup(READER)

    biz = await lookup_phone(api, reader, BIZ)
    assert biz["claims_by_buyers"]["under_review"] == 1
    assert biz["commerce"]["orders_delivered_confirmed"] == 1

    own = await lookup_phone(api, reader, OWNER)
    assert own["claims_by_buyers"]["under_review"] == 0
    assert own["claims_by_buyers"]["tier"] == "no_reports"
    assert own["commerce"]["orders_delivered_confirmed"] == 0
    assert own["commerce"]["ratings"]["count"] == 0

    other, other_id = await signup(OTHER_CLAIMANT)
    await age(session, other_id)
    against_owner = await file(api, other, {"type": "phone", "value": OWNER})
    await published_unverified(session, against_owner)
    own = await lookup_phone(api, reader, OWNER)
    assert own["claims_by_buyers"]["under_review"] == 1
    assert own["claims_by_buyers"]["tier"] == "under_review"
    assert own["commerce"]["orders_delivered_confirmed"] == 0

    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(against_owner))
        .values(visibility="public", status="awaiting_response", unverified_published_at=None)
    )
    await session.commit()
    own = await lookup_phone(api, reader, OWNER)
    assert own["claims_by_buyers"]["reviewed_total"] == 1
    assert own["claims_by_buyers"]["under_review"] == 0
    assert own["claims_by_buyers"]["tier"] == "single_report"
