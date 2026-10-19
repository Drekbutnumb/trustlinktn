"""Fetch a store page with browser automation, keep a snapshot, use what we read.

- Ownership check: is the verification code in the public bio?
- Snapshot: HTML + screenshot saved in storage (proof of what the store showed).
- Share / short links (fb.me, /share/, vm.tiktok.com): the page redirects to the
  real profile; we add it and link both (edge reason "link_resolved").
- Platform account id (TikTok ships it in the page): the store is bound to its
  permanent id. The same id under a new handle = the store renamed: both are linked
  ("same_account") and the handle change is recorded (name-change history).
"""

import asyncio
import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.models.identity import Profile, ProfileHandleHistory
from app.models.ownership import OwnershipChallenge
from app.models.system import OutboxJob, Snapshot
from app.models.users import User
from app.services.browser import PageFetch, fetch_page
from app.services.identity.normalize import NormalizationError
from app.services.identity.profile_url import ParsedProfile, parse_profile_url
from app.services.identity.service import IdentityService
from app.services.image_index import ImageIndexService
from app.services.ownership import OwnershipService
from app.services.settings import get_setting

log = logging.getLogger(__name__)
Fetcher = Callable[[str], Awaitable[PageFetch]]
MAX_CHECKS_PER_CHALLENGE = 10


