import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.credibility import Appeal
from app.models.identity import IdentifierEdge, Profile
from app.models.ownership import (
    NATIVE_VALID_UNTIL,
    OPEN_CHALLENGE_STATUSES,
    OwnershipChallenge,
    OwnershipPeriod,
)
from app.models.system import OutboxJob
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.business_phone import BusinessPhoneService
from app.services.claims import ConflictError
from app.services.identity.service import IdentityService, resolve
from app.services.inbox import notify_user
from app.services.my_store import NATIVE_PLATFORM
from app.services.permissions import is_staff
from app.services.settings import get_setting

_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
RESOLVABLE_STORE_PLATFORMS = {"tayara"}


def new_code() -> str:
    return "TL-" + "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))


EMAIL_METHOD = "email"


def refuse_native_link(url: str) -> None:
    parsed = resolve("profile", url).profile
    if parsed is not None and parsed.platform == NATIVE_PLATFORM:
        raise ValidationFailedError(
            "a store page on TrustLinkTN is verified by its owner's e-mail, not by a code",
            code="not_a_store",
        )


def code_in_text(code: str, text: str) -> bool:

    def squash(s: str) -> str:
        return "".join(ch for ch in s.upper() if ch.isalnum())

    return squash(code) in squash(text)


@dataclass
class StoreView:
    profile: Profile
    period: OwnershipPeriod

    @property
    def active(self) -> bool:
        return self.period.valid_until > datetime.now(UTC)


@dataclass
class OwnChallenge:
    challenge: OwnershipChallenge
    profile: Profile
    appealable: bool
    appeal_id: uuid.UUID | None


@dataclass
class ReviewItem:
    challenge: OwnershipChallenge
    profile: Profile
    store_currently_verified: bool
    verified_by_requester: bool


