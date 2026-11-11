import argparse
import asyncio
import math
import re
import time
from dataclasses import dataclass, field
from pathlib import Path

import asyncpg
from alembic.config import Config
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import get_settings
from app.demo.seed import Seeder
from app.redis_client import create_redis
from app.storage import create_s3_client

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"

SKIP = {
    "alembic_version",
    "settings",
    "outbox",
    "ai_cache",
    "ai_models",
    "ai_predictions",
    "ai_feedback",
    "derja_terms",
    "watcher_alerts",
}

TARGETS = {
    "orders": 60_000,
    "claims": 20_000,
    "posts": 50_000,
    "comments": 50_000,
    "user_hides": 30_000,
}

CHILDREN = {
    "orders": ["order_lines", "order_events"],
    "claims": ["claim_entries"],
}

TEXT_TYPES = {"text", "character varying", "character"}
ORDERED_PAIR = re.compile(r"CHECK \(\((\w+) < (\w+)\)\)")


@dataclass
class Column:
    name: str
    type: str
    max_len: int | None
    nullable: bool


@dataclass
class Table:
    name: str
    columns: list[Column]
    pk: list[str]
    fks: dict[str, str] = field(default_factory=dict)
    uniques: list[list[str]] = field(default_factory=list)
    ordered: list[tuple[str, str]] = field(default_factory=list)

    @property
    def has_id(self) -> bool:
        return self.pk == ["id"] and self.col("id").type == "uuid"

    def col(self, name: str) -> Column:
        return next(c for c in self.columns if c.name == name)


async def read_schema(conn: asyncpg.Connection) -> dict[str, Table]:
    tables: dict[str, Table] = {}
    for row in await conn.fetch(
        """
        select c.relname as tbl, a.attname as col, t.typname, format_type(a.atttypid, null) as kind,
               case when a.atttypmod > 4 and t.typname in ('varchar', 'bpchar')
                    then a.atttypmod - 4 end as max_len,
               not a.attnotnull as nullable
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        join pg_type t on t.oid = a.atttypid
        where n.nspname = 'public' and c.relkind = 'r'
          and a.attgenerated = '' and a.attidentity = ''
        order by c.relname, a.attnum
        """
    ):
        table = tables.setdefault(row["tbl"], Table(row["tbl"], [], []))
        table.columns.append(Column(row["col"], row["kind"], row["max_len"], row["nullable"]))
    for row in await conn.fetch(
        """
        select c.relname as tbl, i.indisprimary as pk,
               array(select a.attname from unnest(i.indkey) with ordinality k(attnum, ord)
                     join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
                     order by k.ord) as cols
        from pg_index i
        join pg_class c on c.oid = i.indrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and (i.indisunique or i.indisprimary)
        """
    ):
        table = tables.get(row["tbl"])
        if table is None:
            continue
        if row["pk"]:
            table.pk = list(row["cols"])
        elif row["cols"]:
            table.uniques.append(list(row["cols"]))
    for row in await conn.fetch(
        """
        select c.relname as tbl, a.attname as col, r.relname as ref
        from pg_constraint k
        join pg_class c on c.oid = k.conrelid
        join pg_class r on r.oid = k.confrelid
        join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
        where k.contype = 'f' and n.nspname = 'public' and array_length(k.conkey, 1) = 1
        """
    ):
        if row["tbl"] in tables:
            tables[row["tbl"]].fks[row["col"]] = row["ref"]
    for row in await conn.fetch(
        """
        select c.relname as tbl, pg_get_constraintdef(k.oid) as def
        from pg_constraint k
        join pg_class c on c.oid = k.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where k.contype = 'c' and n.nspname = 'public'
        """
    ):
        pair = ORDERED_PAIR.fullmatch(row["def"])
        if pair and row["tbl"] in tables:
            tables[row["tbl"]].ordered.append((pair[1], pair[2]))
    return tables


def keep_order(table: Table, exprs: dict[str, str]) -> None:
    for low, high in table.ordered:
        a, b = exprs[low], exprs[high]
        exprs[low], exprs[high] = f"least({a}, {b})", f"greatest({a}, {b})"


def cloned(tables: dict[str, Table]) -> list[Table]:
    out = []
    for table in tables.values():
        if table.name in SKIP or not table.pk:
            continue
        if any(table.col(c).type == "uuid" for c in table.pk):
            out.append(table)
    return out


