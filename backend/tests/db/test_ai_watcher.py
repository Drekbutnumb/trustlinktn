"""Platform watcher (alerts, briefing) and community AI (accusation, price, photo flags)."""

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.ai import WatcherAlert
from app.models.claims import Claim
from app.models.community import Comment, Community, ContentReport, Media, Post, Reaction
from app.models.identity import Profile
from app.models.system import OutboxJob, Setting
from app.models.users import User
from app.services import outbox
from app.services.ai import community_ai, internal, watcher
from app.services.identity.service import IdentityService
from tests.db.test_moderation import staff

SELLER = "98765432"
MOD = "22000002"
PHONES = ["22111111", "22222222", "22333333", "22444444", "22555555"]


# ---------- helpers ----------


async def users(signup, n: int) -> list[uuid.UUID]:
    return [uuid.UUID((await signup(p))[1]) for p in PHONES[:n]]


async def target(session, value=SELLER, type_code="phone"):
    ident, _ = await IdentityService(session, get_crypto()).add(type_code, value)
    cluster = await IdentityService(session, get_crypto()).cluster_id_of(ident.id)
    return ident, cluster


def claim_row(claimant, ident, cluster, **extra) -> Claim:
    return Claim(
        title="Bag not as shown",
        direction="buyer_to_seller",
        claimant_user_id=claimant,
        target_identifier_id=ident.id,
        target_cluster_id=cluster,
        incident_date=date.today(),
        **extra,
    )


async def run(session) -> dict:
    summary = await watcher.run(session)
    await session.commit()
    return summary


async def open_alerts(session) -> dict[str, WatcherAlert]:
    rows = await session.scalars(select(WatcherAlert).where(WatcherAlert.resolved_at.is_(None)))
    return {a.kind: a for a in rows}


async def community(session) -> Community:
    c = Community(slug=f"c-{uuid.uuid4().hex[:8]}", name="Fashion")
    session.add(c)
    await session.flush()
    return c


def post_row(c: Community, author, **extra) -> Post:
    return Post(
        community_id=c.id,
        author_user_id=author,
        kind=extra.pop("kind", "discussion"),
        title=extra.pop("title", "Where to buy a leather bag?"),
        body=extra.pop("body", "Looking for a real leather bag in Tunis."),
        **extra,
    )


# ---------- watcher ----------


async def test_spike_and_new_account_filings(signup, session):
    claimants = await users(signup, 3)
    ident, cluster = await target(session)
    session.add_all([claim_row(u, ident, cluster) for u in claimants])
    await session.commit()

    summary = await run(session)
    assert summary["raised"] == 2
    alerts = await open_alerts(session)
    spike, sybil = alerts["claim_spike"], alerts["sybil_filing"]
    assert (spike.subject_type, spike.subject_id, spike.severity) == (
        "cluster",
        cluster,
        "attention",
    )
    assert spike.detail["claims_24h"] == 3 and spike.detail["target"] == "+216 •••••432"
    assert sybil.detail["new_accounts"] == 3 and len(sybil.detail["claim_ids"]) == 3

    again = await run(session)  # deduplicated while open
    assert (again["raised"], again["updated"]) == (0, 2)
    assert await session.scalar(select(func.count()).select_from(WatcherAlert)) == 2

    # Resolved: not raised again during the cooldown.
    admin = await session.get(User, claimants[0])
    await watcher.resolve(session, admin, spike.id, "looked at it")
    await session.commit()
    third = await run(session)
    assert third["raised"] == 0
    assert set(await open_alerts(session)) == {"sybil_filing"}


async def test_old_accounts_with_a_normal_baseline_raise_nothing(signup, session):
    claimants = await users(signup, 3)
    await session.execute(update(User).values(created_at=datetime.now(UTC) - timedelta(days=90)))
    ident, cluster = await target(session)
    session.add_all([claim_row(u, ident, cluster) for u in claimants])
    # 14-day baseline of 2 claims a day: 3 today is no spike.
    old = datetime.now(UTC) - timedelta(days=3)
    for i in range(28):
        session.add(
            claim_row(claimants[i % 3], ident, cluster, created_at=old, status="unanswered")
        )
    await session.commit()
    await run(session)
    assert await open_alerts(session) == {}


