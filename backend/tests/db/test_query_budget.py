import json
import math
import os
import re
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import pytest
from sqlalchemy import event, select, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.demo.seed import Seeder
from app.services.settings import drop_settings_cache
from app.storage import create_s3_client

pytestmark = pytest.mark.budget

CHIC = "98 100 200"
AMIRA = "22 510 101"
RUNS = max(int(os.environ.get("QB_RUNS", "2")), 2)
BIG_ROWS = int(os.environ.get("QB_BIG_ROWS", "5000"))


@dataclass
class Probe:
    name: str
    path: str
    who: str | None
    params: dict = field(default_factory=dict)
    budget: int = 0


PROBES = [
    Probe("GET /me/store/orders/board", "/me/store/orders/board", CHIC, budget=26),
    Probe("GET /me/store/inbox", "/me/store/inbox", CHIC, budget=25),
    Probe("GET /me/store/inbox/{conversation}", "/me/store/inbox/{conversation}", CHIC, budget=21),
    Probe("GET /me/store/inbox/{comment}", "/me/store/inbox/{comment}", CHIC, budget=18),
    Probe("GET /me/store/inbox/{review}", "/me/store/inbox/{review}", CHIC, budget=18),
    Probe("GET /me/store/market/bench", "/me/store/market/bench", CHIC, budget=18),
    Probe("GET /me/store/today", "/me/store/today", CHIC, budget=41),
    Probe("GET /me/store/today/glance", "/me/store/today/glance", CHIC, budget=53),
    Probe("GET /me/store/reputation", "/me/store/reputation", CHIC, budget=49),
    Probe(
        "GET /public/disputes?sort=for_you",
        "/public/disputes",
        AMIRA,
        {"sort": "for_you", "limit": 50},
        budget=19,
    ),
    Probe("GET /public/disputes (newest)", "/public/disputes", AMIRA, {"limit": 50}, budget=18),
    Probe(
        "GET /feed?subject=",
        "/feed",
        AMIRA,
        {"subject": "{subject}", "limit": 20},
        budget=40,
    ),
    Probe("GET /feed?tab=for_you", "/feed", AMIRA, {"tab": "for_you", "limit": 20}, budget=40),
    Probe("GET /public/stores/{slug} (signed out)", "/public/stores/chic-store", None, budget=56),
    Probe("GET /public/stores/{slug} (buyer)", "/public/stores/chic-store", AMIRA, budget=67),
    Probe(
        "GET /public/stores/{slug}/reviews", "/public/stores/chic-store/reviews", None, budget=14
    ),
    Probe("GET /me/orders", "/me/orders", AMIRA, {"limit": 50}, budget=16),
    Probe("GET /market/products", "/market/products", None, {"limit": 20}, budget=21),
    Probe("GET /market/products (buyer)", "/market/products", AMIRA, {"limit": 20}, budget=25),
    Probe("GET /search?q=", "/search", AMIRA, {"q": "robe"}, budget=38),
    Probe("GET /search?type=posts", "/search", AMIRA, {"q": "robe", "type": "posts"}, budget=36),
    Probe("GET /directory/stores?q=", "/directory/stores", None, {"q": "chic"}, budget=14),
    Probe("GET /me/todo (store)", "/me/todo", CHIC, budget=26),
    Probe("GET /me/todo (buyer)", "/me/todo", AMIRA, budget=15),
    Probe("GET /me/deadlines (store)", "/me/deadlines", CHIC, budget=13),
]


async def _lift_search_limit(session) -> None:
    await session.execute(
        text(
            "insert into settings (key, value) values ('search_per_minute', '100000'::jsonb) "
            "on conflict (key) do update set value = excluded.value"
        )
    )
    await session.commit()


class Counting:
    def __init__(self, engine):
        self.engine = engine
        self.statements: list[str] = []
        self.calls: list[tuple[str, object]] = []

    def _before(self, conn, cursor, statement, parameters, context, executemany):
        self.statements.append(statement)
        if not executemany:
            self.calls.append((statement, parameters))

    def __enter__(self):
        event.listen(self.engine.sync_engine, "before_cursor_execute", self._before)
        return self

    def __exit__(self, *exc):
        event.remove(self.engine.sync_engine, "before_cursor_execute", self._before)


@dataclass
class Measure:
    probe: Probe
    sql: int
    sql_again: int
    cold_ms: float
    p50_ms: float
    p95_ms: float
    seq_scans: list[str]
    statements: list[str]