def uniquifier(column: Column, copy: str, tag: str) -> str | None:
    src = f'src."{column.name}"'
    if column.type == "uuid":
        return "gen_random_uuid()"
    if column.type in TEXT_TYPES:
        mark = tag.upper() if column.name == "case_number" else tag
        suffix = f"'{mark}' || {copy}::text"
        if column.max_len:
            room = f"greatest({column.max_len} - length({suffix}), 1)"
            return f"left({src}, {room}) || {suffix}"
        return f"{src} || {suffix}"
    if column.type == "bytea":
        return f"decode(md5(encode({src}, 'hex') || '{tag}' || {copy}::text), 'hex')"
    if column.type in ("integer", "bigint", "smallint"):
        return f"{src} + {copy} * 100000"
    if column.type == "date":
        return f"{src} - {copy}"
    if column.type.startswith("timestamp"):
        return f"{src} - make_interval(secs => {copy})"
    return None


def plan_columns(
    table: Table, remap: set[str], copy: str, tag: str, keep_fks: bool
) -> dict[str, str]:
    exprs = {c.name: f'src."{c.name}"' for c in table.columns}
    keys = table.uniques if table.has_id else [*table.uniques, table.pk]
    for unique in keys:
        if any(c in remap or (c in table.pk and c == "id") for c in unique):
            continue
        plain = [c for c in unique if c not in table.fks]
        done = False
        for name in plain:
            expr = uniquifier(table.col(name), copy, tag)
            if expr:
                exprs[name] = expr
                done = True
                break
        if not done:
            nullable = [c for c in unique if table.col(c).nullable]
            if not nullable:
                raise RuntimeError(f"{table.name}: cannot make {unique} unique in a copy")
            exprs[nullable[0]] = "null"
    if keep_fks:
        return exprs
    for name in table.fks:
        if name in remap:
            exprs[name] = f'coalesce(m_{name}.new_id, src."{name}")'
    return exprs


async def make_maps(conn: asyncpg.Connection, tables: list[Table], copies: int) -> None:
    await conn.execute("drop schema if exists scale cascade; create schema scale")
    for table in tables:
        if not table.has_id:
            continue
        await conn.execute(
            f'create unlogged table scale."{table.name}" as '
            f'select src.id as old_id, g, gen_random_uuid() as new_id from "{table.name}" src, '
            f"generate_series(1, {copies}) g"
        )
        await conn.execute(f'create index on scale."{table.name}" (old_id, g)')


async def copy_worlds(conn: asyncpg.Connection, tables: list[Table], copies: int) -> None:
    mapped = {t.name for t in tables if t.has_id}
    for table in tables:
        remap = {c for c, ref in table.fks.items() if ref in mapped}
        exprs = plan_columns(table, remap, "g.g", "w", keep_fks=False)
        joins = []
        if table.has_id:
            source = f'"{table.name}" src join scale."{table.name}" g on g.old_id = src.id'
            exprs["id"] = "g.new_id"
        else:
            source = f'"{table.name}" src cross join generate_series(1, {copies}) g(g)'
        for name in remap:
            ref = table.fks[name]
            joins.append(
                f'left join scale."{ref}" m_{name} on m_{name}.old_id = src."{name}" '
                f"and m_{name}.g = g.g"
            )
        keep_order(table, exprs)
        cols = ", ".join(f'"{c}"' for c in exprs)
        values = ", ".join(exprs.values())
        await conn.execute(
            f'insert into "{table.name}" ({cols}) select {values} from {source} {" ".join(joins)}'
        )


async def count(conn: asyncpg.Connection, table: str) -> int:
    return await conn.fetchval(f'select count(*) from "{table}"')


async def fill_up(conn: asyncpg.Connection, schema: dict[str, Table], name: str, target: int):
    table = schema[name]
    have = await count(conn, name)
    if have == 0 or have >= target:
        return
    if name == "user_hides":
        await conn.execute(
            """
            insert into user_hides (id, user_id, hidden_user_id, created_at)
            select gen_random_uuid(), a.id, b.id, now() - random() * interval '300 days'
            from (select id from users order by random() limit 400) a
            cross join lateral (select id from users where id <> a.id order by random() limit 80) b
            on conflict do nothing
            """
        )
        return
    copies = math.ceil((target - have) / have)
    await conn.execute(f'drop table if exists scale."fill_{name}"')
    await conn.execute(
        f'create unlogged table scale."fill_{name}" as select src.id as old_id, g, '
        f'gen_random_uuid() as new_id from "{name}" src, generate_series(1, {copies}) g'
    )
    await conn.execute(f'create index on scale."fill_{name}" (old_id, g)')
    exprs = plan_columns(table, set(), "g.g", "f", keep_fks=True)
    exprs["id"] = "g.new_id"
    if "created_at" in exprs:
        exprs["created_at"] = "src.created_at - make_interval(days => g.g)"
    cols = ", ".join(f'"{c}"' for c in exprs)
    await conn.execute(
        f'insert into "{name}" ({cols}) select {", ".join(exprs.values())} '
        f'from "{name}" src join scale."fill_{name}" g on g.old_id = src.id '
        f"order by g.g, src.id limit {target - have}"
    )
    for child in CHILDREN.get(name, []):
        sub = schema[child]
        fk = next(c for c, ref in sub.fks.items() if ref == name)
        exprs = plan_columns(sub, {fk}, "g.g", "f", keep_fks=True)
        exprs[fk] = "g.new_id"
        if sub.has_id:
            exprs["id"] = "gen_random_uuid()"
        cols = ", ".join(f'"{c}"' for c in exprs)
        await conn.execute(
            f'insert into "{child}" ({cols}) select {", ".join(exprs.values())} '
            f'from "{child}" src join scale."fill_{name}" g on g.old_id = src."{fk}" '
            f'where exists (select 1 from "{name}" p where p.id = g.new_id)'
        )