async def test_vote_ring_stops_counting(signup, session):
    author, v1, v2, v3, honest = await users(signup, 5)
    c = await community(session)
    posts = [post_row(c, author, upvote_count=4, title=f"Post {i}") for i in range(3)]
    other = post_row(c, v1, title="Someone else's post", upvote_count=1)
    session.add_all([*posts, other])
    await session.flush()
    for voter in (v1, v2, v3):
        for p in posts:
            session.add(Reaction(user_id=voter, target_type="post", target_id=p.id, kind="upvote"))
    # An ordinary member: votes spread over several authors, stays counted.
    session.add(Reaction(user_id=honest, target_type="post", target_id=posts[0].id, kind="upvote"))
    session.add(Reaction(user_id=honest, target_type="post", target_id=other.id, kind="upvote"))
    await session.commit()

    await run(session)
    ring = (await open_alerts(session))["vote_ring"]
    assert (ring.subject_type, ring.subject_id) == ("user", author)
    assert sorted(ring.detail["accounts"]) == sorted(str(v) for v in (v1, v2, v3))
    assert ring.detail["reactions_uncounted"] == 9
    uncounted = await session.scalar(select(func.count()).where(Reaction.counted.is_(False)))
    assert uncounted == 9
    counts = {
        p.title: p.upvote_count
        for p in await session.scalars(select(Post).execution_options(populate_existing=True))
    }
    assert counts == {"Post 0": 1, "Post 1": 0, "Post 2": 0, "Someone else's post": 1}


async def test_condition_alerts_resolve_themselves(signup, session):
    [claimant] = await users(signup, 1)
    old = datetime.now(UTC) - timedelta(days=3)
    session.add_all(
        [
            OutboxJob(
                job_type="claim.approved",
                payload={"claim_id": "x"},
                attempts=outbox.MAX_ATTEMPTS,
                last_error="worker: boom",
            ),
            OutboxJob(job_type="profile.snapshot", payload={"profile_id": "x"}, created_at=old),
        ]
    )
    ident, cluster = await target(session)
    session.add(claim_row(claimant, ident, cluster, created_at=old))
    await session.commit()

    await run(session)
    alerts = await open_alerts(session)
    assert {"outbox_failing", "outbox_stuck", "claims_backlog"} <= set(alerts)
    assert alerts["outbox_failing"].detail["by_type"] == {"claim.approved": 1}
    assert alerts["claims_backlog"].detail["waiting"] == 1

    await session.execute(update(OutboxJob).values(dispatched_at=datetime.now(UTC)))
    await session.execute(update(Claim).values(status="awaiting_response", visibility="public"))
    await session.commit()
    summary = await run(session)
    assert summary["resolved"] == 3
    rows = (await session.scalars(select(WatcherAlert))).all()
    assert all(a.resolved_at and a.detail["auto_resolved"] for a in rows)


async def test_watcher_api_and_briefing(api, signup, session):
    claimants = await users(signup, 3)
    ident, cluster = await target(session)
    session.add_all([claim_row(u, ident, cluster) for u in claimants])
    session.add(Setting(key="ai_external_enabled", value=False))  # no network in tests
    await session.commit()
    mod, mod_id = await staff(signup, session, MOD)
    member, _ = await signup(PHONES[3])

    assert (await api.get("/api/v1/ai/admin/watcher", headers=member)).status_code == 403
    r = await api.post("/api/v1/ai/admin/watcher/run", headers=mod)
    assert r.status_code == 200 and r.json()["raised"] == 2
    page = (await api.get("/api/v1/ai/admin/watcher?limit=1", headers=mod)).json()
    assert len(page["items"]) == 1 and page["next_cursor"]
    rest = (
        await api.get(f"/api/v1/ai/admin/watcher?limit=1&cursor={page['next_cursor']}", headers=mod)
    ).json()
    assert len(rest["items"]) == 1 and rest["next_cursor"] is None
    alert_id = page["items"][0]["id"]

    briefing = (await api.get("/api/v1/ai/admin/briefing", headers=mod)).json()
    assert briefing["engine"] == "rules"
    assert "watcher alert(s) need attention" in briefing["text"]
    assert briefing["stats"]["claims_filed_24h"] == 3
    assert len(briefing["first_alert_ids"]) == 2

    r = await api.post(
        f"/api/v1/ai/admin/watcher/{alert_id}/resolve", json={"note": "checked"}, headers=mod
    )
    assert r.status_code == 200 and r.json()["resolved_by"] == mod_id
    r = await api.post(f"/api/v1/ai/admin/watcher/{alert_id}/resolve", json={}, headers=mod)
    assert r.json()["error"]["code"] == "already_resolved"
    resolved = (await api.get("/api/v1/ai/admin/watcher?status=resolved", headers=mod)).json()
    assert [a["id"] for a in resolved["items"]] == [alert_id]