def _write(path: str, report: str) -> None:
    Path(path).write_text(report + "\n", encoding="utf-8")


def _shape(statement: str) -> str:
    text_ = re.sub(r"\s+", " ", statement).strip()
    table = re.search(r"FROM ([\w\.\"]+)", text_)
    head = text_[:7].upper()
    return f"{head} {table.group(1) if table else ''} | {text_[-90:]}"


def _percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    return ordered[max(math.ceil(pct * len(ordered)) - 1, 0)]


def _nodes(plan: dict):
    yield plan
    for child in plan.get("Plans", []):
        yield from _nodes(child)


async def _seq_scans(engine, calls, big: dict[str, float]) -> list[str]:
    found: list[str] = []
    async with engine.connect() as conn:
        trans = await conn.begin()
        try:
            for statement, parameters in calls:
                if not re.match(r"\s*(SELECT|WITH)\b", statement, re.IGNORECASE):
                    continue
                result = await conn.exec_driver_sql(
                    f"EXPLAIN (ANALYZE, FORMAT JSON) {statement}", parameters
                )
                raw = result.scalar()
                plan = (json.loads(raw) if isinstance(raw, str) else raw)[0]["Plan"]
                for node in _nodes(plan):
                    relation = node.get("Relation Name")
                    if node["Node Type"] == "Seq Scan" and big.get(relation, 0) >= BIG_ROWS:
                        where = node.get("Filter", "")[:120]
                        found.append(
                            f"{relation} ({int(big[relation])} rows, "
                            f"{node.get('Actual Total Time', 0):.1f} ms) {where}"
                            f"\n      in: {_shape(statement)}"
                        )
        finally:
            await trans.rollback()
    return sorted(set(found))


async def _big_tables(engine) -> dict[str, float]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "select relname, reltuples from pg_class c join pg_namespace n "
                "on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'"
            )
        )
        return {name: tuples for name, tuples in rows}


async def _found_keys(get) -> dict[str, str]:
    r = await get("/communities/subjects", None)
    assert r.status_code == 200 and r.json(), r.text
    found = {"subject": r.json()[0]["key"]}
    inbox = (await get("/me/store/inbox", CHIC, {"limit": 50})).json()
    for item in inbox["items"]:
        kind = item["key"].split(":")[0]
        found.setdefault(kind, item["key"])
    assert {"conversation", "comment", "review"} <= set(found), sorted(found)
    return found


async def _measure(get, engine, explain: bool) -> list[Measure]:
    found = await _found_keys(get)
    big = await _big_tables(engine) if explain else {}
    rows: list[Measure] = []
    for probe in PROBES:
        path = probe.path.format(**found)
        params = {k: v.format(**found) for k, v in probe.params.items() if isinstance(v, str)} | {
            k: v for k, v in probe.params.items() if not isinstance(v, str)
        }
        timings: list[float] = []
        counts: list[Counting] = []
        for _ in range(RUNS):
            with Counting(engine) as counting:
                started = time.perf_counter()
                r = await get(path, probe.who, params)
                timings.append((time.perf_counter() - started) * 1000)
            assert r.status_code == 200, (probe.name, r.status_code, r.text[:300])
            counts.append(counting)
        warm = timings[1:]
        seq = await _seq_scans(engine, counts[0].calls, big) if explain else []
        rows.append(
            Measure(
                probe,
                len(counts[0].statements),
                len(counts[1].statements),
                timings[0],
                _percentile(warm, 0.5),
                _percentile(warm, 0.95),
                seq,
                counts[0].statements,
            )
        )
    return rows


