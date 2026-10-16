"""Query budget of the routes the demo leans on (built quickly, so watched here).

One seed (the demo world), then each route is called as the persona who opens it in the demo while a
SQLAlchemy `before_cursor_execute` listener counts the SQL statements and the clock times it. A
table is printed. Environment: `QB_REPORT=<file>` writes it to a file too, `QB_VERBOSE=1` also lists
the statements a route repeats, `QB_DUMP=<part of a route name>[|<another>]` lists every statement
of those routes. The budget below is the ceiling per route: a new query per row inside a loop (an
N+1) pushes a route over it and fails the test, naming the route.

The session's identity map and settings cache are emptied before every call: a request starts with
a fresh session.
"""

import os
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import event, select

from app.demo.seed import Seeder
from app.services.settings import drop_settings_cache
from app.storage import create_s3_client

CHIC = "98 100 200"  # Chic Store's owner (the demo's busiest store)
AMIRA = "22 510 101"  # a buyer with orders, follows, saves


@dataclass
class Probe:
    name: str
    path: str  # may hold {key}-style placeholders filled from `found`
    who: str | None  # persona phone, None = signed out
    params: dict = field(default_factory=dict)
    budget: int = 0  # statements of the first call (cold) at most


# The budget is the statements measured after the fixes (the first call of a request, the settings
# read once), with a little room: a route may grow by a query or two; one per row must never come
# back. Lower it when a route gets cheaper.
PROBES = [
    Probe("GET /me/store/orders/board", "/me/store/orders/board", CHIC, budget=30),
    Probe("GET /me/store/inbox", "/me/store/inbox", CHIC, budget=30),
    Probe("GET /me/store/inbox/{conversation}", "/me/store/inbox/{conversation}", CHIC, budget=25),
    Probe("GET /me/store/inbox/{comment}", "/me/store/inbox/{comment}", CHIC, budget=22),
    Probe("GET /me/store/inbox/{review}", "/me/store/inbox/{review}", CHIC, budget=22),
    Probe("GET /me/store/market/bench", "/me/store/market/bench", CHIC, budget=22),
    Probe("GET /me/store/today", "/me/store/today", CHIC, budget=44),
    Probe("GET /me/store/today/glance", "/me/store/today/glance", CHIC, budget=55),
    Probe("GET /me/store/reputation", "/me/store/reputation", CHIC, budget=52),
    Probe(
        "GET /public/disputes?sort=for_you",
        "/public/disputes",
        AMIRA,
        {"sort": "for_you", "limit": 50},
        budget=22,
    ),
    Probe("GET /public/disputes (newest)", "/public/disputes", AMIRA, {"limit": 50}, budget=22),
    Probe(
        "GET /feed?subject=",
        "/feed",
        AMIRA,
        {"subject": "{subject}", "limit": 20},
        budget=45,
    ),
    Probe("GET /feed?tab=for_you", "/feed", AMIRA, {"tab": "for_you", "limit": 20}, budget=45),
    # +1 (2026-10-16): the page says whether the store has a business number to show on a click
    Probe("GET /public/stores/{slug} (signed out)", "/public/stores/chic-store", None, budget=57),
    Probe("GET /public/stores/{slug} (buyer)", "/public/stores/chic-store", AMIRA, budget=70),
    Probe(
        "GET /public/stores/{slug}/reviews", "/public/stores/chic-store/reviews", None, budget=18
    ),
    Probe("GET /me/orders", "/me/orders", AMIRA, {"limit": 50}, budget=20),
    Probe("GET /market/products", "/market/products", None, {"limit": 20}, budget=22),
    Probe("GET /market/products (buyer)", "/market/products", AMIRA, {"limit": 20}, budget=26),
]


class Counting:
    """Counts the statements sent through an engine while `with` is open."""

    def __init__(self, engine):
        self.engine = engine
        self.statements: list[str] = []

    def _before(self, conn, cursor, statement, parameters, context, executemany):
        self.statements.append(statement)

    def __enter__(self):
        event.listen(self.engine.sync_engine, "before_cursor_execute", self._before)
        return self

    def __exit__(self, *exc):
        event.remove(self.engine.sync_engine, "before_cursor_execute", self._before)


def _write(path: str, report: str) -> None:
    Path(path).write_text(report + "\n", encoding="utf-8")


def _shape(statement: str) -> str:
    """A statement without its column list, to tell the repeated ones apart in the report."""
    text = re.sub(r"\s+", " ", statement).strip()
    table = re.search(r"FROM ([\w\.\"]+)", text)
    head = text[:7].upper()
    return f"{head} {table.group(1) if table else ''} | {text[-90:]}"


