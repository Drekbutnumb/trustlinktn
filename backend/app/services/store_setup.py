"""Where the account's store stands, skip the first product, open the store (build map section 1:
STO-4, the set-up part of STO-6; drawing `start-desktop`, page `/setup`).

- Which store: `services/my_store.py` (one account = one store).
- Verification: the store's active ownership period (verified) or its latest challenge.
- Before verification a store account is a buyer: the store actions are locked (every one of them
  answers 403 on its own route; `tests/db/test_store_setup.py` guards it).
- The four set-up steps are read from the store's details and delivery (no row = not done).
- Every change writes a `store_detail_changes` row (history over overwrite).
Shapes: `api/v1/my_store_schemas.py`.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import exists, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import (
    SetupStepOut,
    StoreProfileOut,
    StoreSetupOut,
    VerificationOut,
)
from app.core.crypto import IdentifierCrypto
from app.models.catalogue import Product
from app.models.ownership import OwnershipChallenge
from app.models.stores import StoreDelivery, StoreDeliveryZone, StoreDetailChange, StoreDetails
from app.models.users import User
from app.services.catalogue.common import LIVE_STATUSES
from app.services.claims import ConflictError
from app.services.my_store import MyStoreRef, require_my_verified_store, resolve_my_store
from app.services.receipts import qr_png
from app.services.settings import get_setting
from app.services.signup import user_email
from app.services.store_page.slugs import free_slug
from app.services.store_settings.common import StoreClosedError

# What verification unlocks (codes; the app words them), in the order the page shows them.
LOCKED_UNTIL_VERIFIED: tuple[str, ...] = (
    "add_product",
    "receive_orders",
    "publish_as_store",
    "check_buyer",
    "report_buyer",
    "public_page",
    "claim_as_store",
)
# What a store account can do before verification, like any buyer.
AVAILABLE_ACTIONS: tuple[str, ...] = ("browse", "buy", "read", "contact_moderator")
# The four set-up steps, in the page's order.
STEP_KEYS: tuple[str, ...] = ("identity", "delivery", "returns", "first_product")
# What each fee plan needs before the delivery step counts as done: fields of `store_delivery`
# that must be set, or "zones" (at least one served governorate with a fee). A plan added later
# without an entry here only needs to be picked.
FEE_PLAN_NEEDS: dict[str, tuple[str, ...]] = {
    "flat": ("flat_fee",),
    "flat_south": ("flat_fee", "south_fee"),
    "per_governorate": ("zones",),
}
# Ownership challenge status -> what the page shows. `verified` without an active period: the
# verification ran out (or the store changed hands), so it must be done again.
CHALLENGE_STATES: dict[str, str] = {
    "pending": "pending",
    "failed": "pending",
    "checking": "checking",
    "pending_review": "review",
    "rejected": "refused",
    "expired": "expired",
    "verified": "expired",
}
EMAIL_METHOD = "email"  # the challenge of a store born here (its e-mail confirms it)


class AlreadyOpenError(ConflictError):
    code = "already_open"


class StoreNotOpenError(ConflictError):
    code = "store_not_open"


class SetupIncompleteError(ConflictError):
    code = "setup_incomplete"

    def __init__(self, missing: list[str]):
        super().__init__(f"finish these steps first: {', '.join(missing)}")
        self.extra = {"missing": missing}


def mask_email(email: str) -> str:
    """Where the code went, without showing it all: "amira@gmail.com" -> "a•••@gmail.com"."""
    local, _, domain = email.partition("@")
    return f"{local[:1]}•••@{domain}"


class StoreSetupService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto, public_base_url: str):
        self.s = session
        self.crypto = crypto
        self.public_base_url = public_base_url.rstrip("/")

    # ---------- read ----------

    async def view(self, user: User) -> StoreSetupOut:
        """GET /me/store: any signed-in account (a buyer answers `kind: null`)."""
        return await self._present(user, await resolve_my_store(self.s, user))

    async def share_qr(self, user: User) -> bytes:
        """The QR code of the store's public page, to share once it is open (the open screen)."""
        ref = await require_my_verified_store(self.s, user)
        details = await self.s.get(StoreDetails, ref.profile.id)
        if details is None or details.opened_at is None:
            raise StoreNotOpenError("the store is not open yet")
        return qr_png(self._page_url(ref, details))

    # ---------- write ----------

    async def skip_first_product(self, user: User) -> StoreSetupOut:
        """Skip for now ("Passer pour l'instant"): the fourth step counts as done (skipped)."""
        ref = await require_my_verified_store(self.s, user)
        details = await self._details_for_update(ref.profile.id, user, create=True)
        assert details is not None
        if details.first_product_skipped_at is None:
            now = datetime.now(UTC)
            details.first_product_skipped_at = now
            self._log(ref, user, "first_product_skipped_at", None, now.isoformat())
            await self.s.flush()
        return await self._present(user, ref)

    async def open(self, user: User) -> StoreSetupOut:
        """Open the store ("Lever le rideau"): in_preparation -> open (buyers can order)."""
        ref = await require_my_verified_store(self.s, user)
        details = await self._details_for_update(ref.profile.id, user, create=False)
        if details is not None and details.status in ("open", "paused"):
            raise AlreadyOpenError("the store is already open")
        if details is not None and details.status == "closed":
            raise StoreClosedError  # a closed store is reopened (POST /me/store/reopen), not opened
        steps = await self._steps(ref.profile.id, details)
        missing = [step.key for step in steps if not step.done]
        if details is None or missing:  # no details row: no step can be done
            raise SetupIncompleteError(missing)
        old = details.status
        details.status = "open"
        # A store paused or closed later keeps the date it first opened (history in the log).
        if details.opened_at is None:
            details.opened_at = datetime.now(UTC)
        if details.slug is None:  # its page's short name, kept for good (shared links, QR)
            if ref.kind == "here" and ref.profile.current_handle:
                details.slug = ref.profile.current_handle  # born here: its handle (unique)
            else:
                details.slug = await self._free_slug(details.name or ref.profile.current_handle)
            self._log(ref, user, "slug", None, details.slug)
        self._log(ref, user, "status", old, "open")
        await self.s.flush()
        return await self._present(user, ref)

    # ---------- internals ----------

    async def _details_for_update(
        self, profile_id: uuid.UUID, user: User, *, create: bool
    ) -> StoreDetails | None:
        """The store's details row, locked (two clicks never open twice); made if asked."""
        if create:
            await self.s.execute(
                pg_insert(StoreDetails)
                .values(profile_id=profile_id, owner_user_id=user.id)
                .on_conflict_do_nothing(index_elements=["profile_id"])
            )
        return await self.s.get(
            StoreDetails, profile_id, with_for_update=True, populate_existing=True
        )

    def _log(self, ref: MyStoreRef, user: User, field: str, old: Any, new: Any) -> None:
        self.s.add(
            StoreDetailChange(
                profile_id=ref.profile.id,
                changed_by=user.id,
                field=field,
                old_value=old,
                new_value=new,
            )
        )

    async def _present(self, user: User, ref: MyStoreRef | None) -> StoreSetupOut:
        if ref is None:
            return StoreSetupOut(
                kind=None,
                profile=None,
                verification=VerificationOut(
                    state="none",
                    kind=None,
                    method=None,
                    challenge_id=None,
                    code=None,
                    expires_at=None,
                ),
                locked_actions=[],
                available_actions=[],
                steps=[SetupStepOut(key=key, done=False) for key in STEP_KEYS],
                ready_to_open=False,
                status="in_preparation",
            )
        profile = ref.profile
        details = await self.s.get(StoreDetails, profile.id)
        steps = await self._steps(profile.id, details)
        opened_at = details.opened_at if details else None
        return StoreSetupOut(
            kind=ref.kind,
            profile=StoreProfileOut(
                profile_id=profile.id,
                platform=profile.platform_code,
                handle=profile.current_handle,
                url=profile.url,
                name=(details.name if details else None) or profile.current_handle,
            ),
            verification=await self._verification(user, ref),
            locked_actions=[] if ref.verified else list(LOCKED_UNTIL_VERIFIED),
            available_actions=list(AVAILABLE_ACTIONS),
            steps=steps,
            ready_to_open=ref.verified and all(step.done for step in steps),
            status=details.status if details else "in_preparation",
            opened_at=opened_at,
            page_url=self._page_url(ref, details) if opened_at is not None else None,
        )

    def _page_url(self, ref: MyStoreRef, details: StoreDetails | None) -> str:
        """The store's page on TrustLinkTN, by its short name (set when it opened)."""
        slug = (details.slug if details else None) or (
            ref.profile.current_handle if ref.kind == "here" else None
        )
        return f"{self.public_base_url}/stores/{slug or ref.profile.id}"

    async def _free_slug(self, name: str | None) -> str:
        """A short name from the store's name, not taken by another store: "chic-store",
        else "chic-store-2", "-3"... (the stores born here hold their handle as theirs); never a
        word that is a route next to the page (store_page/slugs.py)."""
        return await free_slug(self.s, name)

    def _email_hint(self, user: User) -> str | None:
        email = user_email(self.crypto, user)
        return mask_email(email) if email else None

    async def _verification(self, user: User, ref: MyStoreRef) -> VerificationOut:
        period = ref.period
        if period is not None:
            challenge = (
                ref.challenge
                if ref.challenge is not None and ref.challenge.id == period.challenge_id
                else await self.s.get(OwnershipChallenge, period.challenge_id)
            )
            native = period.verification_kind == "native"
            method = challenge.method if challenge else None
            return VerificationOut(
                state="verified",
                kind=period.verification_kind,
                method=method,
                challenge_id=period.challenge_id,
                code=None,
                expires_at=None,
                attempts=challenge.attempts if challenge else 0,
                last_check_result=challenge.last_check_result if challenge else None,
                email_hint=self._email_hint(user) if method == EMAIL_METHOD else None,
                verified_at=period.started_at,
                valid_until=None if native else period.valid_until,
            )
        challenge = ref.challenge
        if challenge is None:
            return VerificationOut(
                state="none",
                kind=None,
                method=None,
                challenge_id=None,
                code=None,
                expires_at=None,
            )
        native = ref.kind == "here" or challenge.method == EMAIL_METHOD
        state = CHALLENGE_STATES.get(challenge.status, "pending")
        # A code past its 48 h is shown as expired even before an action marks it so.
        if not native and state == "pending" and challenge.expires_at <= datetime.now(UTC):
            state = "expired"
        return VerificationOut(
            state=state,
            kind="native" if native else "social",
            method=challenge.method,
            challenge_id=challenge.id,
            code=None if native else challenge.code,
            expires_at=None if native else challenge.expires_at,
            attempts=challenge.attempts,
            last_check_result=challenge.last_check_result,
            email_hint=self._email_hint(user) if native else None,
            refused_reason=challenge.decision_reason if state == "refused" else None,
        )

    async def _steps(
        self, profile_id: uuid.UUID, details: StoreDetails | None
    ) -> list[SetupStepOut]:
        tagline_min = int(await get_setting(self.s, "store_tagline_min_length"))
        returns_min = int(await get_setting(self.s, "store_returns_text_min_length"))
        identity = bool(
            details is not None
            and details.tagline
            and len(details.tagline.strip()) >= tagline_min
            and details.store_type_code
            and details.category_codes
        )
        returns = bool(
            details is not None
            and (
                details.return_policy_code
                or (
                    details.return_policy_text
                    and len(details.return_policy_text.strip()) >= returns_min
                )
            )
        )
        has_product = bool(
            await self.s.scalar(
                select(
                    exists().where(
                        Product.profile_id == profile_id,
                        Product.status.in_(LIVE_STATUSES),
                        Product.removed_at.is_(None),
                    )
                )
            )
        )
        skipped = (
            details is not None and details.first_product_skipped_at is not None and not has_product
        )
        return [
            SetupStepOut(key="identity", done=identity),
            SetupStepOut(key="delivery", done=await self._delivery_done(profile_id)),
            SetupStepOut(key="returns", done=returns),
            # Done by a product that is online, scheduled or in review (a moderator is checking it),
            # or by "Passer pour l'instant" (skipped).
            SetupStepOut(key="first_product", done=has_product or skipped, skipped=skipped),
        ]

    async def _delivery_done(self, profile_id: uuid.UUID) -> bool:
        delivery = await self.s.get(StoreDelivery, profile_id)
        if delivery is None or not delivery.mode_codes or not delivery.fee_plan_code:
            return False
        for need in FEE_PLAN_NEEDS.get(delivery.fee_plan_code, ()):
            if need == "zones":
                zones = await self.s.scalar(
                    select(func.count())
                    .select_from(StoreDeliveryZone)
                    .where(
                        StoreDeliveryZone.profile_id == profile_id,
                        StoreDeliveryZone.served.is_(True),
                        StoreDeliveryZone.fee.is_not(None),
                    )
                )
                if not zones:
                    return False
            elif getattr(delivery, need) is None:
                return False
        return True
