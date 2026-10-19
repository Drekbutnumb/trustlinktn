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

A store born on TrustLinkTN (platform "trustlinktn", services/native_store.py) is never
verified by a code: its challenge has method "email" and the account's e-mail confirmation
grants a "native" period that never ends by itself and is never re-checked (no outside
page to re-read). Its link can't start a code verification here.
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

_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L
# Platforms whose store links are always "to resolve" (Tayara shop pages): allowed.
RESOLVABLE_STORE_PLATFORMS = {"tayara"}


def new_code() -> str:
    return "TL-" + "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))


EMAIL_METHOD = "email"  # the challenge of a store born here: the account's e-mail confirms it


def refuse_native_link(url: str) -> None:
    """A store born on TrustLinkTN is verified by its owner's e-mail, never by a code in a
    bio: its link can't start (or be given to) a code verification. `422 not_a_store`.
    Checked before anything is written (no profile is created for the link)."""
    parsed = resolve("profile", url).profile  # invalid_identifier
    if parsed is not None and parsed.platform == NATIVE_PLATFORM:
        raise ValidationFailedError(
            "a store page on TrustLinkTN is verified by its owner's e-mail, not by a code",
            code="not_a_store",
        )


def code_in_text(code: str, text: str) -> bool:
    """Tolerant match: case, spaces and dashes don't matter ("tl 7f3k9q" counts)."""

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
    """One of my store verification attempts (GET /me/ownership-challenges)."""

    challenge: OwnershipChallenge
    profile: Profile
    appealable: bool  # rejected by a moderator, within the appeal window, not appealed yet
    appeal_id: uuid.UUID | None  # my appeal of the rejection


@dataclass
class ReviewItem:
    """A screenshot verification waiting for a moderator, with what they need to judge."""

    challenge: OwnershipChallenge
    profile: Profile
    store_currently_verified: bool  # someone holds a valid ownership of this store now
    verified_by_requester: bool  # ...and it's the requester (a re-verification)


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

    # ---------- start ----------

    async def start(self, user: User, url: str) -> tuple[OwnershipChallenge, Profile]:
        refuse_native_link(url)
        ident, _ = await self.identity.add("profile", url, source="ownership")
        profile = await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        if profile is None:
            raise ValidationFailedError("that link is not a store profile", code="not_a_store")
        if profile.needs_resolution and profile.platform_code not in RESOLVABLE_STORE_PLATFORMS:
            # Share / short links (fb.me, facebook.com/share, vm.tiktok.com, listings):
            # ownership must sit on the store's own profile, where claims are filed.
            raise ValidationFailedError(
                "paste your store's profile link (for example tiktok.com/@name or "
                "facebook.com/name), not a share link",
                code="profile_link_needed",
            )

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

    async def get_own(
        self, user: User, challenge_id: uuid.UUID, lock: bool = False
    ) -> OwnershipChallenge:
        """lock=True only for paths that change it (a status poll never waits)."""
        challenge = await self.s.get(
            OwnershipChallenge,
            challenge_id,
            with_for_update=True if lock else None,
            populate_existing=lock,
        )
        if challenge is None or challenge.user_id != user.id:
            raise NotFoundError("verification not found")
        return challenge

    def _ensure_open(self, challenge: OwnershipChallenge) -> None:
        if challenge.method == EMAIL_METHOD:
            # A store born here: no bio check, no screenshot; the e-mail confirms it.
            raise AppError(
                "confirm your e-mail address to verify this store", code="challenge_closed"
            )
        if challenge.status not in OPEN_CHALLENGE_STATUSES:
            raise AppError(f"verification is {challenge.status}", code="challenge_closed")
        if challenge.expires_at <= datetime.now(UTC):
            challenge.status = "expired"
            raise AppError("code expired, start again", code="challenge_expired")

    # ---------- fallback: screenshot ----------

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

    # ---------- automatic check result (browser automation, 8c) ----------

    async def record_check(
        self,
        challenge: OwnershipChallenge,
        result: str,
        owner_text: str | None,
        body_text: str | None = None,
    ) -> OwnershipChallenge:
        """result: ok | blocked | not_found | error. Grants ownership if the code is there."""
        challenge.attempts += 1
        challenge.last_checked_at = datetime.now(UTC)
        in_owner_text = owner_text is not None and code_in_text(challenge.code, owner_text)
        in_body = body_text is not None and code_in_text(challenge.code, body_text)
        if result == "ok" and (in_owner_text or in_body):
            challenge.method = "bio_code"
            if await self._other_owner_period(challenge):
                # Someone verified this store meanwhile: a moderator handles disputes.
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
        audit(
            self.s,
            moderator.id,
            f"ownership.{challenge.status}",
            "ownership_challenge",
            challenge.id,
            {"reason": challenge.decision_reason, "profile_id": str(challenge.profile_id)},
        )
        # The store page promised it: "la réponse arrive dans vos notifications".
        await notify_user(
            self.s,
            challenge.user_id,
            "store.verified" if challenge.status == "verified" else "store.refused",
            {"profile_id": str(challenge.profile_id), "challenge_id": str(challenge.id)},
        )
        await self.s.flush()
        return challenge

    # ---------- grant ----------

    async def _other_owner_period(self, challenge: OwnershipChallenge) -> OwnershipPeriod | None:
        """Another user's still-valid ownership of this store, if any."""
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
        """kind "social": a code on the outside page, valid `ownership_valid_days`;
        "native": a store born here (e-mail), valid until NATIVE_VALID_UNTIL (never ends by
        itself, never re-dated)."""
        # Never take a valid ownership away silently (approval, bio check, appeal).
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
            if period.verification_kind != "native":  # a native period is never re-dated
                period.valid_until = valid_until  # re-verification extends
        else:
            if period:  # previous owner's period has expired: the store changed hands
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

        # Same person: link the owner's phone and the store in the identity graph.
        owner = await self.s.get_one(User, challenge.user_id)
        await self.identity.add_edge(
            owner.phone_identifier_id,
            profile.identifier_id,
            "owner_linked",
            source_type="ownership",
            source_id=str(challenge.id),
            respect_removed=False,  # a new verification is an explicit decision
        )
        self.s.add(
            OutboxJob(job_type="store.verified", payload={"challenge_id": str(challenge.id)})
        )
        await self.s.flush()

    async def _unlink_owner(
        self, previous_owner_id: uuid.UUID, profile: Profile, actor_id: uuid.UUID | None
    ) -> None:
        """Store changed hands: the previous owner's phone is no longer this store, so
        the two people are never merged into one identity (splits the cluster). The
        store's public business number goes with the previous owner too."""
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

    # ---------- reading ----------

    async def my_stores(self, user: User, active_only: bool = True) -> list[StoreView]:
        """Stores the user owns. active_only: verification still valid (what gives store
        powers: orders, cards, replies, originals). False: also lapsed ones (to re-verify)."""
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
        """The user's verification attempts, newest first (open, verified, rejected,
        expired...), so the app never has to remember a challenge id."""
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
                # Only an appeal of the current decision counts (AppealService rule).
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