# ---------- community AI ----------


@pytest.fixture
def accusation_model(monkeypatch):
    """a2's model, pinned: texts with "nassab" accuse, "7mar" insults."""

    async def fixed(session, text, **kw):
        if "nassab" in text:
            return internal.Prediction("accusation", 0.93, ["nassab"], "accusation@v1")
        if "7mar" in text:
            return internal.Prediction("insult", 0.88, ["7mar"], "accusation@v1")
        return internal.Prediction("neutral", 0.97, [], "accusation@v1")

    monkeypatch.setattr(internal, "detect_accusation", fixed)


async def ai_reports(session):
    return (
        await session.execute(
            select(ContentReport.target_type, ContentReport.reason_code, ContentReport.status)
            .where(ContentReport.source == "ai")
            .order_by(ContentReport.created_at)
        )
    ).all()


async def test_accusations_become_ai_reports(signup, session, accusation_model):
    [author] = await users(signup, 1)
    c = await community(session)
    post = post_row(c, author, body="Ma techrich menou, rahou nassab")
    fine = post_row(c, author, title="Nice shop", body="Fast delivery, thanks")
    session.add_all([post, fine])
    await session.flush()
    comment = Comment(post_id=fine.id, author_user_id=author, body="enti 7mar")
    session.add(comment)
    await session.commit()

    assert await community_ai.analyze_post(session, post.id) == "done"
    assert await community_ai.analyze_post(session, fine.id) == "done"
    assert await community_ai.analyze_comment(session, comment.id) == "done"
    await session.commit()
    assert await ai_reports(session) == [
        ("post", "accusation", "open"),
        ("comment", "offensive", "open"),
    ]
    await session.refresh(post)
    assert post.status == "visible"  # the AI never hides anything
    assert post.ai_facts["flags"][0]["code"] == "accusation"
    await session.refresh(fine)
    assert fine.ai_facts is None
    # Re-running (e.g. an edit) doesn't file the same report twice.
    await community_ai.analyze_post(session, post.id)
    await session.commit()
    assert len(await ai_reports(session)) == 2


async def test_price_fact_needs_enough_similar_posts(signup, session, monkeypatch):
    author, *others = await users(signup, 4)
    c = await community(session)
    stores = []
    for i in range(4):
        ident, _ = await target(
            session, f"https://www.instagram.com/bags_store_{i}/", type_code="profile"
        )
        stores.append(
            await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        )
    post = post_row(
        c, author, kind="store_post", store_profile_id=stores[0].id, price=Decimal("40")
    )
    similar = [
        post_row(
            c, others[i], kind="store_post", store_profile_id=stores[i + 1].id, price=Decimal(p)
        )
        for i, p in enumerate(("100", "110", "120"))
    ]
    session.add_all([post, *similar])
    await session.commit()

    found = [internal.SimilarItem(p.id, 0.8, p.title) for p in similar]

    async def fake_similar(session, kind, text, **kw):
        assert kind == "posts" and kw["post_kind"] == "store_post"
        return found

    monkeypatch.setattr(internal, "similar", fake_similar)
    await community_ai.analyze_post(session, post.id)
    await session.commit()
    await session.refresh(post)
    assert post.ai_facts["price"] == {
        "below_similar_pct": 64,
        "similar_count": 3,
        "median_price": "110.000",
        "currency": "TND",
    }
    found.pop()  # only 2 comparable posts: no fact
    await community_ai.analyze_post(session, post.id)
    await session.commit()
    await session.refresh(post)
    assert post.ai_facts is None


