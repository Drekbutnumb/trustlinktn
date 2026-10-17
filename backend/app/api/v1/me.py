import uuid
from dataclasses import asdict
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Path
from pydantic import BaseModel, Field

from app.api.deps import Claims, CurrentUser, CurrentUserAllowSuspended, DbSession, RedisDep
from app.core.crypto import get_crypto
from app.models.identity import Identifier
from app.services.community.filters import raise_if_blocked
from app.services.community.present import check_display_name
from app.services.counters import my_counters
from app.services.guide.service import (
    CHAPTER_PATTERN,
    STEP_PATTERN,
    GuideAction,
    GuideState,
    GuideStatus,
    GuideTrack,
    OpenReason,
    StoreKind,
    guide_act,
    guide_state,
)
from app.services.home_feed import mark_tour_seen, reset_tour, seen_tours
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
    disputes_to_answer: int = Field(
        description="my disputes (reporter or reported party) where the next move is mine: the "
        "same claims as `to_answer` of /me/claims/counts and the disputes of /me/todo (a late "
        "first answer still possible included)"
    )
    # As a buyer: orders to confirm, or to mark received / not received.
    orders_to_act: int
    store_to_do: int | None = Field(
        description="store accounts only (null otherwise): 1 while not verified, then the tasks "
        "of its Aujourd'hui (GET /me/store/today, every group; the tasks put off until tomorrow "
        "left out)"
    )
    # Conversations with something unread for me, on either side (the other side's messages after
    # my last read).
    messages_unread: int | None
    # Saved things (products, posts, followed disputes and stores, searches) that changed since I
    # last looked: the badge of "Enregistrés".
    saved_unseen: int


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
        saved_unseen=c.saved_unseen,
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


# ---------- guided tours (HOME-7) ----------

TourKey = Annotated[
    str,
    Path(
        pattern=r"^[a-z0-9][a-z0-9.\-]{0,47}$",
        description='a code the app chooses ("home", "home.communities"...)',
    ),
]


class ToursOut(BaseModel):
    seen: list[str] = Field(description="the tours this account has seen, oldest first")


@router.get("/tours", response_model=ToursOut, summary="The tours I have seen")
async def get_my_tours(user: CurrentUserAllowSuspended, session: DbSession) -> ToursOut:
    """Signed in (a suspended account too). The keys of the guided tours and first-visit hints
    this account has seen: the app shows a tour only when its key is not here."""
    return ToursOut(seen=await seen_tours(session, user))


@router.put("/tours/{key}", response_model=ToursOut, summary="I have seen this tour")
async def mark_my_tour_seen(
    key: TourKey, user: CurrentUserAllowSuspended, session: DbSession
) -> ToursOut:
    """Signed in. The account has seen this tour. Idempotent. A new tour is a new key: no
    server change. Returns the keys seen.

    Errors: `422 invalid_input` (a key is lowercase letters, digits, dots and dashes, 1 to 48)."""
    await mark_tour_seen(session, user, key)
    await session.commit()
    return ToursOut(seen=await seen_tours(session, user))


@router.delete("/tours/{key}", response_model=ToursOut, summary="Replay this tour")
async def reset_my_tour(
    key: TourKey, user: CurrentUserAllowSuspended, session: DbSession
) -> ToursOut:
    """Signed in. The tour counts as not seen again, so the app shows it next time ("replay
    the tour"). Idempotent. Returns the keys still seen.

    Errors: `422 invalid_input` (invalid key)."""
    await reset_tour(session, user, key)
    await session.commit()
    return ToursOut(seen=await seen_tours(session, user))


# ---------- the guide "Premiers pas" (docs/contracts/guide.md) ----------


class GuideOut(BaseModel):
    status: GuideStatus = Field(
        description='new (never opened) | active (a chapter under way) | later ("Plus tard") | '
        'dismissed ("Ne plus afficher") | finished'
    )
    track: GuideTrack = Field(
        description="buyer (staff too) | store_pending (a store account not verified yet) | "
        "store (a verified store): which steps the app shows"
    )
    store_kind: StoreKind | None = Field(
        description="social (its page elsewhere) | native (born on TrustLinkTN); null for a buyer"
    )
    store_slug: str | None = Field(
        description="the store's public page (/stores/<slug>) while it has one (open, paused, "
        "closed), else null: the steps on that page are skipped"
    )
    chapter: str | None = Field(description="the chapter under way (the app's key)")
    step: str | None = Field(description="the step shown last in it (the app's key)")
    chapters_done: list[str] = Field(description="the chapters finished, in the order they were")
    later_count: int = Field(description='how many times "Plus tard" was chosen')
    later_max: int = Field(description='"Plus tard" brings it back while later_count is below this')
    auto_open: bool = Field(description="the app opens the guide by itself now")
    open_reason: OpenReason | None = Field(
        description="what it opens on: first (the welcome) | later (the welcome, at a new "
        'sign-in after "Plus tard") | resume ("Reprendre") | track_changed (the store was '
        "verified: its chapter, once); null when auto_open is false"
    )

    @classmethod
    def of(cls, state: GuideState) -> "GuideOut":
        return cls(**asdict(state))


class GuideIn(BaseModel):
    action: GuideAction = Field(
        description="start | step | chapter_done | later | dismiss | finish | restart"
    )
    chapter: str | None = Field(
        default=None, pattern=CHAPTER_PATTERN, description='the app\'s chapter key ("essentials")'
    )
    step: str | None = Field(
        default=None, pattern=STEP_PATTERN, description='the app\'s step key ("verifyStore")'
    )


@router.get("/guide", response_model=GuideOut, summary="My guide")
async def get_my_guide(
    user: CurrentUserAllowSuspended, claims: Claims, session: DbSession
) -> GuideOut:
    """Signed in (a suspended account too). Where the account's guide "Premiers pas" stands, the
    track it is on (the steps are the app's) and whether the app opens it by itself now
    (`auto_open`, `open_reason`): never for staff or with the setting `guide_auto_start` off;
    a new guide opens on the welcome; "Plus tard" brings it back at the next sign-in (not in the
    one it was chosen in), fewer than `later_max` times; a guide under way offers "Reprendre"; a
    store verified after the guide was finished gets its chapter once; "Ne plus afficher" never.
    Writes nothing."""
    return GuideOut.of(await guide_state(session, user, claims.session_id))


@router.put("/guide", response_model=GuideOut, summary="Move my guide on")
async def update_my_guide(
    body: GuideIn, user: CurrentUserAllowSuspended, claims: Claims, session: DbSession
) -> GuideOut:
    """Signed in (a suspended account too). One action on the account's guide; returns its new
    state. `start` (the chapter given, else "essentials"; the step given, else none), `step`
    (the step shown now: `chapter` and `step` needed), `chapter_done` (`chapter` needed; kept
    once), `later` ("Plus tard": back at the next sign-in), `dismiss` ("Ne plus afficher"),
    `finish`, `restart` (from "essentials" again, the chapters done emptied; the "Plus tard"
    count kept). The first action creates the row.

    Errors: `422 invalid_input` (an unknown action; a chapter key that is not 1 to 32 lowercase
    letters, a step key not 1 to 48 letters; `step` without its chapter and step; `chapter_done`
    without its chapter)."""
    state = await guide_act(session, user, claims.session_id, body.action, body.chapter, body.step)
    await session.commit()
    return GuideOut.of(state)
