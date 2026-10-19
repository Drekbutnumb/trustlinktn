import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.core.config import get_settings
from app.models.users import Device, Session, User
from app.services.account.alerts import set_alert


@dataclass
class DemoDevice:
    key: str
    platform: str
    user_agent: str
    first_seen_days: float
    rotations: list[float]


DEVICES = [
    DemoDevice(
        key="demo-amira-android-phone",
        platform="web",
        user_agent=(
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/126.0.0.0 Mobile Safari/537.36"
        ),
        first_seen_days=31,
        rotations=[31, 9, 1.1],
    ),
    DemoDevice(
        key="demo-amira-old-laptop",
        platform="web",
        user_agent=(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0"
        ),
        first_seen_days=40,
        rotations=[40, 12],
    ),
]


async def build_account(seeder) -> None:
    s, now = seeder.s, datetime.now(UTC)
    amira: User = seeder.who("amira")
    ttl = timedelta(days=get_settings().refresh_token_ttl_days)
    for demo in DEVICES:
        device = Device(
            user_id=amira.id,
            device_key_hash=hashlib.sha256(demo.key.encode()).digest(),
            platform=demo.platform,
            user_agent=demo.user_agent,
            first_seen=now - timedelta(days=demo.first_seen_days),
            last_seen=now - timedelta(days=demo.rotations[-1]),
        )
        s.add(device)
        await s.flush()
        family, previous = uuid.uuid4(), None
        for days_ago in demo.rotations:
            at = now - timedelta(days=days_ago)
            row = Session(
                user_id=amira.id,
                device_id=device.id,
                family_id=family,
                refresh_token_hash=hashlib.sha256(secrets.token_bytes(32)).digest(),
                expires_at=at + ttl,
                created_at=at,
            )
            s.add(row)
            await s.flush()
            if previous is not None:
                previous.revoked_at = at
                previous.revoked_reason = "rotated"
                previous.replaced_by_id = row.id
                previous.last_used_at = at
            previous = row
    await s.flush()

    set_alert(amira, True)
    await s.execute(update(User).where(User.id == amira.id).values(email_verified_at=None))
    await s.flush()

    seeder.report.append(
        "Account settings: Amira has her phone, a password and the sign-in alert, an unconfirmed "
        f"e-mail ('compte protégé 3 sur 4'), and {len(DEVICES)} devices signed in (an Android "
        "phone seen yesterday, a laptop last used 12 days ago); the device you sign in from "
        "shows as the current one"
    )
    seeder.cheat += [
        (
            "Step 26: Amira's account settings (protection 3 of 4: the e-mail is unconfirmed)",
            "GET /api/v1/me/settings (as buyer_amira)",
        ),
        (
            "Step 26: her signed-in devices (two seeded + this one), sign one out",
            "GET /api/v1/me/sessions, DELETE /api/v1/me/sessions/{id}, "
            "POST /api/v1/me/sessions/revoke-others (as buyer_amira)",
        ),
        (
            "Step 26: confirm her e-mail (the link and the code are in the demo inbox)",
            "POST /api/v1/auth/email/resend, then POST /api/v1/auth/email/verify-code",
        ),
        (
            "Step 26: change her e-mail / phone (code to the new one, notice to the old number)",
            "POST /api/v1/me/email/change + /confirm, POST /api/v1/me/phone/change/start + /verify",
        ),
        (
            "Step 26: the alert on a new sign-in (a sign-in from a new device writes a bell line)",
            "PUT /api/v1/me/security {alert_new_sign_in}",
        ),
    ]