async def test_price_fact_ignores_dissimilar_or_far_priced_posts(signup, session, monkeypatch):
    """A public fact: only posts similar enough (ai_price_min_similarity, not the generic
    0.12) and priced within 5x / 0.2x of the post count as comparables (finding 4)."""
    author, *others = await users(signup, 4)
    c = await community(session)
    stores = []
    for i in range(4):
        ident, _ = await target(
            session, f"https://www.instagram.com/case_store_{i}/", type_code="profile"
        )
        stores.append(
            await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        )
    post = post_row(
        c, author, kind="store_post", store_profile_id=stores[0].id, price=Decimal("25")
    )
    phones = [
        post_row(
            c, others[i], kind="store_post", store_profile_id=stores[i + 1].id, price=Decimal(p)
        )
        for i, p in enumerate(("2900", "3100", "3300"))
    ]
    session.add_all([post, *phones])
    await session.commit()
    asked = []
    found: list = []

    async def fake_similar(session, kind, text, **kw):
        asked.append(kw["min_score"])
        return found  # a search that ignores min_score: the fact filters again

    monkeypatch.setattr(internal, "similar", fake_similar)

    async def price_after_analysis():
        await community_ai.analyze_post(session, post.id)
        await session.commit()
        await session.refresh(post)
        return (post.ai_facts or {}).get("price")

    # Dissimilar posts (cosine 0.2, above the generic 0.12): not comparables.
    found[:] = [internal.SimilarItem(p.id, 0.2, p.title) for p in phones]
    assert await price_after_analysis() is None
    assert asked == [0.35]
    # Similar words but priced over 5x the post (a phone vs its case): not comparables.
    found[:] = [internal.SimilarItem(p.id, 0.8, p.title) for p in phones]
    assert await price_after_analysis() is None
    # Within the band: the fact is shown.
    for p, price in zip(phones, ("40", "45", "50"), strict=True):
        p.price = Decimal(price)
    await session.commit()
    assert (await price_after_analysis())["below_similar_pct"] == 44


async def test_stolen_photo_flags_the_post(signup, session, accusation_model):
    [author] = await users(signup, 1)
    c = await community(session)
    post = post_row(c, author, title="New bags", body="Leather bags 40 DT")
    session.add(post)
    await session.flush()
    media = Media(
        uploader_user_id=author,
        post_id=post.id,
        storage_key=f"media/{author}/{uuid.uuid4()}",
        mime="image/jpeg",
        size_bytes=100,
        status="ready",
        facts={
            "registered_original_of": {
                "platform": "instagram",
                "handle": "real.bags.tn",
                "url": "https://www.instagram.com/real.bags.tn/",
            }
        },
    )
    session.add(media)
    await session.commit()

    assert await community_ai.analyze_media(session, media.id) == "done"
    await session.commit()
    assert await ai_reports(session) == [("post", "scam_ad", "open")]
    await community_ai.analyze_post(session, post.id)  # post_created after media_ready
    await community_ai.analyze_media(session, media.id)
    await session.commit()
    assert len(await ai_reports(session)) == 1
    await session.refresh(post)
    [flag] = post.ai_facts["flags"]
    assert flag["code"] == "photo_seen_elsewhere" and flag["matches"][0]["handle"] == "real.bags.tn"
    note = await session.scalar(select(ContentReport.note))
    assert "real.bags.tn" in note


async def test_community_jobs_are_dispatched(session):
    ids = {k: str(uuid.uuid4()) for k in ("post_id", "comment_id", "media_id")}
    session.add_all(
        [
            OutboxJob(job_type="community.post_created", payload={"post_id": ids["post_id"]}),
            OutboxJob(
                job_type="community.comment_created", payload={"comment_id": ids["comment_id"]}
            ),
            OutboxJob(job_type="community.media_ready", payload={"media_id": ids["media_id"]}),
        ]
    )
    await session.commit()
    calls = []

    async def enqueue(function, **kwargs):
        kwargs.pop("_job_id")
        calls.append((function, kwargs))

    assert await outbox.dispatch(session, enqueue) == 3
    assert sorted(calls) == sorted(
        [
            ("community_post_ai_job", {"post_id": ids["post_id"]}),
            ("community_comment_ai_job", {"comment_id": ids["comment_id"]}),
            ("community_media_ai_job", {"media_id": ids["media_id"]}),
        ]
    )
