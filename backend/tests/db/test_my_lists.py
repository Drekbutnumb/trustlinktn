"""The user's own lists: sanctions, store verifications, notifications (paged), and the
public store ratings pages."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models.commerce import StoreRating
from app.models.images import Notification
from app.services.paging import encode_cursor
from tests.db.test_admin import with_role
from tests.db.test_credibility_appeals import appeal, staff
from tests.db.test_ownership import screenshot, start

USER, MOD1, ADMIN, OWNER = "22111111", "22000002", "22000009", "98765432"


async def sanction(api, headers, user_id, kind, days=None):
    r = await api.post(
        f"/api/v1/moderation/users/{user_id}/sanctions",
        json={"kind": kind, "reason": "Several claims without evidence", "days": days},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    return r.json()


# ---------- GET /me/sanctions ----------


async def test_my_sanctions_active_past_and_appealable(api, signup, session):
    mod, _ = await staff(signup, session, MOD1)
    user, user_id = await signup(USER)
    assert (await api.get("/api/v1/me/sanctions", headers=user)).json() == []

    lookups = await sanction(api, mod, user_id, "lookups_suspended")
    filing = await sanction(api, mod, user_id, "filing_suspended", days=30)
    await api.post(
        f"/api/v1/moderation/sanctions/{lookups['id']}/lift",
        json={"reason": "Lifted after review"},
        headers=mod,
    )
    await appeal(api, user, "sanction", filing["id"])

    r = await api.get("/api/v1/me/sanctions", headers=user)
    assert r.status_code == 200, r.text
    got = {s["id"]: s for s in r.json()}
    assert [s["id"] for s in r.json()] == [filing["id"], lookups["id"]]  # newest first
    now_filing, past = got[filing["id"]], got[lookups["id"]]
    assert now_filing["kind"] == "filing_suspended" and now_filing["source"] == "staff"
    assert now_filing["reason"] == "Several claims without evidence"
    assert now_filing["active"] is True and now_filing["ends_at"] is not None
    assert now_filing["appealable"] is False  # already appealed
    assert now_filing["appeal_status"] == "open" and now_filing["appeal_id"]
    assert past["active"] is False and past["lifted_at"] is not None
    assert past["appealable"] is False and past["appeal_id"] is None
    assert "created_by" not in now_filing and "lift_reason" not in past  # never who / notes

    # The user is told (the bell), with the id to find it.
    kinds = [
        (n.kind, n.payload)
        for n in await session.scalars(
            select(Notification)
            .where(Notification.user_id == uuid.UUID(user_id))
            .order_by(Notification.created_at)
        )
    ]
    assert ("sanction.imposed", {"sanction_id": filing["id"], "kind": "filing_suspended"}) in kinds

    # Someone else never sees them.
    other, _ = await signup(OWNER)
    assert (await api.get("/api/v1/me/sanctions", headers=other)).json() == []


async def test_suspended_account_finds_its_sanction_to_appeal(api, signup, session):
    admin, _ = await with_role(signup, session, ADMIN, "admin")
    user, user_id = await signup(USER)
    suspended = await sanction(api, admin, user_id, "account_suspended", days=7)
    user, _ = await signup(USER)  # suspension signs out everywhere; sign in again

    [item] = (await api.get("/api/v1/me/sanctions", headers=user)).json()
    assert item["id"] == suspended["id"] and item["appealable"] is True
    r = await appeal(api, user, "sanction", item["id"])
    assert r.status_code == 201, r.text


# ---------- GET /me/ownership-challenges ----------


async def test_my_store_verifications(api, signup, session):
    mod, _ = await staff(signup, session, MOD1)
    owner, _ = await signup(OWNER)
    assert (await api.get("/api/v1/me/ownership-challenges", headers=owner)).json() == []

    first = (await start(api, owner)).json()["challenge"]
    await screenshot(api, owner, first["id"])
    await api.post(
        f"/api/v1/moderation/ownership/{first['id']}/decision",
        json={"decision": "reject", "reason": "Code not visible"},
        headers=mod,
    )
    second = (await start(api, owner, "https://www.tiktok.com/@chic.store.tn")).json()

    r = await api.get("/api/v1/me/ownership-challenges", headers=owner)
    assert r.status_code == 200, r.text
    items = r.json()
    assert [c["id"] for c in items] == [second["challenge"]["id"], first["id"]]
    open_one, rejected = items
    assert open_one["status"] == "pending" and open_one["code"].startswith("TL-")
    assert open_one["store"] == second["store"] and open_one["expires_at"]
    assert open_one["appealable"] is False and open_one["decided_at"] is None
    assert "last_check_result" in open_one and open_one["instructions"]
    assert rejected["status"] == "rejected" and rejected["decision_reason"] == "Code not visible"
    assert rejected["appealable"] is True and rejected["appeal_id"] is None

    appeal_id = (await appeal(api, owner, "ownership_rejection", first["id"])).json()["id"]
    items = (await api.get("/api/v1/me/ownership-challenges", headers=owner)).json()
    assert (items[1]["appealable"], items[1]["appeal_id"]) == (False, appeal_id)

    # Only mine.
    other, _ = await signup(USER)
    assert (await api.get("/api/v1/me/ownership-challenges", headers=other)).json() == []


# ---------- notifications: pages, read-all ----------


async def add_notifications(session, user_id, n):
    """n notifications a minute apart; the first two share one instant (keyset tie)."""
    base = datetime.now(UTC) - timedelta(hours=1)
    session.add_all(
        Notification(
            user_id=uuid.UUID(user_id),
            kind="claim.response",
            payload={"i": i},
            created_at=base + timedelta(minutes=max(i, 1)),
        )
        for i in range(n)
    )
    await session.commit()


async def test_notifications_pages_and_read_all(api, signup, session):
    user, user_id = await signup(USER)
    await add_notifications(session, user_id, 7)

    seen, cursor, pages = [], None, 0
    while True:
        params = {"limit": 3} | ({"cursor": cursor} if cursor else {})
        r = await api.get("/api/v1/me/notifications", params=params, headers=user)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["unread_count"] == 7
        seen += [n["payload"]["i"] for n in body["items"]]
        pages += 1
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert pages == 3 and sorted(seen) == list(range(7)) and len(seen) == 7
    assert seen[:5] == [6, 5, 4, 3, 2]  # newest first (0 and 1 share a timestamp)

    # Without paging parameters: the older plain list (latest 100).
    old = (await api.get("/api/v1/me/notifications", headers=user)).json()
    assert isinstance(old, list) and len(old) == 7

    r = await api.get("/api/v1/me/notifications", params={"cursor": "bad!"}, headers=user)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_cursor"

    other, other_id = await signup(OWNER)
    await add_notifications(session, other_id, 2)
    r = await api.post("/api/v1/me/notifications/read-all", headers=user)
    assert r.status_code == 200 and r.json() == {"marked": 7, "unread_count": 0}
    page = (await api.get("/api/v1/me/notifications?limit=20", headers=user)).json()
    assert page["unread_count"] == 0 and all(n["read"] for n in page["items"])
    assert (await api.get("/api/v1/me", headers=user)).json()["unread_notifications"] == 0
    # Only mine were marked.
    assert (await api.get("/api/v1/me", headers=other)).json()["unread_notifications"] == 2
    r = await api.post("/api/v1/me/notifications/read-all", headers=user)
    assert r.json()["marked"] == 0


# ---------- public store ratings: next_cursor ----------


async def test_public_ratings_pages_with_cursor(api, signup, session, verified_stores):
    _, owner_id = await signup(OWNER)
    store = await verified_stores.add(owner_id)
    _, buyer_id = await signup(USER)
    base = datetime.now(UTC) - timedelta(days=40)
    for i in range(5):
        session.add(
            StoreRating(
                profile_id=store.id,
                rater_user_id=uuid.UUID(buyer_id),
                proof_type="receipt_photo",
                matches_photos=5,
                delivery_time=4,
                communication=5,
                packaging=3,
                comment=f"rating {i}",
                status="published",
                # 0 and 1 in the same instant: the id breaks the tie.
                created_at=base + timedelta(days=max(i, 1)),
            )
        )
    session.add(
        StoreRating(
            profile_id=store.id,
            rater_user_id=uuid.UUID(buyer_id),
            proof_type="receipt_photo",
            matches_photos=1,
            delivery_time=1,
            communication=1,
            packaging=1,
            status="pending",  # never listed
        )
    )
    await session.commit()

    seen, cursor = [], None
    while True:
        params = {"url": store.url, "limit": 2} | ({"cursor": cursor} if cursor else {})
        r = await api.get("/api/v1/public/stores/ratings", params=params)
        assert r.status_code == 200, r.text
        body = r.json()
        seen += [x["comment"] for x in body["items"]]
        assert all("rater" not in str(x) for x in body["items"])
        cursor = body["next_cursor"]
        if cursor is None:
            break
    assert len(seen) == 5 and set(seen) == {f"rating {i}" for i in range(5)}
    assert seen[:3] == ["rating 4", "rating 3", "rating 2"]

    # A cursor past the last item: an empty last page.
    last = await session.scalar(
        select(StoreRating)
        .where(StoreRating.status == "published")
        .order_by(StoreRating.created_at, StoreRating.id)
    )
    params = {"url": store.url, "cursor": encode_cursor(last.created_at, last.id)}
    body = (await api.get("/api/v1/public/stores/ratings", params=params)).json()
    assert body == {"items": [], "next_cursor": None}

    r = await api.get("/api/v1/public/stores/ratings", params={"url": store.url, "cursor": "x"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_cursor"