def _report(rows: list[Measure], title: str) -> str:
    lines = [
        title,
        f"{'route':<44} {'sql':>5} {'sql 2nd':>8} {'ms':>7} {'p50':>7} {'p95':>7} {'budget':>7}",
        "-" * 92,
    ]
    for m in rows:
        lines.append(
            f"{m.probe.name:<44} {m.sql:>5} {m.sql_again:>8} {m.cold_ms:>7.0f} {m.p50_ms:>7.0f} "
            f"{m.p95_ms:>7.0f} {m.probe.budget:>7}"
        )
    scans = [(m.probe.name, s) for m in rows for s in m.seq_scans]
    if scans:
        lines.append(f"\nsequential scans on tables of {BIG_ROWS}+ rows (EXPLAIN ANALYZE):")
        lines += [f"  {name}: {scan}" for name, scan in scans]
    if os.environ.get("QB_VERBOSE"):
        for m in rows:
            lines.append(f"\n{m.probe.name}: statements that run more than twice")
            for shape, n in Counter(_shape(s) for s in m.statements).most_common():
                if n > 2:
                    lines.append(f"  {n:>4} x {shape}")
    dump = [x for x in os.environ.get("QB_DUMP", "").split("|") if x]
    for m in rows:
        if any(part in m.probe.name for part in dump):
            lines.append("\n" + m.probe.name)
            lines += [f"  {i:>3} {_shape(s)}" for i, s in enumerate(m.statements, 1)]
    return "\n".join(lines)


def _save(rows: list[Measure], report: str) -> None:
    print("\n" + report)
    if path_out := os.environ.get("QB_REPORT"):
        _write(path_out, report)
    if path_json := os.environ.get("QB_JSON"):
        data = {
            m.probe.name: {
                "sql": m.sql,
                "cold_ms": round(m.cold_ms, 1),
                "p50_ms": round(m.p50_ms, 1),
                "p95_ms": round(m.p95_ms, 1),
                "budget": m.probe.budget,
                "seq_scans": m.seq_scans,
            }
            for m in rows
        }
        _write(path_json, json.dumps(data, indent=2))


def _over_budget(rows: list[Measure]) -> list[str]:
    return [
        f"{m.probe.name}: {m.sql} statements, budget {m.probe.budget}"
        for m in rows
        if m.sql > m.probe.budget
    ]


async def test_query_budget_of_the_demo_routes(api, signup, session, redis, test_bucket, engine):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_emails=[])
    await session.commit()
    await _lift_search_limit(session)

    tokens = {None: {}}
    for phone in {CHIC, AMIRA}:
        tokens[phone], _ = await signup(phone)

    async def get(path, who, params=None):
        session.expunge_all()
        drop_settings_cache(session)
        return await api.get(f"/api/v1{path}", params=params, headers=tokens[who])

    rows = await _measure(get, engine, explain=bool(os.environ.get("QB_EXPLAIN")))
    _save(rows, _report(rows, f"demo data, {RUNS} runs per route"))

    await _batched_answers_are_the_one_by_one_answers(session)
    over = _over_budget(rows)
    assert not over, "over the query budget:\n" + "\n".join(over)


async def test_query_budget_at_scale(api, sms):
    name = os.environ.get("QB_SCALE")
    if not name:
        pytest.skip("QB_SCALE=<database> runs the probes on the big world of app.demo.scale")
    from app.db import get_session
    from app.main import app
    from tests.signup_flow import bearer, sign_in

    scale_engine = create_async_engine(
        get_settings().database_url.set(database=name), poolclass=NullPool
    )
    try:
        async with AsyncSession(scale_engine, expire_on_commit=False) as scale:

            async def _session():
                yield scale

            app.dependency_overrides[get_session] = _session
            await _lift_search_limit(scale)
            tokens = {None: {}}
            for phone in (CHIC, AMIRA):
                tokens[phone] = bearer(await sign_in(api, sms, phone))

            async def get(path, who, params=None):
                scale.expunge_all()
                drop_settings_cache(scale)
                return await api.get(f"/api/v1{path}", params=params, headers=tokens[who])

            rows = await _measure(get, scale_engine, explain=True)
            orders = await scale.scalar(text("select count(*) from orders"))
            _save(rows, _report(rows, f"{name}: {orders} orders, {RUNS} runs per route"))
            over = _over_budget(rows)
            assert not over, "over the query budget at scale:\n" + "\n".join(over)
    finally:
        await scale_engine.dispose()


async def _batched_answers_are_the_one_by_one_answers(session):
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

    from app.models.claims import Claim
    from app.models.users import User
    from app.services.parties import party_role, party_roles

    claims = list(await session.scalars(select(Claim).order_by(Claim.id)))
    respondents = 0
    for user in await session.scalars(select(User).order_by(User.id)):
        roles = await party_roles(session, user, claims)
        for claim in claims:
            assert roles[claim.id] == await party_role(session, user, claim), (user.id, claim.id)
            respondents += roles[claim.id] == "respondent"
    assert respondents, "the demo has respondents: the comparison compared something"
