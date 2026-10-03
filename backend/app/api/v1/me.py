import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, CurrentUserAllowSuspended, DbSession, RedisDep
from app.core.crypto import get_crypto
from app.models.identity import Identifier
from app.services.community.filters import raise_if_blocked
from app.services.community.present import check_display_name
from app.services.counters import my_counters
from app.services.inbox import unread_count
from app.services.parties import represented_carriers
from app.services.permissions import has_verified_store
from app.services.sanctions import OwnSanction, SanctionService
from app.services.settings import get_setting
from app.services.signup import decrypt_full_name, user_email

router = APIRouter(prefix="/api/v1/me", tags=["me"])


class PreferencesOut(BaseModel):
    # Feed "For you" learns from my follows, reactions, comments and reads; false = the
    # same popular (hot) order as everyone.
    personalization: bool = True


class PreferencesIn(BaseModel):
    """Send only the preferences to change."""

    personalization: bool | None = None


class MeOut(BaseModel):
    id: uuid.UUID
    phone: str  # masked
    role: str
    status: str  # active | suspended (a suspended account can still reply and appeal)
    display_name: str | None
    # Sign-up form fields (null for accounts made before it). Nickname is public; full
    # name and email are private (only here, and for staff).
    nickname: str | None
    full_name: str | None
    email: str | None
    email_verified: bool
    account_type: str | None  # buyer | store
    has_password: bool
    language: str
    # What the app shows this person (menus, bell).
    verified_store: bool  # store tools: order book, buyer checks, report a buyer
    represented_carriers: list[str]  # delivery companies they answer claims for
    unread_notifications: int
    preferences: PreferencesOut


class MeUpdateIn(BaseModel):
    """Send only the fields to change."""

    display_name: str | None = Field(
        default=None, min_length=2, max_length=64, examples=["Amira B."]
    )
    language: Literal["ar", "fr", "en"] | None = Field(
        default=None, description="language of the app and of the messages we send"
    )
    preferences: PreferencesIn | None = None


async def _out(user, session) -> MeOut:
    phone = await session.get_one(Identifier, user.phone_identifier_id)
    crypto = get_crypto()
    return MeOut(
        id=user.id,
        phone=phone.display_hint,
        role=user.role_code,
        status=user.status,
        display_name=user.display_name,
        nickname=user.nickname,
        full_name=decrypt_full_name(crypto, user),
        email=user_email(crypto, user),
        email_verified=user.email_verified_at is not None,
        account_type=user.account_type,
        has_password=user.password_hash is not None,
        language=user.language,
        verified_store=await has_verified_store(session, user),
        represented_carriers=await represented_carriers(session, user.id),
        unread_notifications=await unread_count(session, user.id),
        preferences=PreferencesOut.model_validate(user.preferences or {}),
    )


@router.get("", response_model=MeOut, summary="My account")
async def get_me(user: CurrentUserAllowSuspended, session: DbSession) -> MeOut:
    """Signed-in user (a suspended account too). Returns the profile (masked phone; my
    own full name and email in full), status and what the app should show: store tools,
    represented delivery companies, unread notifications. Never the phone in clear."""
    return await _out(user, session)


@router.patch("", response_model=MeOut, summary="Update my profile")
async def update_me(body: MeUpdateIn, user: CurrentUser, session: DbSession) -> MeOut:
    """Signed-in, active user. Changes the display name, language and/or preferences
    (merged: send only the ones to change); returns the updated account.

    The display name is shown publicly next to everything I write in communities, so it
    follows the community text rules: `422 phone_number_not_allowed` (a phone number,
    or 8+ digits) and `422 accusation_not_allowed` (a label word), with `field:
    "display_name"` and the spans. `display_name: null` removes it (a pseudonym shows)."""
    changes = body.model_dump(exclude_unset=True)
    prefs = changes.pop("preferences", None) or {}
    if changes.get("language", "") is None:
        del changes["language"]  # null = unchanged (the column has no "none")
    if changes.get("display_name") is not None:
        name = " ".join(changes["display_name"].split())  # no line breaks / runs of spaces
        words = [str(w) for w in await get_setting(session, "label_words")]
        raise_if_blocked(check_display_name(name, words), "display_name")
        changes["display_name"] = name or None
    for field, value in changes.items():
        setattr(user, field, value)
    prefs = {k: v for k, v in prefs.items() if v is not None}
    if prefs:
        user.preferences = {**(user.preferences or {}), **prefs}  # new dict: JSONB change
    await session.commit()
    return await _out(user, session)


class CountersOut(BaseModel):
    """The numbers of the app frame: the left menu's badges and the bell."""

    notifications_unread: int
    # My disputes (reporter or reported party) where the next move is mine.
    disputes_to_answer: int
    # As a buyer: orders to confirm, or to mark received / not received.
    orders_to_act: int
    # Store accounts only (null otherwise): 1 while not verified, then confirmed orders to ship.
    store_to_do: int | None
    # Conversations are not built yet: always null for now.
    messages_unread: int | None


@router.get("/counters", response_model=CountersOut, summary="My counters (menu badges, bell)")
async def get_my_counters(user: CurrentUserAllowSuspended, session: DbSession) -> CountersOut:
    """Signed-in user (a suspended account too: it can still answer its disputes). One call
    for every number the app frame shows; read it on each page load."""
    c = await my_counters(session, user)
    return CountersOut(
        notifications_unread=c.notifications_unread,
        disputes_to_answer=c.disputes_to_answer,
        orders_to_act=c.orders_to_act,
        store_to_do=c.store_to_do,
        messages_unread=c.messages_unread,
    )


class MySanctionOut(BaseModel):
    """A restriction on my account. Never says who imposed it."""

    id: uuid.UUID  # target_id of an appeal (POST /appeals, target_type "sanction")
    kind: str  # filing_suspended | lookups_suspended | account_suspended
    source: str  # staff (a moderator) | strikes (automatic, dismissed claims)
    reason: str
    starts_at: datetime
    ends_at: datetime | None  # null: until lifted
    lifted_at: datetime | None
    active: bool
    appealable: bool  # active and not appealed yet
    appeal_id: uuid.UUID | None  # my appeal of it (GET /me/appeals)
    appeal_status: str | None  # open | upheld | overturned

    @classmethod
    def of(cls, x: OwnSanction) -> "MySanctionOut":
        s = x.sanction
        return cls(
            id=s.id,
            kind=s.kind,
            source=s.source,
            reason=s.reason,
            starts_at=s.starts_at,
            ends_at=s.ends_at,
            lifted_at=s.lifted_at,
            active=x.active,
            appealable=x.appealable,
            appeal_id=x.appeal.id if x.appeal else None,
            appeal_status=x.appeal.status if x.appeal else None,
        )


@router.get("/sanctions", response_model=list[MySanctionOut], summary="My sanctions")
async def list_my_sanctions(
    user: CurrentUserAllowSuspended, session: DbSession, redis: RedisDep
) -> list[MySanctionOut]:
    """Signed-in user (a suspended account too). Restrictions on my account, active and
    past, newest first. Appeal an `appealable` one with `POST /appeals {target_type:
    "sanction", target_id: id}`."""
    return [MySanctionOut.of(x) for x in await SanctionService(session, redis).own(user.id)]
