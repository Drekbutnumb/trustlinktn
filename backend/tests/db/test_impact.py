import re
from datetime import date

import pytest
from sqlalchemy import select

from app.api.v1 import impact as impact_api
from app.models.impact import RefusalCount
from app.services.community.filters import (
    ACCUSATION_BLOCKED,
    PHONE_BLOCKED,
    ContentBlockedError,
    ensure_allowed,
)
from app.services.conversations.guards import refuse_labels
from app.services.impact.service import (
    Abuse,
    Answers,
    Appeals,
    FastTrack,
    Impact,
    Lookups,
    OutcomeRow,
    PublicPath,
    compute,
    counts_only,
)
from tests.db.test_guarantees import phone_leaks
from tests.db.test_public_disputes import build

API = "/api/v1"


async def refused(session) -> dict[tuple[str, str], int]:
    rows = await session.execute(select(RefusalCount.code, RefusalCount.place, RefusalCount.count))
    return {(code, place): n for code, place, n in rows}


async def test_a_refusal_is_counted_even_though_its_request_is_refused(session):
    with pytest.raises(ContentBlockedError):
        await ensure_allowed(session, body="Ce vendeur est un arnaqueur")
    with pytest.raises(ContentBlockedError):
        await ensure_allowed(session, body="Appelez le 22 333 444")
    with pytest.raises(ContentBlockedError):
        await refuse_labels(session, "arnaque totale")
    with pytest.raises(ContentBlockedError):
        await refuse_labels(session, "voleur")
    await session.rollback()

    assert await refused(session) == {
        (ACCUSATION_BLOCKED, "texts"): 1,
        (PHONE_BLOCKED, "texts"): 1,
        (ACCUSATION_BLOCKED, "messages"): 2,
    }
    impact = await compute(session)
    assert impact.abuse.label_words_refused == 3
    assert impact.abuse.numbers_refused == 1
    assert impact.abuse.refused_in_messages == 2


async def test_the_numbers_of_a_small_world(api, signup, session, verified_stores):
    w = await build(api, signup, session, verified_stores)
    impact = await compute(session)

    assert impact.min_count is None and impact.since is None
    assert impact.claims_filed == 6
    assert impact.answers.asked == 5
    assert impact.answers.answered == 1 and impact.answers.answered_in_time == 1
    assert impact.answers.timed == 1 and impact.answers.median_hours is not None
    assert impact.public_path.published_unverified == 1
    assert impact.public_path.pulled_back == 1
    assert impact.outcomes == []
    assert impact.appeals.filed == 0

    r = await api.get(f"{API}/admin/impact", headers=w.h["mod"])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["answers"]["asked"] == 5 and body["min_count"] is None
    assert (await api.get(f"{API}/admin/impact?days=30", headers=w.h["mod"])).status_code == 200
    assert (await api.get(f"{API}/admin/impact?days=0", headers=w.h["mod"])).status_code == 422
    assert (await api.get(f"{API}/admin/impact", headers=w.h["buyer"])).status_code == 403
    assert (await api.get(f"{API}/admin/impact")).status_code == 401

    public = await api.get(f"{API}/public/transparency")
    assert public.status_code == 200, public.text
    p = public.json()
    assert p["min_count"] == 5
    assert p["claims_filed"] == 6 and p["answers"]["asked"] == 5
    assert p["answers"]["answered"] is None and p["answers"]["median_hours"] is None
    assert p["public_path"]["published_unverified"] is None
    assert p["appeals"]["filed"] == 0
    assert phone_leaks(public.text, p) == []
    assert w.store.url not in public.text and "Amira" not in public.text


async def test_the_public_numbers_are_cached(api, session, redis):
    first = (await api.get(f"{API}/public/transparency")).json()
    session.add(RefusalCount(day=date.today(), code=ACCUSATION_BLOCKED, place="texts", count=9))
    await session.commit()
    again = (await api.get(f"{API}/public/transparency")).json()
    assert again == first
    await redis.flushdb()
    fresh = (await api.get(f"{API}/public/transparency")).json()
    assert fresh["abuse"]["label_words_refused"] == 9


def test_counts_only_hides_small_cells_and_keeps_zeros():
    impact = Impact(
        since=None,
        until=date(2026, 10, 19),
        min_count=None,
        claims_filed=40,
        answers=Answers(asked=30, answered=4, answered_in_time=0, median_hours=6.5, timed=4),
        outcomes=[
            OutcomeRow("different_product", 12, 7, 2, 3, 0),
            OutcomeRow("untyped", 3, 3, 0, 0, 0),
        ],
        appeals=Appeals(filed=6, decided=5, overturned=2, upheld=3),
        fast_track=FastTrack(fast_tracked=9, confirmed=6, pulled_back=1, waiting=2),
        public_path=PublicPath(5, 5, 0, 0),
        abuse=Abuse(10, 0, 7, 1, 2, 3, 0, 8, 5),
        lookups=Lookups(store_lookups=200, orders=20, checked_before=11),
    )
    shown = counts_only(impact, 5)
    assert shown.min_count == 5
    assert (shown.answers.asked, shown.answers.answered, shown.answers.answered_in_time) == (
        30,
        None,
        0,
    )
    assert shown.answers.median_hours is None
    assert [r.type for r in shown.outcomes] == ["different_product"]
    assert shown.outcomes[0].contested is None and shown.outcomes[0].dismissed == 0
    assert shown.appeals.overturned is None and shown.appeals.decided == 5
    assert shown.abuse.reused_files is None and shown.abuse.lookalike_checks == 8
    assert shown.lookups.checked_before == 11
    assert impact.answers.answered == 4


def test_both_routes_say_who_may_call_them():
    who = re.compile(r"^(Staff|Anyone)\b")
    routes = [r for r in impact_api.router.routes]
    assert len(routes) == 2
    for route in routes:
        assert who.match(route.description or ""), route.name