class StoreCheckService:
    def __init__(
        self,
        session: AsyncSession,
        s3,
        bucket: str,
        crypto: IdentifierCrypto,
        fetcher: Fetcher = fetch_page,
    ):
        self.s = session
        self.s3 = s3
        self.bucket = bucket
        self.fetch = fetcher
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)
        self.ownership = OwnershipService(session, crypto)

    # ---------- snapshots ----------

    async def snapshot_profile(
        self, profile: Profile, page: PageFetch | None = None
    ) -> tuple[Snapshot, PageFetch]:
        """Save what the page showed. `page`: already fetched (so no DB lock is held
        while the browser runs); fetched now when not given."""
        if page is None:
            page = await self.fetch(profile.url)
        if (
            page.result == "ok"
            and page.profile
            and profile.platform_internal_id
            and page.profile["internal_id"] != profile.platform_internal_id
        ):
            # The handle was given up and taken by another account: that page is not
            # this store (no photos, no ownership proof, no linking).
            page.result = "other_account"
        snap_id = uuid.uuid4()
        html_key = screenshot_key = None
        if page.html:
            html_key = f"snapshots/{snap_id}.html"
            await asyncio.to_thread(self._put, html_key, page.html, "text/html; charset=utf-8")
        if page.screenshot:
            screenshot_key = f"snapshots/{snap_id}.png"
            await asyncio.to_thread(self._put, screenshot_key, page.screenshot, "image/png")
        snapshot = Snapshot(
            id=snap_id,
            target_type="profile",
            target_id=profile.id,
            source_url=profile.url,
            final_url=page.final_url,
            result=page.result,
            http_status=page.status,
            title=page.title,
            description=page.description,
            image_url=page.image_url,
            content_hash=page.content_hash,
            html_key=html_key,
            screenshot_key=screenshot_key,
            image_urls=page.image_urls or None,
        )
        self.s.add(snapshot)
        profile.last_checked_at = datetime.now(UTC)
        await self.s.flush()
        target = profile
        if page.result == "ok" and profile.needs_resolution:
            # Account data belongs to the real profile the short link opened.
            target = await self._resolve(profile, page.final_url) or profile
        if page.result == "ok" and page.profile:
            await self._apply_account(target, page.profile)
        if page.result == "ok":
            for image in await ImageIndexService(
                self.s, self.s3, self.bucket, self.crypto
            ).queue_snapshot_photos(snapshot):
                self.s.add(OutboxJob(job_type="image.index", payload={"image_id": str(image.id)}))
            await self.s.flush()
        return snapshot, page

    async def snapshot_if_stale(self, profile_id: uuid.UUID) -> str:
        """Worker: refresh a store's snapshot + photos, at most once per N hours."""
        profile = await self.s.get(Profile, profile_id, with_for_update=True)
        if profile is None:
            return "ignored"
        hours = int(await get_setting(self.s, "store_snapshot_min_hours"))
        if profile.last_checked_at and profile.last_checked_at > datetime.now(UTC) - timedelta(
            hours=hours
        ):
            return "fresh"
        snapshot, _ = await self.snapshot_profile(profile)
        return snapshot.result

    async def _apply_account(self, profile: Profile, data: dict) -> None:
        account_id, handle = data["internal_id"], data.get("handle")
        if profile.platform_internal_id is None:
            known = await self.s.scalar(
                select(Profile).where(
                    Profile.platform_code == profile.platform_code,
                    Profile.platform_internal_id == account_id,
                    Profile.id != profile.id,
                )
            )
            if known is None:
                profile.platform_internal_id = account_id
                await self.s.flush()
                return
            # Same account seen before under another handle: it was renamed.
            await self.identity.add_edge(
                known.identifier_id,
                profile.identifier_id,
                "same_account",
                source_type="profile",
                source_id=str(known.id),
            )
            await self._record_handle(known, handle)
            await self._copy_handles(known, profile)
        elif profile.platform_internal_id == account_id:
            await self._record_handle(profile, handle)
        # A different id behind the same handle means the handle was given up and
        # taken by another account: never link those.
        await self.s.flush()

    async def _record_handle(self, profile: Profile, handle: str | None) -> None:
        if not handle or handle == profile.current_handle:
            return
        now = datetime.now(UTC)
        await self.s.execute(
            update(ProfileHandleHistory)
            .where(
                ProfileHandleHistory.profile_id == profile.id,
                ProfileHandleHistory.seen_to.is_(None),
            )
            .values(seen_to=now)
        )
        self.s.add(ProfileHandleHistory(profile_id=profile.id, handle=handle, seen_from=now))
        profile.current_handle = handle

    async def _copy_handles(self, source: Profile, dest: Profile) -> None:
        """Renamed store: its new-handle profile also carries the earlier handles, so
        the name history shows on whichever profile people look up."""
        await self.s.flush()
        hist = ProfileHandleHistory
        have = set(await self.s.scalars(select(hist.handle).where(hist.profile_id == dest.id)))
        now = datetime.now(UTC)
        rows = await self.s.scalars(
            select(ProfileHandleHistory)
            .where(ProfileHandleHistory.profile_id == source.id)
            .order_by(ProfileHandleHistory.seen_from)
        )
        for row in list(rows):
            if row.handle in have:
                continue
            have.add(row.handle)
            self.s.add(
                ProfileHandleHistory(
                    profile_id=dest.id,
                    handle=row.handle,
                    seen_from=row.seen_from,
                    seen_to=row.seen_to or now,
                )
            )

    async def _resolve(self, profile: Profile, final_url: str | None) -> Profile | None:
        """Short/share link: add the real profile it opened and link both."""
        if not final_url:
            return None
        try:
            parsed = parse_profile_url(final_url)
        except NormalizationError:
            return None  # redirected somewhere that isn't a profile (e.g. a listing page)
        if not isinstance(parsed, ParsedProfile) or parsed.needs_resolution:
            return None
        resolved, _ = await self.identity.add("profile", final_url, source="link_resolved")
        if resolved.id != profile.identifier_id:
            await self.identity.add_edge(
                profile.identifier_id,
                resolved.id,
                "link_resolved",
                source_type="profile",
                source_id=str(profile.id),
            )
        profile.needs_resolution = False
        await self.s.flush()
        return await self.s.scalar(select(Profile).where(Profile.identifier_id == resolved.id))

    def _put(self, key: str, body: bytes, content_type: str) -> None:
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=body, ContentType=content_type)

    # ---------- ownership ----------

    async def request_check(self, user: User, challenge_id: uuid.UUID) -> OwnershipChallenge:
        challenge = await self.ownership.get_own(user, challenge_id)
        if challenge.status == "checking":
            return challenge  # already queued: poll GET .../{id}
        challenge = await self.ownership.get_own(user, challenge_id, lock=True)
        if challenge.status == "checking":
            return challenge
        self.ownership._ensure_open(challenge)
        if challenge.status == "pending_review":
            raise AppError("already waiting for a moderator", code="challenge_closed")
        if challenge.attempts >= MAX_CHECKS_PER_CHALLENGE:
            raise AppError("too many checks, upload a screenshot instead", code="too_many_checks")
        challenge.status = "checking"
        self.s.add(
            OutboxJob(job_type="ownership.check", payload={"challenge_id": str(challenge.id)})
        )
        await self.s.flush()
        return challenge

    async def run_check(self, challenge_id: uuid.UUID) -> str:
        """Worker side. Idempotent: only acts on challenges still marked 'checking'.

        The browser runs before the challenge row is locked, so status polls don't
        wait for it. Any failure puts the challenge back to 'pending' (result
        "error") so the owner can retry: it never stays stuck in 'checking'.
        """
        challenge = await self.s.get(OwnershipChallenge, challenge_id)
        if challenge is None or challenge.status != "checking":
            return "ignored"
        profile = await self.s.get(Profile, challenge.profile_id)
        if profile is None:
            raise NotFoundError("store not found")
        try:
            page = await self.fetch(profile.url)
        except Exception:
            log.exception("page fetch failed: %s", profile.url)
            page = PageFetch("error", profile.url)

        challenge = await self.s.get(
            OwnershipChallenge, challenge_id, with_for_update=True, populate_existing=True
        )
        if challenge is None or challenge.status != "checking":
            return "ignored"
        try:
            async with self.s.begin_nested():
                snapshot, page = await self.snapshot_profile(profile, page)
                challenge.snapshot_id = snapshot.id
                await self.ownership.record_check(
                    challenge, page.result, page.owner_text, page.text
                )
        except Exception:
            log.exception("ownership check failed: %s", challenge_id)
            await self.s.refresh(challenge)
            challenge.attempts += 1
            challenge.last_checked_at = datetime.now(UTC)
            challenge.last_check_result = "error"
            challenge.status = "pending"
            await self.s.flush()
        return challenge.status