class OwnershipService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    async def active_period(self, profile_id: uuid.UUID) -> OwnershipPeriod | None:
        return await self.s.scalar(
            select(OwnershipPeriod).where(
                OwnershipPeriod.profile_id == profile_id, OwnershipPeriod.ended_at.is_(None)
            )
        )

    async def start(self, user: User, url: str) -> tuple[OwnershipChallenge, Profile]:
        refuse_native_link(url)
        ident, _ = await self.identity.add("profile", url, source="ownership")
        profile = await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        if profile is None:
            raise ValidationFailedError("that link is not a store profile", code="not_a_store")
        if profile.needs_resolution and profile.platform_code not in RESOLVABLE_STORE_PLATFORMS:
            raise ValidationFailedError(
                "paste your store's profile link (for example tiktok.com/@name or "
                "facebook.com/name), not a share link",
                code="profile_link_needed",
            )

        period = await self.active_period(profile.id)
        now = datetime.now(UTC)
        if period and period.valid_until > now and period.user_id != user.id:
            raise ConflictError(
                "this store is already verified by someone else", code="store_already_verified"
            )

        existing = await self.s.scalar(
            select(OwnershipChallenge).where(
                OwnershipChallenge.user_id == user.id,
                OwnershipChallenge.profile_id == profile.id,
                OwnershipChallenge.status.in_(OPEN_CHALLENGE_STATUSES),
            )
        )
        if existing and existing.expires_at > now:
            return existing, profile
        if existing:
            existing.status = "expired"
            await self.s.flush()

        hours = int(await get_setting(self.s, "ownership_challenge_ttl_hours"))
        challenge = OwnershipChallenge(
            user_id=user.id,
            profile_id=profile.id,
            code=new_code(),
            expires_at=now + timedelta(hours=hours),
        )
        self.s.add(challenge)
        await self.s.flush()
        await self.s.refresh(challenge)
        return challenge, profile

    async def get_own(
        self, user: User, challenge_id: uuid.UUID, lock: bool = False
    ) -> OwnershipChallenge:
        challenge = await self.s.get(
            OwnershipChallenge,
            challenge_id,
            with_for_update=True if lock else None,
            populate_existing=lock,
        )
        if challenge is None or challenge.user_id != user.id:
            raise NotFoundError("verification not found")
        return challenge

    async def withdraw(self, user: User, challenge_id: uuid.UUID) -> OwnershipChallenge:
        challenge = await self.get_own(user, challenge_id, lock=True)
        period = await self.active_period(challenge.profile_id)
        if (
            challenge.status != "verified"
            or period is None
            or period.challenge_id != challenge.id
            or period.user_id != user.id
        ):
            raise ConflictError(
                "only the verification that made you the owner can be withdrawn",
                code="challenge_closed",
            )
        period.ended_at = datetime.now(UTC)
        period.ended_reason = "owner_withdrew"
        challenge.status = "withdrawn"
        await self.s.flush()
        profile = await self.s.get_one(Profile, challenge.profile_id)
        await self._unlink_owner(user.id, profile, user.id)
        await self.s.flush()
        return challenge

    def _ensure_open(self, challenge: OwnershipChallenge) -> None:
        if challenge.method == EMAIL_METHOD:
            raise AppError(
                "confirm your e-mail address to verify this store", code="challenge_closed"
            )
        if challenge.status not in OPEN_CHALLENGE_STATUSES:
            raise AppError(f"verification is {challenge.status}", code="challenge_closed")
        if challenge.expires_at <= datetime.now(UTC):
            challenge.status = "expired"
            raise AppError("code expired, start again", code="challenge_expired")

    async def submit_screenshot(
        self, user: User, challenge_id: uuid.UUID, evidence_id: uuid.UUID
    ) -> OwnershipChallenge:
        challenge = await self.get_own(user, challenge_id, lock=True)
        self._ensure_open(challenge)
        ev = await self.s.get(Evidence, evidence_id)
        if (
            ev is None
            or ev.uploader_user_id != user.id
            or ev.status != "uploaded"
            or ev.entry_id is not None
            or ev.kind_code != "profile_screenshot"
        ):
            raise ValidationFailedError(
                "upload a profile_screenshot showing the code first", code="evidence_invalid"
            )
        challenge.evidence_id = ev.id
        challenge.method = "screenshot"
        challenge.status = "pending_review"
        await self.s.flush()
        return challenge

    async def record_check(
        self,
        challenge: OwnershipChallenge,
        result: str,
        owner_text: str | None,
        body_text: str | None = None,
    ) -> OwnershipChallenge:
        challenge.attempts += 1
        challenge.last_checked_at = datetime.now(UTC)
        in_owner_text = owner_text is not None and code_in_text(challenge.code, owner_text)
        in_body = body_text is not None and code_in_text(challenge.code, body_text)
        if result == "ok" and (in_owner_text or in_body):
            challenge.method = "bio_code"
            if await self._other_owner_period(challenge):
                challenge.last_check_result = "store_already_verified"
                challenge.status = "failed"
            elif in_owner_text:
                challenge.last_check_result = "code_found"
                await self._grant(challenge, decided_by=None)
            else:
                challenge.last_check_result = "code_in_page_body"
                challenge.status = "pending_review"
        else:
            challenge.last_check_result = "code_not_found" if result == "ok" else result
            challenge.status = "pending"
        await self.s.flush()
        return challenge

    async def decide(
        self, moderator: User, challenge_id: uuid.UUID, approve: bool, reason: str
    ) -> OwnershipChallenge:
        if not is_staff(moderator):
            raise ForbiddenError("not allowed")
        challenge = await self.s.get(OwnershipChallenge, challenge_id, with_for_update=True)
        if challenge is None:
            raise NotFoundError("verification not found")
        if challenge.status != "pending_review":
            raise AppError("nothing to review", code="challenge_closed")
        if challenge.user_id == moderator.id:
            raise ForbiddenError("can't review your own store", code="conflict_of_interest")
        challenge.decision_reason = reason.strip()
        if approve:
            await self._grant(challenge, decided_by=moderator.id)
        else:
            challenge.status = "rejected"
            challenge.decided_by = moderator.id
            challenge.decided_at = datetime.now(UTC)
        audit(
            self.s,
            moderator.id,
            f"ownership.{challenge.status}",
            "ownership_challenge",
            challenge.id,
            {"reason": challenge.decision_reason, "profile_id": str(challenge.profile_id)},
        )
        await notify_user(
            self.s,
            challenge.user_id,
            "store.verified" if challenge.status == "verified" else "store.refused",
            {"profile_id": str(challenge.profile_id), "challenge_id": str(challenge.id)},
        )
        await self.s.flush()
        return challenge

    async def _other_owner_period(self, challenge: OwnershipChallenge) -> OwnershipPeriod | None:
        period = await self.active_period(challenge.profile_id)
        if (
            period
            and period.user_id != challenge.user_id
            and period.valid_until > datetime.now(UTC)
        ):
            return period
        return None

    async def _grant(
        self,
        challenge: OwnershipChallenge,
        decided_by: uuid.UUID | None,
        kind: str = "social",
    ) -> None:
        if await self._other_owner_period(challenge):
            raise ConflictError(
                "this store is currently verified by someone else",
                code="store_already_verified",
            )
        now = datetime.now(UTC)
        if kind == "native":
            valid_until = NATIVE_VALID_UNTIL
        else:
            days = int(await get_setting(self.s, "ownership_valid_days"))
            valid_until = now + timedelta(days=days)
        period = await self.active_period(challenge.profile_id)
        profile = await self.s.get_one(Profile, challenge.profile_id)
        if period and period.user_id == challenge.user_id:
            if period.verification_kind != "native":
                period.valid_until = valid_until
        else:
            if period:
                period.ended_at = now
                period.ended_reason = "new_owner"
                await self.s.flush()
                await self._unlink_owner(period.user_id, profile, decided_by)
            self.s.add(
                OwnershipPeriod(
                    profile_id=challenge.profile_id,
                    user_id=challenge.user_id,
                    challenge_id=challenge.id,
                    started_at=now,
                    valid_until=valid_until,
                    verification_kind=kind,
                )
            )
        challenge.status = "verified"
        challenge.decided_by = decided_by
        challenge.decided_at = now

        owner = await self.s.get_one(User, challenge.user_id)
        await self.identity.add_edge(
            owner.phone_identifier_id,
            profile.identifier_id,
            "owner_linked",
            source_type="ownership",
            source_id=str(challenge.id),
            respect_removed=False,
        )
        self.s.add(
            OutboxJob(job_type="store.verified", payload={"challenge_id": str(challenge.id)})
        )
        await self.s.flush()

    async def _unlink_owner(
        self, previous_owner_id: uuid.UUID, profile: Profile, actor_id: uuid.UUID | None
    ) -> None:
        await BusinessPhoneService(self.s, self.crypto).end_for_store(
            profile.id, "owner_changed", actor_id=actor_id
        )
        previous = await self.s.get_one(User, previous_owner_id)
        a, b = sorted((previous.phone_identifier_id, profile.identifier_id))
        edge = await self.s.scalar(
            select(IdentifierEdge).where(
                IdentifierEdge.identifier_a_id == a,
                IdentifierEdge.identifier_b_id == b,
                IdentifierEdge.reason_code == "owner_linked",
                IdentifierEdge.status != "removed",
            )
        )
        if edge is not None:
            await self.identity.remove_edge(
                edge.id, reason="store changed owner", actor_id=actor_id
            )

    async def my_stores(self, user: User, active_only: bool = True) -> list[StoreView]:
        query = (
            select(Profile, OwnershipPeriod)
            .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
            .where(OwnershipPeriod.user_id == user.id, OwnershipPeriod.ended_at.is_(None))
            .order_by(OwnershipPeriod.started_at)
        )
        if active_only:
            query = query.where(OwnershipPeriod.valid_until > datetime.now(UTC))
        return [StoreView(p, per) for p, per in await self.s.execute(query)]

    async def my_challenges(self, user: User, limit: int = 100) -> list[OwnChallenge]:
        rows = list(
            await self.s.execute(
                select(OwnershipChallenge, Profile)
                .join(Profile, Profile.id == OwnershipChallenge.profile_id)
                .where(OwnershipChallenge.user_id == user.id)
                .order_by(OwnershipChallenge.created_at.desc(), OwnershipChallenge.id.desc())
                .limit(limit)
            )
        )
        decided = {c.id: c.decided_at for c, _ in rows if c.status == "rejected"}
        appeals = {}
        if decided:
            for a in await self.s.scalars(
                select(Appeal).where(
                    Appeal.appellant_id == user.id,
                    Appeal.target_type == "ownership_rejection",
                    Appeal.target_id.in_(decided),
                )
            ):
                if a.decision_at == decided[a.target_id]:
                    appeals[a.target_id] = a
        window = timedelta(days=int(await get_setting(self.s, "appeal_window_days")))
        now = datetime.now(UTC)
        return [
            OwnChallenge(
                challenge=c,
                profile=p,
                appealable=c.status == "rejected"
                and c.decided_at is not None
                and c.decided_at >= now - window
                and c.id not in appeals,
                appeal_id=appeals[c.id].id if c.id in appeals else None,
            )
            for c, p in rows
        ]

    async def review_queue(self) -> list[ReviewItem]:
        rows = await self.s.execute(
            select(OwnershipChallenge, Profile)
            .join(Profile, Profile.id == OwnershipChallenge.profile_id)
            .where(OwnershipChallenge.status == "pending_review")
            .order_by(OwnershipChallenge.created_at)
        )
        now = datetime.now(UTC)
        items = []
        for challenge, profile in rows:
            period = await self.active_period(profile.id)
            valid = period is not None and period.valid_until > now
            items.append(
                ReviewItem(
                    challenge=challenge,
                    profile=profile,
                    store_currently_verified=valid,
                    verified_by_requester=valid and period.user_id == challenge.user_id,
                )
            )
        return items
