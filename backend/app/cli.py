"""Command line tools.

    uv run python -m app.cli create-admin --phone "22 123 456"

Creates the account for that number if needed and makes it admin. Then sign in
normally (phone + code); the admin role is active from that sign-in.
"""

import argparse
import asyncio

from sqlalchemy import select

from app.core.crypto import get_crypto
from app.db import SessionLocal, engine
from app.models.users import User
from app.services.audit import audit
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService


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


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("create-admin", help="make a phone number's account admin")
    p.add_argument("--phone", required=True)
    args = parser.parse_args()
    if args.command == "create-admin":

        async def run() -> str:
            try:
                return await create_admin(args.phone)
            finally:
                await engine.dispose()

        print(asyncio.run(run()))


if __name__ == "__main__":
    main()
