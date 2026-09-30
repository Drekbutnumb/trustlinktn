"""A verified store's public business number (SMS-confirmed, separate from the
owner's own phone): owner-only routes, history, identity edge, ownership end,
public display on the store lookup and the trust card."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.identity import IdentifierEdge, Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.system import OutboxJob
from app.models.users import StoreBusinessPhone, User
from app.services.auth import AuthService
from app.services.business_phone import BusinessPhoneService
from app.services.identity.service import IdentityService
from app.services.ownership import OwnershipService, new_code
from tests.db.conftest import FakeSms

OWNER, OTHER, MOD = "98765432", "55123456", "22333444"
BIZ, BIZ2 = "22123456", "29888777"
BIZ_SHOWN, BIZ2_SHOWN = "+216 22 123 456", "+216 29 888 777"


async def make_user(session, phone: str, role: str = "user") -> tuple[User, dict[str, str]]:
    crypto = get_crypto()
    ident, _ = await IdentityService(session, crypto).add("phone", phone, source="test")
    user = User(phone_identifier_id=ident.id, role_code=role)
    session.add(user)
    await session.flush()
    await session.refresh(user)
    auth = AuthService(session, None, crypto, FakeSms(), get_settings())
    pair = await auth._new_session(user, None, uuid.uuid4())
    await session.commit()
    return user, {"Authorization": f"Bearer {pair.access_token}"}


def url(profile: Profile | uuid.UUID, action: str = "") -> str:
    profile_id = profile if isinstance(profile, uuid.UUID) else profile.id
    return f"/api/v1/stores/{profile_id}/business-phone{action}"


async def publish(api, sms, headers, profile, phone=BIZ):
    r = await api.post(url(profile, "/start"), json={"phone": phone}, headers=headers)
    assert r.status_code == 202, r.text
    r = await api.post(
        url(profile, "/verify"), json={"phone": phone, "code": sms.last_code()}, headers=headers
    )
    assert r.status_code == 200, r.text
    return r.json()


async def edge_between(session, a, b) -> IdentifierEdge | None:
    a, b = sorted((a, b))
    return await session.scalar(
        select(IdentifierEdge)
        .where(
            IdentifierEdge.identifier_a_id == a,
            IdentifierEdge.identifier_b_id == b,
            IdentifierEdge.reason_code == "business_phone",
        )
        .order_by(IdentifierEdge.created_at.desc())
        .limit(1)
    )


async def phone_ident(session, phone):
    return await IdentityService(session, get_crypto()).find("phone", phone)


async def test_owner_publishes_number_shown_on_lookup_and_card(api, sms, session, verified_stores):
    owner, headers = await make_user(session, OWNER)
    store = await verified_stores.add(owner.id)

    r = await api.post(url(store, "/start"), json={"phone": BIZ}, headers=headers)
    assert r.status_code == 202 and r.json()["expires_in"] > 0
    assert sms.sent[-1][0] == "+216" + BIZ
    r = await api.post(
        url(store, "/verify"), json={"phone": BIZ, "code": sms.last_code()}, headers=headers
    )
    assert r.status_code == 200, r.text
    assert r.json()["business_phone"] == BIZ_SHOWN and r.json()["verified_at"]

    # Linked to the store in the identity graph (same cluster), trust scores recomputed.
    biz = await phone_ident(session, BIZ)
    edge = await edge_between(session, store.identifier_id, biz.id)
    assert edge.status == "active"
    identity = IdentityService(session, get_crypto())
    assert await identity.cluster_id_of(biz.id) == await identity.cluster_id_of(store.identifier_id)
    assert await session.scalar(select(OutboxJob).where(OutboxJob.job_type == "cluster.changed"))

    # Owner's own list shows the store id and the number.
    [mine] = (await api.get("/api/v1/stores/mine", headers=headers)).json()
    assert mine["profile_id"] == str(store.id) and mine["business_phone"] == BIZ_SHOWN

    # Public store lookup: the business number in full, never the owner's phone.
    r = await api.post("/api/v1/lookup/store", json={"url": store.url})
    assert r.status_code == 200, r.text
    assert r.json()["store"]["business_phone"] == BIZ_SHOWN
    assert OWNER not in r.text and "•" not in r.text

    # Trust card: business number instead of the (masked) owner phone.
    card = (await api.post("/api/v1/stores/cards", json={}, headers=headers)).json()
    r = await api.get(f"/api/v1/public/cards/{card['slug']}")
    page = r.json()
    assert page["business_phone"] == BIZ_SHOWN and "owner_phone" not in page
    assert OWNER not in r.text and "•" not in r.text

    async def check(value):
        r = await api.post(f"/api/v1/public/cards/{card['slug']}/check", json={"value": value})
        return r.json()["match"]

    assert await check(BIZ_SHOWN) is True
    assert await check("+216 29 000 111") is False


async def test_card_check_matches_business_number_even_unlinked(api, sms, session, verified_stores):
    """A moderator unlinking the edge doesn't make the card deny the store's own
    published number."""
    owner, headers = await make_user(session, OWNER)
    store = await verified_stores.add(owner.id)
    await publish(api, sms, headers, store)
    biz = await phone_ident(session, BIZ)
    edge = await edge_between(session, store.identifier_id, biz.id)
    await IdentityService(session, get_crypto()).remove_edge(edge.id, reason="test")
    await session.commit()
    card = (await api.post("/api/v1/stores/cards", json={}, headers=headers)).json()
    r = await api.post(f"/api/v1/public/cards/{card['slug']}/check", json={"value": BIZ})
    assert r.json()["match"] is True


async def test_permissions_and_errors(api, sms, session, redis, verified_stores):
    owner, headers = await make_user(session, OWNER)
    _, other_headers = await make_user(session, OTHER)
    store = await verified_stores.add(owner.id)

    r = await api.post(url(store, "/start"), json={"phone": BIZ})
    assert r.status_code == 401
    r = await api.post(url(store, "/start"), json={"phone": BIZ}, headers=other_headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "not_store_owner"
    r = await api.delete(url(store), headers=other_headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "not_store_owner"
    r = await api.post(url(uuid.uuid4(), "/start"), json={"phone": BIZ}, headers=headers)
    assert r.status_code == 404
    r = await api.post(url(store, "/start"), json={"phone": "+33 6 12 34 56 78"}, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "phone_not_tunisian"
    r = await api.post(
        url(store, "/verify"), json={"phone": "+33612345678", "code": "123456"}, headers=headers
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "phone_not_tunisian"
    r = await api.delete(url(store), headers=headers)
    assert r.status_code == 404  # nothing published yet
    assert sms.sent == []

    # Not requested / a code of another purpose (sign-in) doesn't work here.
    body = {"phone": BIZ, "code": "123456"}
    r = await api.post(url(store, "/verify"), json=body, headers=headers)
    assert r.status_code == 401 and r.json()["error"]["code"] == "otp_invalid"
    auth = AuthService(session, redis, get_crypto(), sms, get_settings())
    await auth.send_phone_code(BIZ, "login", None)
    await session.commit()
    r = await api.post(
        url(store, "/verify"), json={"phone": BIZ, "code": sms.last_code()}, headers=headers
    )
    assert r.status_code == 401 and r.json()["error"]["code"] == "otp_invalid"

    # Only the store's owner can use a code; wrong codes lock it.
    await api.post(url(store, "/start"), json={"phone": BIZ}, headers=headers)
    good = sms.last_code()
    r = await api.post(
        url(store, "/verify"), json={"phone": BIZ, "code": good}, headers=other_headers
    )
    assert r.status_code == 403
    wrong = "000000" if good != "000000" else "111111"
    for _ in range(get_settings().otp_max_attempts):
        r = await api.post(
            url(store, "/verify"), json={"phone": BIZ, "code": wrong}, headers=headers
        )
        assert r.json()["error"]["code"] == "otp_invalid"
    r = await api.post(url(store, "/verify"), json={"phone": BIZ, "code": good}, headers=headers)
    assert r.status_code == 401 and r.json()["error"]["code"] == "otp_locked"
    assert await session.scalar(select(StoreBusinessPhone)) is None


async def test_lapsed_owner_hidden_can_remove_but_not_publish(api, sms, session, verified_stores):
    owner, headers = await make_user(session, OWNER)
    store = await verified_stores.add(owner.id)
    await publish(api, sms, headers, store)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == store.id)
        .values(valid_until=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    phones = BusinessPhoneService(session, get_crypto())
    assert await phones.public_number([store.id]) is None  # hidden while lapsed
    r = await api.post("/api/v1/lookup/store", json={"url": store.url})
    assert r.json()["store"]["business_phone"] is None
    r = await api.post(url(store, "/start"), json={"phone": BIZ2}, headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "not_store_owner"

    # Re-verifying (period extended) shows it again; the owner can remove it anyway.
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == store.id)
        .values(valid_until=datetime.now(UTC) + timedelta(days=30))
    )
    await session.commit()
    assert await phones.public_number([store.id]) == BIZ_SHOWN
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == store.id)
        .values(valid_until=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    assert (await api.delete(url(store), headers=headers)).status_code == 204


async def test_replace_and_remove_keep_history_and_unlink(api, sms, session, verified_stores):
    owner, headers = await make_user(session, OWNER)
    store = await verified_stores.add(owner.id)
    await publish(api, sms, headers, store, BIZ)
    again = await publish(api, sms, headers, store, BIZ)  # same number: nothing changes
    assert again["business_phone"] == BIZ_SHOWN
    assert len(list(await session.scalars(select(StoreBusinessPhone)))) == 1

    body = await publish(api, sms, headers, store, BIZ2)
    assert body["business_phone"] == BIZ2_SHOWN
    first, second = await phone_ident(session, BIZ), await phone_ident(session, BIZ2)
    rows = {
        r.identifier_id: r
        for r in await session.scalars(
            select(StoreBusinessPhone).execution_options(populate_existing=True)
        )
    }
    assert rows[first.id].removed_reason == "replaced" and rows[first.id].removed_at
    assert rows[second.id].removed_at is None
    old_edge = await edge_between(session, store.identifier_id, first.id)
    assert old_edge.status == "removed" and old_edge.removed_at is not None
    assert (await edge_between(session, store.identifier_id, second.id)).status == "active"
    identity = IdentityService(session, get_crypto())
    store_cluster = await identity.cluster_id_of(store.identifier_id)
    assert await identity.cluster_id_of(first.id) != store_cluster  # split again
    r = await api.post("/api/v1/lookup/store", json={"url": store.url})
    assert r.json()["store"]["business_phone"] == BIZ2_SHOWN

    r = await api.delete(url(store), headers=headers)
    assert r.status_code == 204
    row = await session.get(StoreBusinessPhone, rows[second.id].id, populate_existing=True)
    assert row.removed_reason == "removed_by_owner" and row.removed_at
    edge = await edge_between(session, store.identifier_id, second.id)
    assert edge.status == "removed" and edge.removed_at is not None
    assert await identity.cluster_id_of(second.id) != store_cluster
    r = await api.post("/api/v1/lookup/store", json={"url": store.url})
    assert r.json()["store"]["business_phone"] is None
    assert (await api.delete(url(store), headers=headers)).status_code == 404
    assert len(list(await session.scalars(select(StoreBusinessPhone)))) == 2  # history


async def test_store_changing_hands_ends_the_number(api, sms, session, verified_stores):
    owner, headers = await make_user(session, OWNER)
    new_owner, new_headers = await make_user(session, OTHER)
    mod, _ = await make_user(session, MOD, role="moderator")
    store = await verified_stores.add(owner.id)
    await publish(api, sms, headers, store)
    card = (await api.post("/api/v1/stores/cards", json={}, headers=headers)).json()

    # The old owner's verification lapsed; a moderator verifies the new owner.
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == store.id)
        .values(valid_until=datetime.now(UTC) - timedelta(minutes=1))
    )
    challenge = OwnershipChallenge(
        user_id=new_owner.id,
        profile_id=store.id,
        code=new_code(),
        status="pending_review",
        method="screenshot",
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    session.add(challenge)
    await session.commit()
    await OwnershipService(session, get_crypto()).decide(mod, challenge.id, True, "Code in bio")
    await session.commit()

    row = await session.scalar(select(StoreBusinessPhone).execution_options(populate_existing=True))
    assert row.removed_reason == "owner_changed" and row.removed_at is not None
    biz = await phone_ident(session, BIZ)
    assert (await edge_between(session, store.identifier_id, biz.id)).status == "removed"
    r = await api.post("/api/v1/lookup/store", json={"url": store.url})
    assert r.json()["store"]["owner_verified"] is True
    assert r.json()["store"]["business_phone"] is None
    assert (await api.get(f"/api/v1/public/cards/{card['slug']}")).status_code == 404
    # The new owner starts with no number and can publish their own.
    [mine] = (await api.get("/api/v1/stores/mine", headers=new_headers)).json()
    assert mine["business_phone"] is None
    body = await publish(api, sms, new_headers, store, BIZ2)
    assert body["business_phone"] == BIZ2_SHOWN
    r = await api.delete(url(store), headers=headers)
    assert r.status_code == 403  # the old owner has no say anymore
