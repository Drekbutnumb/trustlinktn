"""Store ownership verification.

1. start: the user pastes the store link and gets a one-time code (e.g. TL-7F3K9Q),
   bound to that user and that store, valid 48 h.
2a. automatic: the user puts the code in the store bio; browser automation checks
    the public page (step 8c).
2b. fallback: the user uploads a screenshot of the bio with the code; a moderator
    confirms or rejects it.
3. grant: an ownership period (valid 90 days, then re-verify). The owner's phone is
   linked to the store in the identity graph. The badge says "owner verified",
   never "trusted". Claims can't be removed by claiming a store.
"""

import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.identity import Profile
from app.models.ownership import OPEN_CHALLENGE_STATUSES, OwnershipChallenge, OwnershipPeriod
from app.models.system import OutboxJob
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.identity.service import IdentityService
from app.services.permissions import is_staff
from app.services.settings import get_setting

_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L


def new_code() -> str:
    return "TL-" + "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))


def code_in_text(code: str, text: str) -> bool:
    """Tolerant match: case, spaces and dashes don't matter ("tl 7f3k9q" counts)."""

    def squash(s: str) -> str:
        return "".join(ch for ch in s.upper() if ch.isalnum())

    return squash(code) in squash(text)


@dataclass
class StoreView:
    profile: Profile
    period: OwnershipPeriod


class OwnershipService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.identity = IdentityService(session, crypto)

    async def active_period(self, profile_id: uuid.UUID) -> OwnershipPeriod | None:
        return await self.s.scalar(
            select(OwnershipPeriod).where(
                OwnershipPeriod.profile_id == profile_id, OwnershipPeriod.ended_at.is_(None)
            )
        )

    # ---------- start ----------

    async def start(self, user: User, url: str) -> tuple[OwnershipChallenge, Profile]:
        ident, _ = await self.identity.add("profile", url, source="ownership")
        profile = await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        if profile is None:
            raise ValidationFailedError("that link is not a store profile", code="not_a_store")

        period = await self.active_period(profile.id)
        now = datetime.now(UTC)
        if period and period.valid_until > now and period.user_id != user.id:
            # Store sold or disputed: goes through a moderator, never automatic.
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

    async def get_own(self, user: User, challenge_id: uuid.UUID) -> OwnershipChallenge:
        challenge = await self.s.get(OwnershipChallenge, challenge_id, with_for_update=True)
        if challenge is None or challenge.user_id != user.id:
            raise NotFoundError("verification not found")
        return challenge

    def _ensure_open(self, challenge: OwnershipChallenge) -> None:
        if challenge.status not in OPEN_CHALLENGE_STATUSES:
            raise AppError(f"verification is {challenge.status}", code="challenge_closed")
        if challenge.expires_at <= datetime.now(UTC):
            challenge.status = "expired"
            raise AppError("code expired, start again", code="challenge_expired")

    # ---------- fallback: screenshot ----------

    async def submit_screenshot(
        self, user: User, challenge_id: uuid.UUID, evidence_id: uuid.UUID
    ) -> OwnershipChallenge:
        challenge = await self.get_own(user, challenge_id)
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

    # ---------- automatic check result (browser automation, 8c) ----------

    async def record_check(
        self, challenge: OwnershipChallenge, result: str, page_text: str | None
    ) -> OwnershipChallenge:
        """result: ok | blocked | not_found | error. Grants ownership if the code is there."""
        challenge.attempts += 1
        challenge.last_checked_at = datetime.now(UTC)
        if result == "ok" and page_text is not None and code_in_text(challenge.code, page_text):
            challenge.method = "bio_code"
            challenge.last_check_result = "code_found"
            await self._grant(challenge, decided_by=None)
        else:
            challenge.last_check_result = "code_not_found" if result == "ok" else result
            challenge.status = "pending"  # user can retry or fall back to a screenshot
        await self.s.flush()
        return challenge

    # ---------- moderator ----------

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
        await self.s.flush()
        return challenge

    # ---------- grant ----------

    async def _grant(self, challenge: OwnershipChallenge, decided_by: uuid.UUID | None) -> None:
        now = datetime.now(UTC)
        days = int(await get_setting(self.s, "ownership_valid_days"))
        period = await self.active_period(challenge.profile_id)
        if period and period.user_id == challenge.user_id:
            period.valid_until = now + timedelta(days=days)  # re-verification extends
        else:
            if period:  # previous owner's period had expired
                period.ended_at = now
                period.ended_reason = "new_owner"
                await self.s.flush()
            self.s.add(
                OwnershipPeriod(
                    profile_id=challenge.profile_id,
                    user_id=challenge.user_id,
                    challenge_id=challenge.id,
                    started_at=now,
                    valid_until=now + timedelta(days=days),
                )
            )
        challenge.status = "verified"
        challenge.decided_by = decided_by
        challenge.decided_at = now

        # Same person: link the owner's phone and the store in the identity graph.
        owner = await self.s.get_one(User, challenge.user_id)
        profile = await self.s.get_one(Profile, challenge.profile_id)
        await self.identity.add_edge(
            owner.phone_identifier_id,
            profile.identifier_id,
            "owner_linked",
            source_type="ownership",
            source_id=str(challenge.id),
        )
        self.s.add(
            OutboxJob(job_type="store.verified", payload={"challenge_id": str(challenge.id)})
        )
        await self.s.flush()

    # ---------- reading ----------

    async def my_stores(self, user: User) -> list[StoreView]:
        rows = await self.s.execute(
            select(Profile, OwnershipPeriod)
            .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
            .where(OwnershipPeriod.user_id == user.id, OwnershipPeriod.ended_at.is_(None))
            .order_by(OwnershipPeriod.started_at)
        )
        return [StoreView(p, per) for p, per in rows]

    async def review_queue(self) -> list[OwnershipChallenge]:
        return list(
            await self.s.scalars(
                select(OwnershipChallenge)
                .where(OwnershipChallenge.status == "pending_review")
                .order_by(OwnershipChallenge.created_at)
            )
        )
