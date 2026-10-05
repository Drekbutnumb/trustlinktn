"""The account part of "Mes données": her account (her own name, e-mail, phone, nickname,
language, dates), her saved addresses, her notification choices, the accounts she hides and the
devices signed in (a browser and a system, dates: no address, no token)."""

from typing import Any

from sqlalchemy import select

from app.models.users import Device, Session, UserAddress
from app.services.account.devices import describe_device
from app.services.account.profile import AccountProfileService
from app.services.account_data.export_common import ExportContext
from app.services.account_data.hidden_accounts import HiddenAccountsService
from app.services.addresses.details import decrypt_details


async def files(ctx: ExportContext) -> dict[str, Any]:
    return {
        "account.json": await _account(ctx),
        "addresses.json": await _addresses(ctx),
        "notification_choices.json": (ctx.user.preferences or {}),
        "sessions.json": await _sessions(ctx),
    }


async def _account(ctx: ExportContext) -> dict[str, Any]:
    user = ctx.user
    view = await AccountProfileService(ctx.s, ctx.crypto).view(user)
    hidden = await HiddenAccountsService(ctx.s).listing(user)
    return {
        "nickname": view.nickname,
        "full_name": view.full_name,
        "email": view.email,
        "email_confirmed": view.email_verified,
        "phone": view.phone,  # her own number: for her only
        "language": view.language,
        "account_type": user.account_type,
        "bio": user.bio,
        "created_at": view.created_at,
        "password_set": view.password_set,
        "password_changed_at": view.password_changed_at,
        "hidden_accounts": [{"nickname": h.nickname, "since": h.since} for h in hidden],
    }


async def _addresses(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = await ctx.entities(
        "addresses.json",
        select(UserAddress)
        .where(UserAddress.user_id == ctx.user.id, UserAddress.removed_at.is_(None))
        .order_by(UserAddress.is_default.desc(), UserAddress.created_at, UserAddress.id),
    )
    out = []
    for row in rows:
        details = decrypt_details(ctx.crypto, row.details_encrypted)
        out.append(
            {
                "label": row.label,
                "governorate_code": row.governorate_code,
                "city": row.city,
                "address": details["address"],
                "recipient": details["recipient"],
                "second_phone": details["phone2"],
                "note": row.note,
                "default": row.is_default,
                "created_at": row.created_at,
            }
        )
    return out


async def _sessions(ctx: ExportContext) -> list[dict[str, Any]]:
    """One line per sign-in (a family of refresh tokens), newest first: the device, when it
    started, when it was last used, and when and why it ended."""
    rows = await ctx.rows(
        "sessions.json",
        select(Session, Device)
        .outerjoin(Device, Device.id == Session.device_id)
        .where(Session.user_id == ctx.user.id)
        .order_by(Session.created_at.desc()),
    )
    families: dict[Any, dict[str, Any]] = {}
    for session, device in rows:
        line = families.get(session.family_id)
        used = session.last_used_at or session.created_at
        if line is None:
            info = describe_device(
                device.platform if device else None, device.user_agent if device else None
            )
            line = families[session.family_id] = {
                "browser": info.browser,
                "system": info.system,
                "platform": info.platform,
                "started_at": session.created_at,
                "last_used_at": used,
                "ended_at": None,
                "ended_reason": None,
                "_live": False,
            }
        line["started_at"] = min(line["started_at"], session.created_at)
        line["last_used_at"] = max(line["last_used_at"], used)
        if session.revoked_at is None:
            line["_live"] = True
        elif session.revoked_reason not in ("rotated", "superseded") and (
            line["ended_at"] is None or session.revoked_at > line["ended_at"]
        ):
            line["ended_at"], line["ended_reason"] = session.revoked_at, session.revoked_reason
    out = []
    for line in sorted(families.values(), key=lambda x: x["last_used_at"], reverse=True):
        if line.pop("_live"):
            line["ended_at"] = line["ended_reason"] = None
        out.append(line)
    return out