async def test_query_budget_of_the_demo_routes(api, signup, session, redis, test_bucket, engine):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_phones=[])
    await session.commit()

    tokens = {None: {}}
    for phone in {CHIC, AMIRA}:
        tokens[phone], _ = await signup(phone)

    async def get(path, who, params=None):
        session.expunge_all()  # a request opens a fresh session...
        drop_settings_cache(session)  # ...that has not read the settings yet
        return await api.get(f"/api/v1{path}", params=params, headers=tokens[who])

    # what the probes need to find first: the subject of the week, one thread of each kind
    r = await get("/communities/subjects", None)
    assert r.status_code == 200 and r.json(), r.text
    found = {"subject": r.json()[0]["key"]}
    inbox = (await get("/me/store/inbox", CHIC, {"limit": 50})).json()
    for item in inbox["items"]:
        kind = item["key"].split(":")[0]
        found.setdefault(kind, item["key"])
    assert {"conversation", "comment", "review"} <= set(found), sorted(found)

    rows, repeated = [], {}
    dump = [x for x in os.environ.get("QB_DUMP", "").split("|") if x]  # parts of route names
    lines_dump = []
    for probe in PROBES:
        path = probe.path.format(**found)
        params = {k: v.format(**found) for k, v in probe.params.items() if isinstance(v, str)} | {
            k: v for k, v in probe.params.items() if not isinstance(v, str)
        }
        with Counting(engine) as first:
            started = time.perf_counter()
            r = await get(path, probe.who, params)
            cold_ms = (time.perf_counter() - started) * 1000
        assert r.status_code == 200, (probe.name, r.status_code, r.text[:300])
        with Counting(engine) as second:
            started = time.perf_counter()
            await get(path, probe.who, params)
            warm_ms = (time.perf_counter() - started) * 1000
        rows.append((probe, len(first.statements), len(second.statements), cold_ms, warm_ms))
        repeated[probe.name] = Counter(_shape(s) for s in first.statements)
        if any(part in probe.name for part in dump):
            lines_dump.append("\n" + probe.name)
            lines_dump += [f"  {i:>3} {_shape(s)}" for i, s in enumerate(first.statements, 1)]

    lines = [
        f"{'route':<44} {'sql':>5} {'sql 2nd':>8} {'ms':>7} {'ms 2nd':>7} {'budget':>7}",
        "-" * 84,
    ]
    for probe, first, second, cold_ms, warm_ms in rows:
        lines.append(
            f"{probe.name:<44} {first:>5} {second:>8} {cold_ms:>7.0f} {warm_ms:>7.0f} "
            f"{probe.budget:>7}"
        )
    if os.environ.get("QB_VERBOSE"):
        for probe, *_ in rows:
            lines.append(f"\n{probe.name}: statements that run more than twice")
            for shape, n in repeated[probe.name].most_common():
                if n > 2:
                    lines.append(f"  {n:>4} x {shape}")
    report = "\n".join(lines + lines_dump)
    print("\n" + report)
    if path_out := os.environ.get("QB_REPORT"):
        _write(path_out, report)

    await _batched_answers_are_the_one_by_one_answers(session)
    over = [
        f"{probe.name}: {first} statements, budget {probe.budget}"
        for probe, first, *_ in rows
        if first > probe.budget
    ]
    assert not over, "over the query budget:\n" + "\n".join(over)


async def _batched_answers_are_the_one_by_one_answers(session):
    """The batched versions the budget leans on answer exactly what the one-by-one ones do."""
    from app.models.identity import Profile
    from app.models.images import Image
    from app.services.conversations.reply_time import reply_hours, reply_hours_many
    from app.services.image_match import find_matches, find_matches_many

    photos = list(
        await session.scalars(select(Image).where(Image.status == "indexed").order_by(Image.id))
    )
    assert photos, "the demo seed indexes photos"
    matched = 0
    for public in (True, False):
        for sources in (None, ("original",)):
            many = await find_matches_many(session, photos, public=public, sources=sources)
            for photo in photos:
                one = await find_matches(session, photo, public=public, sources=sources)
                matched += len(one)
                assert [(m.image.id, m.kind, m.distance, m.similarity) for m in many[photo.id]] == [
                    (m.image.id, m.kind, m.distance, m.similarity) for m in one
                ], (photo.id, public, sources)
    assert matched, "the demo has photos that match: the comparison compared something"

    stores = list(await session.scalars(select(Profile.id)))
    many_hours = await reply_hours_many(session, stores)
    for profile_id in stores:
        assert many_hours[profile_id] == await reply_hours(session, profile_id), profile_id
