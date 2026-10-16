"""A store's linked pages elsewhere (decided 2026-10-16: one rule for both kinds of store): a store
born on TrustLinkTN verifies its Instagram / Facebook page with the same code as any store; the
page then leads to the store (its page, its confirmed accounts), and verifying one more page never
changes which store the account runs."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.commerce import TrustCard
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.identity.service import IdentityService
from app.services.my_store import resolve_my_store
from app.services.native_store import NativeStoreService
from app.services.ownership import new_code

API = "/api/v1"
OWNER, SOCIAL_OWNER = "98450120", "98450121"
INSTAGRAM = "https://www.instagram.com/nour.bijoux.demo/"
FACEBOOK = "https://www.facebook.com/nour.bijoux.demo"


async def verify_page(session, user_id: str, url: str, days_ago: int = 3) -> Profile:
    """The owner proved the page with its code (as OwnershipService grants it)."""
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
            started_at=now - timedelta(days=days_ago),
            valid_until=now + timedelta(days=60),
            verification_kind="social",
        )
    )
    await session.commit()
    return profile


async def open_store(session, profile_id: uuid.UUID) -> StoreDetails:
    details = await session.scalar(
        select(StoreDetails).where(StoreDetails.profile_id == profile_id)
    )
    details.status = "open"
    details.opened_at = datetime.now(UTC)
    await session.commit()
    return details


async def test_a_store_born_here_links_its_instagram(api, signup, session):
    _, user_id = await signup(OWNER)
    user = await session.get(User, uuid.UUID(user_id))
    user.email_verified_at = datetime.now(UTC)  # its e-mail confirmed: verified at birth
    born = await NativeStoreService(session, get_crypto()).create(user, "Nour Bijoux")
    await session.commit()
    details = await open_store(session, born.profile.id)
    page = await verify_page(session, user_id, INSTAGRAM)

    # the Instagram page leads to the store born here (a report, a dispute, a card link)
    r = await api.get(f"{API}/public/stores/by-profile/{page.id}")
    assert r.status_code == 200, r.text
    assert r.json() == {"slug": details.slug, "name": "Nour Bijoux", "linked": True}
    own = (await api.get(f"{API}/public/stores/by-profile/{born.profile.id}")).json()
    assert own == {"slug": details.slug, "name": "Nour Bijoux", "linked": False}

    # its page: "Vérifiée sur TrustLinkTN" and the Instagram it proved among its accounts
    store = (await api.get(f"{API}/public/stores/{details.slug}")).json()
    assert store["verification"]["kind"] == "native"
    assert [a["url"] for a in store["verification"]["accounts"]] == [INSTAGRAM]

    # the account still runs its store born here
    assert (await resolve_my_store(session, user)).profile.id == born.profile.id


async def test_a_page_without_its_owner_leads_nowhere(api, signup, session):
    """A page nobody holds now (no live ownership) is never linked to anyone's store."""
    ident, _ = await IdentityService(session, get_crypto()).add("profile", FACEBOOK)
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    await session.commit()
    r = await api.get(f"{API}/public/stores/by-profile/{profile.id}")
    assert r.status_code == 404 and r.json()["error"]["code"] == "store_not_found"


async def test_verifying_one_more_page_keeps_the_store(api, signup, session, verified_stores):
    """A store with a page elsewhere verifies a second page: Ma boutique stays on the page the
    store was set up on (its details, products), the new page is a linked one."""
    _, user_id = await signup(SOCIAL_OWNER)
    user = await session.get(User, uuid.UUID(user_id))
    first = await verified_stores.add(user_id, days_ago=40)
    session.add(
        StoreDetails(
            profile_id=first.id,
            owner_user_id=user.id,
            name="Nour Shop",
            slug="nour-shop",
            status="open",
            opened_at=datetime.now(UTC),
        )
    )
    await session.commit()
    second = await verify_page(session, user_id, FACEBOOK, days_ago=1)

    assert (await resolve_my_store(session, user)).profile.id == first.id
    r = await api.get(f"{API}/public/stores/by-profile/{second.id}")
    assert r.json() == {"slug": "nour-shop", "name": "Nour Shop", "linked": True}
    accounts = (await api.get(f"{API}/public/stores/nour-shop")).json()["verification"]["accounts"]
    assert {a["platform"] for a in accounts} == {"instagram", "facebook"}


async def _directory(api, **params) -> list[dict]:
    r = await api.get(f"{API}/directory/stores", params=params)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def test_the_directory_counts_proved_pages_for_both_kinds(
    api, signup, session, verified_stores
):
    """The directory's platform filter: a store is on a platform when its own page is there or
    its owner proved a page there now (the rehearsal: Safa Créations, born here with a proved
    Instagram page, was missing under "Instagram"). The card lists the proved pages."""
    _, native_id = await signup(OWNER)
    native_user = await session.get(User, uuid.UUID(native_id))
    native_user.email_verified_at = datetime.now(UTC)
    born = await NativeStoreService(session, get_crypto()).create(native_user, "Nour Bijoux")
    await session.commit()
    await open_store(session, born.profile.id)
    await verify_page(session, native_id, INSTAGRAM)

    _, social_id = await signup(SOCIAL_OWNER)
    social = await verified_stores.add(social_id, days_ago=40)  # its own page: Instagram
    await verify_page(session, social_id, FACEBOOK, days_ago=1)
    for profile, owner in ((born.profile, native_id), (social, social_id)):
        session.add(
            TrustCard(
                slug=uuid.uuid4().hex[:10], profile_id=profile.id, owner_user_id=uuid.UUID(owner)
            )
        )
    await session.commit()

    def ids(items: list[dict]) -> set[str]:
        return {i["profile_id"] for i in items}

    both = {str(born.profile.id), str(social.id)}
    assert ids(await _directory(api, platform="instagram")) == both
    assert ids(await _directory(api, platform="facebook")) == {str(social.id)}
    assert ids(await _directory(api, platform="trustlinktn")) == {str(born.profile.id)}
    assert await _directory(api, platform="tiktok") == []
    cards = {i["profile_id"]: i for i in await _directory(api)}
    assert [a["url"] for a in cards[str(born.profile.id)]["accounts"]] == [INSTAGRAM]
    assert {a["platform"] for a in cards[str(social.id)]["accounts"]} == {"instagram", "facebook"}

    # A page no longer held (the ownership ended) stops counting.
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.user_id == uuid.UUID(native_id))
        .where(OwnershipPeriod.profile_id != born.profile.id)
        .values(ended_at=datetime.now(UTC))
    )
    await session.commit()
    assert ids(await _directory(api, platform="instagram")) == {str(social.id)}
    assert (await _directory(api, platform="trustlinktn"))[0]["accounts"] == []
