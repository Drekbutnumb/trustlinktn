import argparse
import asyncio
import getpass

from app.core.crypto import get_crypto
from app.db import SessionLocal, engine
from app.redis_client import create_redis
from app.services.email import mask_email
from app.services.staff_accounts.accounts import StaffAccountService
from app.services.staff_accounts.common import staff_by_email


async def create_staff(
    email: str,
    nickname: str,
    name: str,
    role: str,
    password: str,
    session_factory=SessionLocal,
    redis=None,
) -> str:
    own_redis = redis is None
    redis = redis or create_redis()
    try:
        async with session_factory() as session:
            row = await StaffAccountService(session, redis, get_crypto()).create(
                None,
                email=email,
                nickname=nickname,
                display_name=name,
                role=role,
                password=password,
            )
            await session.commit()
    finally:
        if own_redis:
            await redis.aclose()
    return f"{mask_email(row.email)}: {row.user.role_code} created ({row.user.nickname})"


async def set_staff_password(
    email: str, password: str, session_factory=SessionLocal, redis=None
) -> str:
    own_redis = redis is None
    redis = redis or create_redis()
    try:
        async with session_factory() as session:
            crypto = get_crypto()
            user = await staff_by_email(session, crypto, email)
            if user is None:
                return f"{mask_email(email)}: no staff account"
            await StaffAccountService(session, redis, crypto).set_password(None, user.id, password)
            await session.commit()
    finally:
        if own_redis:
            await redis.aclose()
    return f"{mask_email(email)}: staff password set, sessions signed out"


def _ask_twice(label: str) -> str:
    first = getpass.getpass(f"{label}: ")
    if getpass.getpass(f"{label} (again): ") != first:
        raise SystemExit("the two passwords differ")
    return first


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("create-staff", help="create a moderator or admin account (password asked)")
    p.add_argument("--email", required=True)
    p.add_argument("--nickname", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--role", required=True, choices=["moderator", "admin"])
    p = sub.add_parser("staff-password", help="set a staff account's password (asked, hidden)")
    p.add_argument("--email", required=True)
    args = parser.parse_args()
    password = _ask_twice(
        "Password of the new staff account" if args.command == "create-staff" else "New password"
    )

    async def run() -> str:
        try:
            if args.command == "create-staff":
                return await create_staff(args.email, args.nickname, args.name, args.role, password)
            return await set_staff_password(args.email, password)
        finally:
            await engine.dispose()

    print(asyncio.run(run()))


if __name__ == "__main__":
    main()
