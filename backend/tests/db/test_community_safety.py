"""Community safety (c3): text filters, posting limits, content reports, the moderators'
content queue and decisions."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models.community import Comment, Community, ContentReport, Post
from app.models.images import Notification
from app.models.system import AuditLog, Setting
from app.models.users import User, UserSanction
from app.services.ai.community_ai import photo_note
from app.services.community import filters
from app.services.community.filters import (
    ContentBlockedError,
    check_text,
    ensure_allowed,
    find_label_words,
    find_phone_numbers,
    normalize,
)
from app.services.community.limits import (
    AccountSuspendedError,
    CommunityRateLimitedError,
    PostingPausedError,
    check_posting,
    posting_status,
)
from app.services.community.moderation import ContentModerationService, report_from_ai
from app.services.settings import DEFAULTS

AUTHOR, R1, R2, R3, R4, MOD, MOD2 = (
    "22400001",
    "22400002",
    "22400003",
    "22400004",
    "22400005",
    "22400006",
    "22400007",
)
WORDS = DEFAULTS["label_words"]


# ---------- pure rules ----------


@pytest.mark.parametrize(
    "text,found",
    [
        ("call me 22 123 456", "22 123 456"),
        ("+216 98 765 432 please", "+216 98 765 432"),
        ("tel: ٢٢١٢٣٤٥٦", "٢٢١٢٣٤٥٦"),  # Arabic-Indic digits
        ("0021622123456", "0021622123456"),
        ("wa.me/21622123456", "21622123456"),
        ("2 2 1 2 3 4 5 6", "2 2 1 2 3 4 5 6"),
        ("22.123.456", "22.123.456"),
        ("22-12-34-56", "22-12-34-56"),
        ("num 22123456.", "22123456"),
        ("Tel22123456", "22123456"),  # glued to a phone keyword
        ("french 06 12 34 56 78", "06 12 34 56 78"),
    ],
)
def test_phone_numbers_are_found(text, found):
    spans = find_phone_numbers(text)
    assert [text[s:e] for s, e in spans] == [found]


@pytest.mark.parametrize(
    "text",
    [
        "delivered on 25.12.2024",
        "delivered on 25 12 2024",
        "tailles 40 42 44 46",
        "prix 20 30 40 50 dt",
        "collection 2023-2024",
        "prix 45.500 dt",
        "order 12345678",
        "https://www.facebook.com/profile.php?id=100083012345678",
        "tiktok.com/@shop/video/7234567890123456789",
        "1 250 000 millimes",
        "instagram.com/store_22123456 and REF22123456",  # part of a handle / a code
    ],
)
def test_not_phone_numbers(text):
    assert find_phone_numbers(text) == []


@pytest.mark.parametrize(
    "text,word",
    [
        ("This guy is a SCAMMER!!", "scammer"),
        ("des arnaqueurs partout", "arnaqueurs"),
        ("howa na9ab", "na9ab"),
        ("howa naqab", "naqab"),  # same word, q instead of 9
        ("ya 7alllab", "7alllab"),  # repeated letters
        ("النصابين هاذم", "النصابين"),  # prefix + plural
        ("نَصّـــاب", "نَصّـــاب"),  # diacritics + tatweel
        ("هي نصابة", "نصابة"),  # ta marbuta
        ("escroquerie totale", "escroquerie"),
    ],
)
def test_label_words_in_every_script(text, word):
    assert [w for w, _, _ in find_label_words(text, WORDS)] == [word]


def test_label_words_leave_ordinary_words_alone():
    assert find_label_words("the liaison is familiar, crocodile leather", WORDS) == []
    words, start, end = find_label_words("ok ya sarrak", WORDS)[0]
    assert (words, start, end) == ("sarrak", 6, 12)


def test_normalize_is_the_same_on_both_sides():
    assert normalize("Na9aaab 7allab") == normalize("naqab hallab") == "nakab halab"
    assert normalize("نَصّـــاب") == normalize("نصاب")


# ---------- helpers ----------


async def member(signup, session, phone, *, days_old=30, role=None):
    headers, uid = await signup(phone)
    values = {"created_at": datetime.now(UTC) - timedelta(days=days_old)}
    if role:
        values["role_code"] = role
    await session.execute(update(User).where(User.id == uid).values(**values))
    await session.commit()
    user = await session.get(User, uuid.UUID(uid), populate_existing=True)
    return headers, user


async def set_setting(session, key, value):
    session.add(Setting(key=key, value=value))
    await session.commit()


async def make_community(session, slug="safety"):
    community = Community(slug=slug, name=slug.title(), description="")
    session.add(community)
    await session.commit()
    return community


async def make_post(session, community, author, *, title="A question", body="Some text"):
    post = Post(
        community_id=community.id,
        author_user_id=author.id,
        kind="discussion",
        title=title,
        body=body,
    )
    session.add(post)
    community.post_count += 1
    await session.commit()
    return post


async def make_comment(session, post, author, parent=None, body="A comment"):
    comment = Comment(
        post_id=post.id,
        parent_id=parent.id if parent else None,
        depth=(parent.depth + 1) if parent else 0,
        author_user_id=author.id,
        body=body,
    )
    session.add(comment)
    post.comment_count += 1
    if parent is not None:
        parent.reply_count += 1
    await session.commit()
    return comment


async def report(api, headers, target_type, target_id, reason="spam", note=None):
    body = {"target_type": target_type, "target_id": str(target_id), "reason": reason}
    if note is not None:
        body["note"] = note
    return await api.post("/api/v1/content-reports", json=body, headers=headers)


async def kinds_for(session, user_id):
    rows = await session.scalars(
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at)
    )
    return [(n.kind, n.payload) for n in rows]


# ---------- text checks ----------


async def test_check_text_blocks_phone_then_labels_and_warn_mode(session):
    check = await check_text(session, "call 22 123 456, he is a scammer")
    assert check.blocked_code == filters.PHONE_BLOCKED
    assert check.suggest == "file_claim"  # label words too: point to a claim
    assert check.label_words == ["scammer"]
    assert check.spans == [(5, 15)]

    check = await check_text(session, "Beware: this seller is a na9ab")
    assert check.blocked_code == filters.ACCUSATION_BLOCKED
    assert check.suggest == "file_claim"
    assert "na9ab" in check.message

    check = await check_text(session, "Delivered on 25.12.2024, sizes 40 42 44 46, great")
    assert not check.blocked and check.label_words == []

    await set_setting(session, "community_label_words_action", "warn")
    check = await check_text(session, "Beware: this seller is a na9ab")
    assert not check.blocked and check.label_words == ["na9ab"]


async def test_ensure_allowed_names_the_field(session):
    with pytest.raises(ContentBlockedError) as err:
        await ensure_allowed(session, title="Fine title", body="write to 98 765 432")
    assert err.value.code == "phone_number_not_allowed"
    assert err.value.status_code == 422
    assert err.value.extra["field"] == "body"
    assert err.value.extra["spans"] == [[9, 19]]
    ok = await ensure_allowed(session, title="Fine", body="nothing wrong")
    assert ok.mentions == [] and not ok.blocked


async def test_mentions_reveal_only_verified_stores(session, signup, verified_stores, api):
    _, owner = await member(signup, session, AUTHOR)
    store = await verified_stores.add(owner.id)
    # A profile we know about but that isn't a verified store (e.g. only reported).
    from app.core.crypto import get_crypto
    from app.services.identity.service import IdentityService

    await IdentityService(session, get_crypto()).add(
        "profile", "https://www.instagram.com/reported.shop/"
    )
    await session.commit()

    text = (
        f"Bought from @{store.current_handle} and {store.url} ; also "
        "https://www.instagram.com/reported.shop/ and @reported.shop and @nobody_here "
        "and tayara.tn/item/123456 and someone@gmail.com"
    )
    check = await check_text(session, text)
    assert not check.blocked
    by_url = {m["url"]: m for m in check.mentions}
    assert by_url[store.url]["profile_id"] == str(store.id)
    assert by_url[store.url]["verified"] is True
    # Known but unverified: recognized as a store link, existence not revealed.
    other = by_url["https://www.instagram.com/reported.shop/"]
    assert other["profile_id"] is None and other["verified"] is False
    assert len(check.mentions) == 2  # @reported.shop / @nobody_here / listing: nothing


async def test_content_check_endpoint(api, signup, session):
    headers, _ = await member(signup, session, AUTHOR)
    r = await api.post("/api/v1/content-check", json={"text": "ok 22 123 456"}, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["allowed"] is False
    assert body["blocked_code"] == "phone_number_not_allowed"
    assert body["suggest"] == "remove_phone"
    assert body["spans"] == [{"start": 3, "end": 13}]
    r = await api.post("/api/v1/content-check", json={"text": "all good"}, headers=headers)
    assert r.json()["allowed"] is True
    r = await api.post("/api/v1/content-check", json={"text": "x"})
    assert r.status_code == 401


# ---------- posting limits ----------


async def test_rate_limits_new_accounts_and_staff(session, redis, signup, api):
    _, old = await member(signup, session, R1, days_old=30)
    _, young = await member(signup, session, R2, days_old=1)
    _, mod = await member(signup, session, MOD, role="moderator")
    await set_setting(session, "community_posts_per_hour", 2)

    for _ in range(2):
        await check_posting(session, redis, old, "post")
    with pytest.raises(CommunityRateLimitedError) as err:
        await check_posting(session, redis, old, "post")
    assert err.value.status_code == 429
    assert err.value.extra["window"] == "hour" and err.value.extra["limit"] == 2
    assert 0 < err.value.extra["retry_after_seconds"] <= 3600
    status = await posting_status(session, redis, old)
    post_limits = next(a for a in status.actions if a.action == "post")
    assert post_limits.used_hour == 2  # the refused attempt isn't counted
    assert not status.can_post and status.reason == "rate_limited" and status.can_comment

    # New account: 2 x 0.3 -> at least 1 per hour.
    await check_posting(session, redis, young, "post")
    with pytest.raises(CommunityRateLimitedError):
        await check_posting(session, redis, young, "post")
    assert (await posting_status(session, redis, young)).new_account is True

    for _ in range(5):  # staff: no limits
        await check_posting(session, redis, mod, "post")


async def test_suspended_and_paused_accounts(session, redis, signup, api):
    _, author = await member(signup, session, AUTHOR)
    _, mod = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)

    now = datetime.now(UTC)
    for i in range(3):
        post = await make_post(session, community, author, title=f"Post {i}")
        post.status, post.removed_by, post.removed_at = "removed", mod.id, now
    # Deleted by the author themselves: doesn't count.
    own = await make_post(session, community, author, title="Mine")
    own.status, own.removed_by, own.removed_at = "removed", author.id, now
    await session.commit()

    with pytest.raises(PostingPausedError) as err:
        await check_posting(session, redis, author, "comment")
    assert err.value.code == "posting_paused"
    assert datetime.fromisoformat(err.value.extra["until"]) > now + timedelta(days=6)
    await check_posting(session, redis, author, "reaction")  # reacting stays allowed
    status = await posting_status(session, redis, author)
    assert status.reason == "posting_paused" and not status.can_post and status.can_react

    session.add(
        UserSanction(
            user_id=author.id,
            kind="account_suspended",
            source="staff",
            reason="test suspension",
            starts_at=now - timedelta(minutes=1),
        )
    )
    await session.commit()
    with pytest.raises(AccountSuspendedError):
        await check_posting(session, redis, author, "reaction")


async def test_posting_limits_endpoint(api, signup, session):
    headers, _ = await member(signup, session, R1, days_old=2)
    r = await api.get("/api/v1/me/posting-limits", headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["can_post"] and body["can_comment"] and body["can_react"]
    assert body["new_account"] is True and body["new_account_until"]
    assert [a["action"] for a in body["actions"]] == ["post", "comment", "reaction"]
    post = body["actions"][0]
    assert post["per_hour"] == 1 and post["used_hour"] == 0 and post["allowed"]


# ---------- reports ----------


async def test_report_rules(api, signup, session):
    author_h, author = await member(signup, session, AUTHOR)
    r1_h, _ = await member(signup, session, R1)
    community = await make_community(session)
    post = await make_post(session, community, author)

    r = await api.get("/api/v1/content-reports/reasons")
    codes = [x["code"] for x in r.json()]
    assert "accusation" in codes and codes[-1] == "other"

    r = await report(api, author_h, "post", post.id)
    assert r.status_code == 403 and r.json()["error"]["code"] == "own_content"
    r = await report(api, r1_h, "post", post.id, reason="other")
    assert r.status_code == 422 and r.json()["error"]["code"] == "note_required"
    r = await report(api, r1_h, "post", post.id, reason="nope")
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_reason"
    r = await report(api, r1_h, "post", uuid.uuid4())
    assert r.status_code == 404

    r = await report(api, r1_h, "post", post.id, reason="accusation", note="names someone")
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "open" and r.json()["content_hidden"] is False
    r = await report(api, r1_h, "post", post.id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_reported"

    post.status = "removed"
    await session.commit()
    r2_h, _ = await member(signup, session, R2)
    r = await report(api, r2_h, "post", post.id)
    assert r.status_code == 404


async def test_enough_established_reports_hide_the_content(api, signup, session):
    _, author = await member(signup, session, AUTHOR)
    old = [(await member(signup, session, p))[0] for p in (R1, R2, R3)]
    young_h, _ = await member(signup, session, R4, days_old=0)
    community = await make_community(session)
    post = await make_post(session, community, author)

    # A brand-new account's report doesn't count toward hiding.
    assert (await report(api, young_h, "post", post.id)).status_code == 201
    for headers in old[:2]:
        r = await report(api, headers, "post", post.id)
        assert r.json()["content_hidden"] is False
    r = await report(api, old[2], "post", post.id, reason="offensive")
    assert r.json()["content_hidden"] is True

    await session.refresh(post)
    await session.refresh(community)
    assert post.status == "hidden" and post.removed_by is None
    assert community.post_count == 0  # counts visible posts only
    kinds = await kinds_for(session, author.id)
    assert kinds[-1][0] == "content.hidden" and kinds[-1][1]["auto"] is True
    assert await session.scalar(
        select(func.count()).where(AuditLog.action == "content.auto_hidden")
    )


# ---------- moderators ----------


async def test_queue_shows_everything_a_moderator_needs(api, signup, session):
    _, author = await member(signup, session, AUTHOR)
    r1_h, reporter = await member(signup, session, R1)
    r2_h, _ = await member(signup, session, R2)
    mod_h, mod = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author, body="long text " * 100)
    comment = await make_comment(session, post, author, body="a reply")
    await report(api, r1_h, "post", post.id, reason="spam")
    await report(api, r2_h, "post", post.id, reason="spam", note="ads everywhere")
    await report(api, r1_h, "comment", comment.id, reason="offensive")
    mine = await make_post(session, community, mod, title="Announcement")
    await report(api, r1_h, "post", mine.id)

    assert (await api.get("/api/v1/moderation/content", headers=r1_h)).status_code == 403
    r = await api.get("/api/v1/moderation/content", headers=mod_h)
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert [(i["target_type"], i["target_id"]) for i in items] == [
        ("post", str(post.id)),
        ("comment", str(comment.id)),
        ("post", str(mine.id)),
    ]
    first = items[0]
    assert first["report_count"] == 2 and first["ai_flagged"] is False
    assert first["reasons"] == [{"code": "spam", "label": "Spam or advertising", "count": 2}]
    assert first["author"]["user_id"] == str(author.id)
    assert first["author"]["recent_removals"] == 0
    assert first["content"]["kind"] == "discussion"
    assert len(first["content"]["body"]) < 300  # preview in the queue
    assert first["community"]["slug"] == "safety"
    assert [x["note"] for x in first["reports"]] == [None, "ads everywhere"]
    assert str(reporter.id) not in r.text  # reporters stay anonymous
    assert items[1]["content"]["title"] == post.title  # a comment shows its post
    assert items[2]["can_decide"] is False
    assert items[2]["cannot_decide_reason"] == "own_content"

    r = await api.get(f"/api/v1/moderation/content/post/{post.id}", headers=mod_h)
    assert r.status_code == 200 and len(r.json()["content"]["body"]) > 900  # full text

    r = await api.get("/api/v1/moderation/content?limit=2", headers=mod_h)
    assert len(r.json()["items"]) == 2 and r.json()["next_cursor"]
    r = await api.get(
        f"/api/v1/moderation/content?limit=2&cursor={r.json()['next_cursor']}", headers=mod_h
    )
    assert [i["target_id"] for i in r.json()["items"]] == [str(mine.id)]
    assert r.json()["next_cursor"] is None

    r = await api.get("/api/v1/moderation/content?target_type=comment", headers=mod_h)
    assert [i["target_id"] for i in r.json()["items"]] == [str(comment.id)]
    r = await api.get("/api/v1/moderation/content/stats", headers=mod_h)
    assert r.json() == {
        "open_items": 3,
        "open_user_items": 3,
        "open_ai_items": 0,
        "auto_hidden": 0,
    }


async def test_remove_decision_notifies_and_is_audited(api, signup, session):
    author_h, author = await member(signup, session, AUTHOR)
    r1_h, r1 = await member(signup, session, R1)
    mod_h, mod = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author)
    await report(api, r1_h, "post", post.id, reason="accusation")
    url = f"/api/v1/moderation/content/post/{post.id}/decision"

    r = await api.post(url, json={"action": "remove"}, headers=mod_h)
    assert r.status_code == 422 and r.json()["error"]["code"] == "reason_required"
    r = await api.post(url, json={"action": "remove", "reason": "x"}, headers=author_h)
    assert r.status_code == 403  # not staff

    r = await api.post(
        url, json={"action": "remove", "reason": "Names a person with a label"}, headers=mod_h
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "target_type": "post",
        "target_id": str(post.id),
        "action": "remove",
        "previous_status": "visible",
        "status": "removed",
        "reports_closed": 1,
        "reason_code": "accusation",
    }
    await session.refresh(post)
    await session.refresh(community)
    assert post.removed_by == mod.id and post.removal_reason == "Names a person with a label"
    assert community.post_count == 0
    rep = await session.scalar(select(ContentReport))
    assert rep.status == "actioned" and rep.decided_by == mod.id
    assert (await kinds_for(session, author.id))[-1] == (
        "content.removed",
        {
            "target_type": "post",
            "target_id": str(post.id),
            "post_id": str(post.id),
            "reason_code": "accusation",
        },
    )
    assert (await kinds_for(session, r1.id))[-1][1]["outcome"] == "actioned"
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "content.remove"))
    assert log.actor_id == mod.id and log.detail["reports_closed"] == 1

    # History: the decided item shows up under status=actioned, not in the open queue.
    r = await api.get("/api/v1/moderation/content", headers=mod_h)
    assert r.json()["items"] == []
    r = await api.get("/api/v1/moderation/content?status=actioned", headers=mod_h)
    assert r.json()["items"][0]["decided_at"]
    assert r.json()["items"][0]["author"]["recent_removals"] == 1

    # A moderator's removal can be undone; an author's own delete can't be restored.
    r = await api.post(url, json={"action": "restore"}, headers=mod_h)
    assert r.json()["status"] == "visible"
    await session.refresh(community)
    assert community.post_count == 1
    post.status, post.removed_by = "removed", author.id
    await session.commit()
    r = await api.post(url, json={"action": "restore"}, headers=mod_h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "not_restorable"


async def test_dismiss_restores_auto_hidden_content(api, signup, session):
    _, author = await member(signup, session, AUTHOR)
    reporters = [(await member(signup, session, p))[0] for p in (R1, R2, R3)]
    mod_h, _ = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author)
    comment = await make_comment(session, post, author)
    for headers in reporters:
        await report(api, headers, "comment", comment.id)
    await session.refresh(comment)
    await session.refresh(post)
    assert comment.status == "hidden" and post.comment_count == 0

    r = await api.get("/api/v1/moderation/content/stats", headers=mod_h)
    assert r.json()["auto_hidden"] == 1
    r = await api.get("/api/v1/moderation/content", headers=mod_h)
    assert r.json()["items"][0]["auto_hidden"] is True

    url = f"/api/v1/moderation/content/comment/{comment.id}/decision"
    r = await api.post(url, json={"action": "dismiss"}, headers=mod_h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "visible" and r.json()["reports_closed"] == 3
    await session.refresh(post)
    assert post.comment_count == 1
    assert (await kinds_for(session, author.id))[-1][0] == "content.restored"
    r = await api.post(url, json={"action": "dismiss"}, headers=mod_h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "no_open_reports"


async def test_moderator_hide_takes_over_an_auto_hide(api, signup, session):
    _, author = await member(signup, session, AUTHOR)
    reporters = [(await member(signup, session, p))[0] for p in (R1, R2, R3)]
    mod_h, mod = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author)
    for headers in reporters:
        await report(api, headers, "post", post.id, reason="personal_info")
    await session.refresh(post)
    assert post.status == "hidden" and post.removed_by is None

    r = await api.post(
        f"/api/v1/moderation/content/post/{post.id}/decision",
        json={"action": "hide", "reason": "Remove the address, then ask us to restore"},
        headers=mod_h,
    )
    assert r.status_code == 200, r.text
    assert r.json()["previous_status"] == "hidden" and r.json()["reason_code"] == "personal_info"
    await session.refresh(post)
    await session.refresh(community)
    assert post.removed_by == mod.id and post.removal_reason.startswith("Remove the address")
    assert community.post_count == 0  # still one hidden post: counted once
    r = await api.get("/api/v1/moderation/content/stats", headers=mod_h)
    assert r.json()["auto_hidden"] == 0 and r.json()["open_items"] == 0


async def test_hide_and_conflict_of_interest(api, signup, session):
    _, author = await member(signup, session, AUTHOR)
    mod_h, mod = await member(signup, session, MOD, role="moderator")
    mod2_h, _ = await member(signup, session, MOD2, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author)
    mine = await make_post(session, community, mod, title="Mine")

    r = await api.post(
        f"/api/v1/moderation/content/post/{mine.id}/decision",
        json={"action": "remove", "reason": "testing myself"},
        headers=mod_h,
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "own_content"

    # Moderators may act without any report (e.g. seen while browsing).
    r = await api.post(
        f"/api/v1/moderation/content/post/{post.id}/decision",
        json={
            "action": "hide",
            "reason": "Edit the phone number out",
            "reason_code": "personal_info",
        },
        headers=mod2_h,
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "hidden" and r.json()["reports_closed"] == 0
    kind, payload = (await kinds_for(session, author.id))[-1]
    assert kind == "content.hidden" and payload["reason_code"] == "personal_info"
    assert payload["auto"] is False


async def test_ai_reports_join_the_queue_without_hiding(api, signup, session):
    _, author = await member(signup, session, AUTHOR)
    mod_h, _ = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author)

    first = await report_from_ai(session, "post", post.id, "accusation", "accusation 0.93")
    again = await report_from_ai(session, "post", post.id, "accusation")
    unknown = await report_from_ai(session, "post", post.id, "made_up_code")
    await session.commit()
    assert first is not None and again is None and unknown.reason_code == "other"
    await session.refresh(post)
    assert post.status == "visible"

    r = await api.get("/api/v1/moderation/content?source=ai", headers=mod_h)
    item = r.json()["items"][0]
    assert item["ai_flagged"] is True and item["report_count"] == 0
    assert {x["source"] for x in item["reports"]} == {"ai"}
    # a note that is not one of the AI's lines has no code (its words are shown as written)
    assert {(x["note"], x["note_code"]) for x in item["reports"]} == {
        ("accusation 0.93", None),
        (None, None),
    }
    r = await api.get("/api/v1/moderation/content?source=user", headers=mod_h)
    assert r.json()["items"] == []

    # The AI's lines come with their code + values (the moderator page words them).
    photo = await make_post(session, community, author, title="Sac en cuir")
    line = photo_note(
        [{"fact": "registered_original_of", "platform": "instagram", "handle": "chic.store"}]
    ).text
    await report_from_ai(session, "post", photo.id, "scam_ad", line)
    await session.commit()
    r = await api.get("/api/v1/moderation/content?source=ai", headers=mod_h)
    [report] = next(i for i in r.json()["items"] if i["target_id"] == str(photo.id))["reports"]
    assert report["note"] == line
    assert (report["note_code"], report["note_params"]) == (
        "photo_registered_elsewhere",
        {"count": 1, "where": "instagram chic.store"},
    )


async def test_reported_by_helper(session, signup, api):
    _, author = await member(signup, session, AUTHOR)
    _, r1 = await member(signup, session, R1)
    community = await make_community(session)
    post = await make_post(session, community, author)
    other = await make_post(session, community, author, title="Other")
    await ContentModerationService(session).report(r1, "post", post.id, "spam")
    await session.commit()
    from app.services.community.moderation import reported_by

    assert await reported_by(session, r1.id, "post", [post.id, other.id]) == {post.id}
    assert await reported_by(session, None, "post", [post.id]) == set()


async def test_author_delete_does_not_escape_a_removal(api, signup, session, redis):
    """Hidden (or reported) content the author deletes still gets the moderator's
    removal: removed_by the moderator, the reason, the notice, and it counts toward the
    posting pause. It can't be restored (the author deleted it)."""
    author_h, author = await member(signup, session, AUTHOR)
    reporters = [(await member(signup, session, p))[0] for p in (R1, R2, R3)]
    mod_h, mod = await member(signup, session, MOD, role="moderator")
    community = await make_community(session)
    post = await make_post(session, community, author)
    comment = await make_comment(session, post, author)
    for headers in reporters:
        await report(api, headers, "post", post.id)
    await report(api, reporters[0], "comment", comment.id)
    await session.refresh(post)
    assert post.status == "hidden"

    assert (await api.delete(f"/api/v1/posts/{post.id}", headers=author_h)).is_success
    assert (await api.delete(f"/api/v1/comments/{comment.id}", headers=author_h)).is_success
    for target_type, target in (("post", post), ("comment", comment)):
        await session.refresh(target)
        assert target.status == "removed" and target.removed_by == author.id
        url = f"/api/v1/moderation/content/{target_type}/{target.id}/decision"
        r = await api.post(
            url, json={"action": "remove", "reason": "Names a person with a label"}, headers=mod_h
        )
        assert r.status_code == 200, r.text
        assert r.json()["previous_status"] == "removed" and r.json()["status"] == "removed"
        await session.refresh(target)
        assert target.removed_by == mod.id
        assert target.removal_reason == "Names a person with a label"
        kind, payload = (await kinds_for(session, author.id))[-1]
        assert kind == "content.removed" and payload["target_id"] == str(target.id)
        r = await api.post(url, json={"action": "restore"}, headers=mod_h)
        assert r.status_code == 409 and r.json()["error"]["code"] == "not_restorable"
        await session.refresh(target)
        assert target.status == "removed"
    log = await session.scalar(
        select(AuditLog).where(
            AuditLog.action == "content.remove", AuditLog.target_id == str(post.id)
        )
    )
    assert log.detail["author_deleted"] is True
    assert not await session.scalar(select(func.count()).where(ContentReport.status == "open"))

    # The two removals count toward the pause (3 by default): one more and it's on.
    other = await make_post(session, community, author, title="Another")
    other.status, other.removed_by, other.removed_at = "removed", mod.id, datetime.now(UTC)
    await session.commit()
    with pytest.raises(PostingPausedError):
        await check_posting(session, redis, author, "comment")
