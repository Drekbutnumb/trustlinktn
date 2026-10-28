import re
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.demo.personas import DEMO_PASSWORD, Persona, nickname
from app.models.users import User
from app.services.nicknames import is_taken
from app.services.staff_accounts.accounts import StaffAccountService
from app.services.staff_accounts.common import staff_by_email

_NOT_NICKNAME = re.compile(r"[^a-z0-9._]")
NICKNAME_MIN, NICKNAME_MAX = 3, 20


def display_name_of(nick: str) -> str:
    return nick.split(".")[0].replace("_", " ").title() or nick


async def create_persona_staff(
    session: AsyncSession,
    redis: Redis,
    crypto: IdentifierCrypto,
    persona: Persona,
    age_days: int = 0,
) -> User:
    nick = nickname(persona.key)
    row = await StaffAccountService(session, redis, crypto).create(
        None,
        email=persona.email or "",
        nickname=nick,
        display_name=display_name_of(nick),
        role=persona.role,
        password=DEMO_PASSWORD,
    )
    if age_days:
        await session.execute(
            update(User)
            .where(User.id == row.user.id)
            .values(created_at=datetime.now(UTC) - timedelta(days=age_days))
        )
        await session.refresh(row.user)
    return row.user


async def free_nickname(session: AsyncSession, email: str) -> str:
    base = _NOT_NICKNAME.sub("", email.partition("@")[0].lower())
    base = (base + "staff")[:NICKNAME_MAX] if len(base) < NICKNAME_MIN else base[:NICKNAME_MAX]
    candidate, n = base, 1
    while await is_taken(session, candidate):
        n += 1
        suffix = str(n)
        candidate = base[: NICKNAME_MAX - len(suffix)] + suffix
    return candidate


async def promote_to_demo_staff(
    session: AsyncSession, redis: Redis, crypto: IdentifierCrypto, email: str, role: str
) -> str:
    existing = await staff_by_email(session, crypto, email)
    if existing is not None:
        existing.role_code = role
        await session.flush()
        return f"{role.capitalize()}: {email} (existing staff account, now {role})"
    nick = await free_nickname(session, email)
    await StaffAccountService(session, redis, crypto).create(
        None,
        email=email,
        nickname=nick,
        display_name=display_name_of(nick),
        role=role,
        password=DEMO_PASSWORD,
    )
    return f"{role.capitalize()}: {email} (password {DEMO_PASSWORD}, e-mail code off)"


async def ensure_persona_staff(
    session: AsyncSession, redis: Redis, crypto: IdentifierCrypto, persona: Persona
) -> User:
    existing = await staff_by_email(session, crypto, persona.email or "")
    if existing is not None:
        return existing
    return await create_persona_staff(session, redis, crypto, persona)
