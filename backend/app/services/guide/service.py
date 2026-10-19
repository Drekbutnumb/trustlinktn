import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal, get_args

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.home import UserGuide
from app.models.users import Session as SignInToken
from app.models.users import User
from app.services.my_store import MyStoreRef, resolve_my_store
from app.services.ownership import EMAIL_METHOD
from app.services.permissions import has_verified_store
from app.services.settings import get_setting
from app.services.store_page.common import StoreNotFoundError, find_public_store

GUIDE_START = "start"
FIRST_CHAPTER = "essentials"
GUIDE_ROLE = "user"

GuideStatus = Literal["new", "active", "later", "dismissed", "finished"]
GuideTrack = Literal["buyer", "store_pending", "store"]
GuideAction = Literal["start", "step", "chapter_done", "later", "dismiss", "finish", "restart"]
OpenReason = Literal["first", "later", "resume", "track_changed"]
StoreKind = Literal["social", "native"]

ACTIONS: tuple[str, ...] = get_args(GuideAction)
CHAPTER_PATTERN = r"^[a-z]{1,32}$"
STEP_PATTERN = r"^[a-zA-Z]{1,48}$"
_CHAPTER_KEY = re.compile(r"[a-z]{1,32}")
_STEP_KEY = re.compile(r"[a-zA-Z]{1,48}")


@dataclass(frozen=True)
class GuideAccount:
    track: GuideTrack
    store_kind: StoreKind | None
    store_slug: str | None


@dataclass(frozen=True)
class GuideState:
    status: GuideStatus
    track: GuideTrack
    store_kind: StoreKind | None
    store_slug: str | None
    chapter: str | None
    step: str | None
    chapters_done: list[str]
    later_count: int
    later_max: int
    auto_open: bool
    open_reason: OpenReason | None


def _store_kind(ref: MyStoreRef | None) -> StoreKind | None:
    if ref is None:
        return None
    if ref.period is not None:
        return "native" if ref.period.verification_kind == "native" else "social"
    if ref.kind == "here" or (ref.challenge is not None and ref.challenge.method == EMAIL_METHOD):
        return "native"
    return "social"


async def _store_slug(session: AsyncSession, ref: MyStoreRef | None) -> str | None:
    if ref is None or not ref.verified:
        return None
    try:
        store = await find_public_store(session, profile_id=ref.profile.id)
    except StoreNotFoundError:
        return None
    return store.details.slug


async def guide_account(session: AsyncSession, user: User) -> GuideAccount:
    verified = await has_verified_store(session, user)
    if not verified and user.account_type != "store":
        return GuideAccount(track="buyer", store_kind=None, store_slug=None)
    ref = await resolve_my_store(session, user)
    return GuideAccount(
        track="store" if verified else "store_pending",
        store_kind=_store_kind(ref),
        store_slug=await _store_slug(session, ref),
    )


async def sign_in_of(session: AsyncSession, user: User, session_id: uuid.UUID) -> str:
    family = await session.scalar(
        select(SignInToken.family_id).where(
            SignInToken.id == session_id, SignInToken.user_id == user.id
        )
    )
    return str(family or session_id)


async def _row(session: AsyncSession, user: User) -> UserGuide | None:
    return await session.scalar(
        select(UserGuide).where(UserGuide.user_id == user.id, UserGuide.guide == GUIDE_START)
    )


async def _open_reason(
    session: AsyncSession,
    user: User,
    row: UserGuide | None,
    account: GuideAccount,
    session_id: uuid.UUID,
    later_max: int,
) -> OpenReason | None:
    if user.role_code != GUIDE_ROLE or not await get_setting(session, "guide_auto_start"):
        return None
    status = row.status if row is not None else "new"
    if status == "new":
        return "first"
    if status == "active":
        if row.active_session_id == await sign_in_of(session, user, session_id):
            return None
        return "resume"
    if status == "later":
        if row.later_count >= later_max:
            return None
        if row.later_session_id == await sign_in_of(session, user, session_id):
            return None
        return "later"
    if status == "finished" and account.track == "store" and row.track != account.track:
        return "track_changed"
    return None


async def _state(
    session: AsyncSession,
    user: User,
    row: UserGuide | None,
    account: GuideAccount,
    session_id: uuid.UUID,
) -> GuideState:
    later_max = int(await get_setting(session, "guide_later_max"))
    reason = await _open_reason(session, user, row, account, session_id, later_max)
    return GuideState(
        status=row.status if row is not None else "new",
        track=account.track,
        store_kind=account.store_kind,
        store_slug=account.store_slug,
        chapter=row.chapter if row is not None else None,
        step=row.step if row is not None else None,
        chapters_done=list(row.chapters_done) if row is not None else [],
        later_count=row.later_count if row is not None else 0,
        later_max=later_max,
        auto_open=reason is not None,
        open_reason=reason,
    )


async def guide_state(session: AsyncSession, user: User, session_id: uuid.UUID) -> GuideState:
    account = await guide_account(session, user)
    return await _state(session, user, await _row(session, user), account, session_id)


def _key(value: str | None, pattern: re.Pattern[str], what: str) -> str | None:
    if value is None:
        return None
    if not pattern.fullmatch(value):
        raise ValidationFailedError(f"{what}: an app key ({pattern.pattern})")
    return value


async def _locked_row(session: AsyncSession, user: User) -> UserGuide:
    await session.execute(
        insert(UserGuide)
        .values(user_id=user.id, guide=GUIDE_START)
        .on_conflict_do_nothing(index_elements=["user_id", "guide"])
    )
    return await session.scalar(
        select(UserGuide)
        .where(UserGuide.user_id == user.id, UserGuide.guide == GUIDE_START)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


async def guide_act(
    session: AsyncSession,
    user: User,
    session_id: uuid.UUID,
    action: str,
    chapter: str | None = None,
    step: str | None = None,
) -> GuideState:
    if action not in ACTIONS:
        raise ValidationFailedError(f"action: one of {', '.join(ACTIONS)}")
    chapter = _key(chapter, _CHAPTER_KEY, "chapter")
    step = _key(step, _STEP_KEY, "step")
    if action == "step" and (chapter is None or step is None):
        raise ValidationFailedError("a step needs its chapter and its step")
    if action == "chapter_done" and chapter is None:
        raise ValidationFailedError("chapter_done needs the chapter")

    account = await guide_account(session, user)
    row = await _locked_row(session, user)
    now = datetime.now(UTC)
    if action in ("start", "step", "restart", "chapter_done"):
        row.active_session_id = await sign_in_of(session, user, session_id)
    if action in ("start", "step", "restart"):
        row.status = "active"
        row.started_at = row.started_at or now
        if action == "restart":
            row.chapter, row.step, row.chapters_done = FIRST_CHAPTER, None, []
        else:
            row.chapter, row.step = chapter or FIRST_CHAPTER, step
    elif action == "chapter_done":
        if chapter not in row.chapters_done:
            row.chapters_done = [*row.chapters_done, chapter]
    elif action == "later":
        sign_in = await sign_in_of(session, user, session_id)
        if row.status != "later" or row.later_session_id != sign_in:
            row.later_count += 1
        row.status, row.later_session_id = "later", sign_in
    elif action == "dismiss":
        if row.status != "dismissed":
            row.dismissed_at = now
        row.status = "dismissed"
    elif action == "finish":
        if row.status != "finished":
            row.finished_at = now
        row.status = "finished"
    row.track = account.track
    row.updated_at = now
    await session.flush()
    return await _state(session, user, row, account, session_id)
