import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.identity import Profile
from app.models.images import Notification
from app.models.impact import LookalikeCheck
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.services.identity.service import IdentityService
from app.services.lookalike.notices import KIND, run_lookalike_notices
from app.services.lookalike.service import find_lookalikes
from app.services.ownership import new_code

OWNER, OTHER_OWNER = "98765411", "98765412"
REAL = "https://www.instagram.com/chic.store.demo/"
COPY = "instagram.com/chic.store.demo.tn"
UNRELATED = "instagram.com/totally.other.shop"


async def verified_page(session, user_id: str, url: str) -> Profile:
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
            started_at=now - timedelta(days=40),
            valid_until=now + timedelta(days=60),
        )
    )
    await session.commit()
    return profile


async def lookup(api, url: str) -> dict:
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def checks(session, source: str) -> int:
    return await session.scalar(
        select(func.count()).select_from(LookalikeCheck).where(LookalikeCheck.source == source)
    )


async def test_a_lookalike_page_names_the_verified_store_it_is_not_linked_to(api, signup, session):
    _, owner = await signup(OWNER)
    real = await verified_page(session, owner, REAL)

    body = await lookup(api, COPY)
    assert body["store"]["owner_verified"] is False
    assert body["lookalikes"] == [
        {
            "platform": "instagram",
            "handle": "chic.store.demo",
            "name": None,
            "verification_kind": "social",
            "store_slug": None,
            "url": real.url,
        }
    ]
    assert "score" not in body["lookalikes"][0]
    assert (await lookup(api, "instagram.com/ch1c_store_demo"))["lookalikes"]
    assert (await lookup(api, REAL))["lookalikes"] == []
    assert (await lookup(api, UNRELATED))["lookalikes"] == []
    assert await checks(session, "lookup") == 2
    row = await session.scalar(select(LookalikeCheck).limit(1))
    assert row.verified_profile_id == real.id and len(row.page_hmac) == 32


async def test_a_page_in_the_same_identity_group_gets_no_band(api, signup, session):
    _, owner = await signup(OWNER)
    real = await verified_page(session, owner, REAL)
    identity = IdentityService(session, get_crypto())
    copy, _ = await identity.add("profile", COPY)
    edge = await identity.add_edge(
        copy.id, real.identifier_id, "same_account", respect_removed=False
    )
    if edge.status == "suggested":
        await identity.confirm_edge(edge.id, reason="same owner", actor_id=None)
    await session.commit()

    assert (await lookup(api, COPY))["lookalikes"] == []
    assert await checks(session, "lookup") == 0


async def test_one_band_per_owner_and_the_closest_first(api, signup, session):
    _, owner = await signup(OWNER)
    _, other = await signup(OTHER_OWNER)
    await verified_page(session, owner, REAL)
    await verified_page(session, owner, "https://www.facebook.com/chic.store.demo")
    await verified_page(session, other, "https://www.instagram.com/chic.store.demos.shop")

    found = await find_lookalikes(session, ["chic.store.demo.tn"])
    assert len(found) == 2
    assert {m.page.owner_id for m in found} == {uuid.UUID(owner), uuid.UUID(other)}
    assert found[0].score >= found[1].score


async def card_slug(api, headers) -> str:
    r = await api.post("/api/v1/stores/cards", json={}, headers=headers)
    assert r.status_code in (200, 201), r.text
    return r.json()["slug"]


async def card_check(api, slug: str, value: str) -> dict:
    r = await api.post(f"/api/v1/public/cards/{slug}/check", json={"value": value})
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_card_check_names_the_store_a_lookalike_page_copies(api, signup, session):
    headers, owner = await signup(OWNER)
    await verified_page(session, owner, REAL)
    slug = await card_slug(api, headers)

    copy = await card_check(api, slug, COPY)
    assert copy["match"] is False
    assert copy["lookalike"]["handle"] == "chic.store.demo"
    assert copy["lookalike"]["platform"] == "instagram"
    assert await card_check(api, slug, REAL) == {"match": True, "lookalike": None}
    assert await card_check(api, slug, UNRELATED) == {"match": False, "lookalike": None}
    assert (await card_check(api, slug, "22 333 444"))["lookalike"] is None
    assert await checks(session, "card") == 1


async def test_the_owner_hears_once_a_week(api, signup, session):
    _, owner = await signup(OWNER)
    await verified_page(session, owner, REAL)
    for _ in range(3):
        await lookup(api, COPY)
    await lookup(api, "instagram.com/chic_store_demo_officiel")

    today = datetime.now(TUNIS)
    monday = (today + timedelta(days=7 - today.weekday())).replace(
        hour=10, minute=0, second=0, microsecond=0
    )
    assert await run_lookalike_notices(session, now=monday.replace(hour=9)) == 0
    assert await run_lookalike_notices(session, now=monday) == 1
    assert await run_lookalike_notices(session, now=monday) == 0
    await session.commit()

    notice = await session.scalar(select(Notification).where(Notification.kind == KIND))
    assert notice.user_id == uuid.UUID(owner)
    assert notice.payload["checks"] == 4 and notice.payload["pages"] == 2
    assert notice.payload["store"] == {"platform": "instagram", "handle": "chic.store.demo"}
    assert notice.payload["examples"] == []
    r = await api.get("/api/v1/me/notifications", headers=(await signup(OWNER))[0])
    assert r.status_code == 200, r.text
    assert any(n["kind"] == KIND for n in r.json())
