import asyncio
import os

import asyncpg
from alembic.config import Config

from alembic import command
from app.core.config import get_settings
from tests.db.conftest import _WORKER, ALEMBIC_INI, _recreate


async def _rows(url, sql):
    conn = await asyncpg.connect(
        host=url.host,
        port=url.port,
        user=url.username,
        password=url.password,
        database=url.database,
    )
    try:
        return [tuple(r) for r in await conn.fetch(sql)]
    finally:
        await conn.close()


def test_the_staff_accounts_migration_goes_down_and_up_again():
    s = get_settings()
    name = f"{os.environ.get('TEST_DB_NAME') or s.postgres_db + '_test'}_staffmig"
    if _WORKER:
        name = f"{name}_{_WORKER}"
    asyncio.run(_recreate(name))
    url = s.database_url.set(database=name)
    cfg = Config(str(ALEMBIC_INI))
    cfg.attributes["database_url"] = url

    def columns():
        return dict(
            asyncio.run(
                _rows(
                    url,
                    "SELECT column_name, is_nullable FROM information_schema.columns "
                    "WHERE table_name = 'users' "
                    "AND column_name IN ('phone_identifier_id', 'email_code_on_at')",
                )
            )
        )

    command.upgrade(cfg, "head")
    assert columns() == {"phone_identifier_id": "YES", "email_code_on_at": "YES"}
    asyncio.run(
        _rows(
            url,
            "INSERT INTO users (role_code, nickname, display_name) "
            "VALUES ('admin', 'nour.team', 'Nour') RETURNING id",
        )
    )
    try:
        asyncio.run(_rows(url, "INSERT INTO users (role_code, nickname) VALUES ('user', 'a.user')"))
    except asyncpg.CheckViolationError:
        refused = True
    else:
        refused = False
    assert refused

    command.downgrade(cfg, "0065")
    assert columns() == {"phone_identifier_id": "NO"}
    kept = asyncio.run(
        _rows(
            url,
            "SELECT u.nickname, u.role_code, i.display_hint FROM users u "
            "JOIN identifiers i ON i.id = u.phone_identifier_id",
        )
    )
    assert kept == [("nour.team", "admin", "no phone")]

    command.upgrade(cfg, "head")
    assert columns() == {"phone_identifier_id": "YES", "email_code_on_at": "YES"}
