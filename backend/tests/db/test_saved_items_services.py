"""The services of the saved page, one by one (no HTTP): the key, the cursor, the public state a
dispute had, the row around a save (`details`), the member's saved things (`refs`), the page, the
changes, take off and seen."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.errors import ValidationFailedError
from app.models.claims import Claim
from app.models.community import Reaction
from app.models.saved import SavedDetail
from app.models.users import User
from app.services.saved import details, refs
from app.services.saved.build import state_at
from app.services.saved.common import Ref, as_uuid, make_key, parse_key
from app.services.saved.items import (
    SavedService,
    _norm,
    decode_cursor,
    encode_cursor,
)
from tests.db.saved_items_world import add_event, age_save, build, hours_ago

pytestmark = pytest.mark.integration
NOW = datetime(2026, 10, 5, 12, 0, tzinfo=UTC)


# ---------- pure ----------


def test_keys():
    pid = uuid.uuid4()
    assert make_key("product", pid) == f"product:{pid}"
    assert parse_key(f" product:{pid} ") == ("product", str(pid))
    assert parse_key("dispute:TL-2026-0143") == ("dispute", "TL-2026-0143")
    assert parse_key("search:abc") == ("search", "abc")
    for bad in ("", "product", "product:", ":x", "person:1", "buyer:3"):
        with pytest.raises(ValidationFailedError) as err:
            parse_key(bad)
        assert err.value.code == "invalid_key"
    assert as_uuid(str(pid)) == pid and as_uuid("nope") is None


def test_a_ref_measures_from_the_last_look_else_the_save():
    ref = Ref("product", uuid.uuid4(), "x", NOW)
    assert ref.baseline == NOW and ref.key.startswith("product:")
    ref.seen_at = NOW + timedelta(days=1)
    assert ref.baseline == NOW + timedelta(days=1)


def test_the_cursor_round_trips_and_refuses_what_is_not_one():
    ref = Ref("post", uuid.uuid4(), "abc", NOW)
    assert decode_cursor(encode_cursor(ref)) == (NOW, ref.key)
    assert decode_cursor(None) is None and decode_cursor("") is None
    for bad in ("!!", "bm9wZQ", "AAAAA"):
        with pytest.raises(ValidationFailedError) as err:
            decode_cursor(bad)
        assert err.value.code == "invalid_cursor"


def test_search_inside_ignores_case_and_accents():
    assert _norm("Robe Lin BÉIGE") == "robe lin beige"
    assert _norm("Pour la maison") == "pour la maison" and _norm("") == ""


def test_the_public_state_a_dispute_had_at_a_moment():
    day = timedelta(days=1)
    claim = Claim(
        unverified_published_at=NOW - 3 * day,
        fast_tracked_at=NOW - 2 * day,
        reviewed_by=uuid.uuid4(),
        reviewed_at=NOW - day,
        created_at=NOW - 4 * day,
    )
    assert state_at(claim, NOW - 5 * day) is None  # not public yet
    assert state_at(claim, NOW - 3 * day + timedelta(hours=1)) == "unverified"
    assert state_at(claim, NOW - 2 * day + timedelta(hours=1)) == "final_review"
    assert state_at(claim, NOW - day + timedelta(hours=1)) == "verified"
    # published straight by a moderator's approval (before the automatic states existed)
    old = Claim(reviewed_by=uuid.uuid4(), reviewed_at=NOW - day, created_at=NOW - 2 * day)
    assert state_at(old, NOW - 2 * day) is None and state_at(old, NOW) == "verified"
    plain = Claim(created_at=NOW - 2 * day)  # no review, no automatic state: published as created
    assert state_at(plain, NOW) == "verified" and state_at(plain, NOW - 3 * day) is None


# ---------- the row around a save ----------


@pytest.fixture
async def w(session, signup, verified_stores):
    return await build(session, signup, verified_stores)


async def test_details_fresh_makes_reuses_and_resets(session, w):
    saved_at = hours_ago(10)
    row = await details.fresh(session, w.member_id, "post", w.post.id, saved_at)
    row.note = "a note"
    await session.commit()
    assert (await details.fresh(session, w.member_id, "post", w.post.id, saved_at)) is row
    assert row.note == "a note"  # the same save: kept
    later = datetime.now(UTC) + timedelta(hours=1)  # a save made after the row: it is an old one
    again = await details.fresh(session, w.member_id, "post", w.post.id, later)
    assert again.id == row.id and again.note is None and again.seen_at is None
    await session.commit()
    assert len((await session.scalars(select(SavedDetail))).all()) == 1


async def test_record_price_at_save_writes_then_starts_again(session, w):
    await details.record_price_at_save(session, w.member_id, w.robe.id, w.robe.price)
    await session.commit()
    row = await session.scalar(select(SavedDetail))
    assert row.target_type == "product" and row.price_at_save == w.robe.price
    row.note, row.alert_price, row.seen_at = "kept?", True, datetime.now(UTC)
    await session.commit()
    await details.record_price_at_save(session, w.member_id, w.robe.id, None)  # saved again
    await session.commit()
    rows = (await session.scalars(select(SavedDetail))).all()
    assert len(rows) == 1
    assert rows[0].note is None and rows[0].alert_price is False and rows[0].seen_at is None
    assert rows[0].price_at_save is None


async def test_refs_read_every_kind_and_skip_a_stale_row(session, w):
    session.add(
        Reaction(user_id=w.member_id, target_type="product", target_id=w.robe.id, kind="save")
    )
    session.add(Reaction(user_id=w.member_id, target_type="post", target_id=w.post.id, kind="save"))
    session.add(
        Reaction(user_id=w.member_id, target_type="comment", target_id=w.post.id, kind="upvote")
    )
    await session.commit()
    await age_save(session, w.member_id, "post", w.post.id, 2)
    # a row made BEFORE the post's save: an earlier save's
    session.add(
        SavedDetail(
            user_id=w.member_id,
            target_type="post",
            target_id=w.post.id,
            note="old",
            created_at=hours_ago(5),
        )
    )
    session.add(
        SavedDetail(
            user_id=w.member_id,
            target_type="product",
            target_id=w.robe.id,
            note="mine",
            price_at_save=w.robe.price,
        )
    )
    await session.commit()
    found = {r.key: r for r in await refs.load_refs(session, w.member_id)}
    assert set(found) == {f"product:{w.robe.id}", f"post:{w.post.id}"}  # an upvote is not a save
    assert found[f"product:{w.robe.id}"].note == "mine"
    assert found[f"product:{w.robe.id}"].price_at_save == w.robe.price
    assert found[f"post:{w.post.id}"].note is None  # the stale row is ignored
    assert found[f"post:{w.post.id}"].detail is None
    assert await refs.load_refs(session, w.other_id) == []


async def test_live_lists_are_the_members_own_in_order(session, w):
    from app.services.saved.lists import SavedListService

    mine = SavedListService(session)
    user, other = await session.get(User, w.member_id), await session.get(User, w.other_id)
    a, b = await mine.create(user, "A"), await mine.create(user, "B")
    await mine.create(other, "Z")
    assert [x.name for x in await refs.live_lists(session, w.member_id)] == ["A", "B"]
    await mine.update(user, a.id, sort=9)
    assert [x.name for x in await refs.live_lists(session, w.member_id)] == ["B", "A"]
    await mine.remove(user, b.id)
    assert [x.name for x in await refs.live_lists(session, w.member_id)] == ["A"]


# ---------- the page service ----------


def service(session, user) -> SavedService:
    return SavedService(session, user, s3_public=None, bucket="b", redis=None)


async def test_page_update_one_remove_seen_without_http(session, w):
    user = await session.get(User, w.member_id)
    session.add(Reaction(user_id=user.id, target_type="product", target_id=w.robe.id, kind="save"))
    await session.commit()
    svc = service(session, user)
    out = await svc.page()
    assert out.counts.all == 1 and out.items[0].key == f"product:{w.robe.id}"
    assert out.items[0].changes.price_at_save is None  # saved by a row, not through the route

    item = await svc.update("product", str(w.robe.id), note="  Pour maman ", alert_price=True)
    assert item.note == "Pour maman" and item.alert_price is True
    # a price alert needs a price to compare with: it takes today's
    assert item.changes.price_at_save == w.robe.price
    one = await svc.one("product", str(w.robe.id).upper())  # any case
    assert one.key == item.key
    with pytest.raises(Exception) as err:
        await svc.one("product", str(w.jupe.id))
    assert err.value.code == "not_saved"
    with pytest.raises(Exception) as err:
        await svc.update(
            "product", str(w.robe.id), note="x" * 5, alert_price=None, list_id=uuid.uuid4()
        )
    assert err.value.code == "list_not_found"

    await add_event(session, w.robe, "price_changed", hours=0)
    when, marked, unseen = await svc.seen([f"product:{w.robe.id}"])
    assert marked == 1 and unseen == 0 and when > hours_ago(1)
    assert await svc.remove("product", str(w.robe.id)) == f"product:{w.robe.id}"
    assert (await svc.page()).counts.all == 0
    assert await session.scalar(select(SavedDetail.id)) is None
    with pytest.raises(Exception) as err:
        await svc.remove("product", str(w.robe.id))
    assert err.value.code == "not_saved"


async def test_only_the_members_own_saves_are_read(session, w):
    session.add(
        Reaction(user_id=w.member_id, target_type="product", target_id=w.robe.id, kind="save")
    )
    await session.commit()
    mine = service(session, await session.get(User, w.member_id))
    theirs = service(session, await session.get(User, w.other_id))
    assert (await mine.page()).counts.all == 1 and (await theirs.page()).counts.all == 0
    assert await theirs.lists() == []
    with pytest.raises(Exception) as err:
        await theirs.remove("product", str(w.robe.id))
    assert err.value.code == "not_saved"
    assert (await mine.page()).counts.all == 1  # nothing was taken from the member
