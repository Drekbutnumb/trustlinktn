import uuid

from sqlalchemy import select

from app.core.crypto import get_crypto
from app.models.stores import StoreDetailChange, StoreDetails
from app.models.system import Setting
from app.models.users import User
from app.services.account.profile import own_phone
from tests.db.market_world import API, code, open_store, relax_limits

__all__ = [
    "API",
    "changes",
    "close_store",
    "code",
    "get_settings_of",
    "open_store",
    "owner_phone",
    "patch_settings",
    "relax_limits",
    "relax_sms_limits",
    "set_status",
    "start_close",
]

STORE = f"{API}/me/store"


async def relax_sms_limits(session) -> None:
    for key, value in {"otp_per_phone_10min": 50, "otp_per_phone_day": 100}.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


async def get_settings_of(api, headers) -> dict:
    r = await api.get(f"{STORE}/settings", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def patch_settings(api, headers, **body):
    return await api.patch(f"{STORE}/settings", json=body, headers=headers)


async def owner_phone(session, user_id: uuid.UUID) -> str:
    user = await session.get_one(User, user_id)
    return await own_phone(session, get_crypto(), user)


async def start_close(api, headers):
    return await api.post(f"{STORE}/close/start", headers=headers)


async def close_store(api, sms, headers, name: str = "Chic Store"):
    started = await start_close(api, headers)
    assert started.status_code == 200, started.text
    return await api.post(
        f"{STORE}/close",
        json={
            "challenge_id": started.json()["challenge_id"],
            "code": sms.last_code(),
            "name": name,
        },
        headers=headers,
    )


async def changes(session, profile_id: uuid.UUID, *fields: str) -> list[StoreDetailChange]:
    stmt = select(StoreDetailChange).where(StoreDetailChange.profile_id == profile_id)
    if fields:
        stmt = stmt.where(StoreDetailChange.field.in_(fields))
    return list(await session.scalars(stmt.order_by(StoreDetailChange.created_at)))


async def set_status(session, profile_id: uuid.UUID, status: str, **fields) -> None:
    details = await session.get_one(StoreDetails, profile_id, populate_existing=True)
    details.status = status
    for name, value in fields.items():
        setattr(details, name, value)
    await session.commit()