async def connect(database: str) -> asyncpg.Connection:
    s = get_settings()
    return await asyncpg.connect(
        host=s.postgres_host,
        port=s.postgres_port,
        user=s.postgres_user,
        password=s.postgres_password.get_secret_value(),
        database=database,
    )


async def recreate(name: str, template: str | None = None) -> None:
    conn = await connect("postgres")
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        like = f' TEMPLATE "{template}"' if template else ""
        await conn.execute(f'CREATE DATABASE "{name}"{like}')
    finally:
        await conn.close()


async def exists(name: str) -> bool:
    conn = await connect("postgres")
    try:
        return bool(await conn.fetchval("select 1 from pg_database where datname = $1", name))
    finally:
        await conn.close()


def migrate(name: str) -> None:
    cfg = Config(str(ALEMBIC_INI))
    cfg.attributes["database_url"] = get_settings().database_url.set(database=name)
    command.upgrade(cfg, "head")


async def seed_world(name: str, redis_db: int, bucket: str) -> None:
    url = get_settings().database_url.set(database=name)
    engine = create_async_engine(url, poolclass=NullPool)
    redis = create_redis(db=redis_db)
    s3 = create_s3_client()
    try:
        s3.head_bucket(Bucket=bucket)
    except Exception:
        s3.create_bucket(Bucket=bucket)
    try:
        await redis.flushdb()
        async with AsyncSession(engine, expire_on_commit=False) as session:
            await Seeder(session, redis, s3, bucket).run(moderator_emails=[])
            await session.commit()
    finally:
        await redis.aclose()
        await engine.dispose()


async def grow(name: str, factor: int, targets: dict[str, int]) -> dict[str, int]:
    conn = await connect(name)
    try:
        await conn.execute("set session_replication_role = replica")
        schema = await read_schema(conn)
        tables = cloned(schema)
        if factor > 1:
            await make_maps(conn, tables, factor - 1)
            async with conn.transaction():
                await copy_worlds(conn, tables, factor - 1)
        for table, target in targets.items():
            async with conn.transaction():
                await fill_up(conn, schema, table, target)
        await conn.execute("drop schema if exists scale cascade")
        await conn.execute("set session_replication_role = origin")
        await conn.execute("analyze")
        names = ["users", "profiles", "store_details", *targets, "products", "conversations"]
        return {t: await count(conn, t) for t in dict.fromkeys(names)}
    finally:
        await conn.close()


async def build(
    name: str, factor: int, targets: dict[str, int], redis_db: int, bucket: str, reseed: bool
) -> dict[str, int]:
    base = f"{name}_base"
    if reseed or not await exists(base):
        await recreate(base)
        await asyncio.to_thread(migrate, base)
        await seed_world(base, redis_db, bucket)
    await asyncio.to_thread(migrate, base)
    await recreate(name, template=base)
    return await grow(name, factor, targets)


def main() -> None:
    settings = get_settings()
    parser = argparse.ArgumentParser(prog="app.demo.scale")
    parser.add_argument("--factor", type=int, default=50, help="copies of the demo world")
    parser.add_argument("--db", default=f"{settings.postgres_db}_scale", help="its own database")
    parser.add_argument("--redis-db", type=int, default=9)
    parser.add_argument("--bucket", default="evidence-scale")
    parser.add_argument(
        "--reseed", action="store_true", help="seed the demo world again (else reuse <db>_base)"
    )
    for table, target in TARGETS.items():
        parser.add_argument(f"--{table.replace('_', '-')}", type=int, default=target)
    args = parser.parse_args()
    if args.db == settings.postgres_db:
        parser.error("the scale world needs its own database, never the demo one")
    targets = {t: getattr(args, t) for t in TARGETS}
    started = time.perf_counter()
    counts = asyncio.run(
        build(args.db, args.factor, targets, args.redis_db, args.bucket, args.reseed)
    )
    print(f"\n{args.db}: {args.factor}x the demo world in {time.perf_counter() - started:.0f} s")
    for table, n in counts.items():
        print(f"  {table:16} {n:>8}")


if __name__ == "__main__":
    main()
