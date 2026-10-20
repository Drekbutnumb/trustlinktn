import argparse
import asyncio
import getpass
from datetime import UTC, datetime

from sqlalchemy import select

from app.core.crypto import get_crypto
from app.db import SessionLocal, engine
from app.models.users import User
from app.services.audit import audit
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.passwords import check_password, hash_password_async
from app.services.permissions import STAFF_ROLES
from app.services.settings import get_setting
from app.services.signup import find_user_by_phone


async def create_admin(phone: str, session_factory=SessionLocal) -> str:
    e164 = normalize_phone(phone)
    async with session_factory() as session:
        ident, _ = await IdentityService(session, get_crypto()).add("phone", e164, source="cli")
        user = await session.scalar(select(User).where(User.phone_identifier_id == ident.id))
        if user is None:
            user = User(phone_identifier_id=ident.id, role_code="admin")
            session.add(user)
            await session.flush()
            action = "created"
        else:
            previous = user.role_code
            user.role_code = "admin"
            action = f"promoted from {previous}"
        audit(session, None, "user.set_role", "user", user.id, {"to": "admin", "via": "cli"})
        await session.commit()
    return f"{mask_phone(e164)}: admin ({action})"


async def set_staff_password(phone: str, password: str, session_factory=SessionLocal) -> str:
    e164 = normalize_phone(phone)
    async with session_factory() as session:
        user = await find_user_by_phone(session, get_crypto(), e164)
        if user is None or user.role_code not in STAFF_ROLES:
            return f"{mask_phone(e164)}: no staff account"
        check_password(
            password,
            await get_setting(session, "password_min_length"),
            nickname=user.nickname,
            phone_e164=e164,
        )
        user.password_hash = await hash_password_async(password)
        user.password_changed_at = datetime.now(UTC)
        audit(session, None, "user.staff_password_set", "user", user.id, {"via": "cli"})
        await session.commit()
    return f"{mask_phone(e164)}: staff password set"


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("create-admin", help="make a phone number's account admin")
    p.add_argument("--phone", required=True)
    p = sub.add_parser("staff-password", help="set a staff account's password (asked, hidden)")
    p.add_argument("--phone", required=True)
    args = parser.parse_args()
    if args.command == "create-admin":

        async def run() -> str:
            try:
                return await create_admin(args.phone)
            finally:
                await engine.dispose()

        print(asyncio.run(run()))
    if args.command == "staff-password":
        password = getpass.getpass("New staff password: ")

        async def run_password() -> str:
            try:
                return await set_staff_password(args.phone, password)
            finally:
                await engine.dispose()

        print(asyncio.run(run_password()))


if __name__ == "__main__":
    main()
