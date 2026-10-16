"""Keeping files in the locker: the purchase of an order (found or made), the files added to a
purchase (each evidence once, the purchase's limit), and the Vérifier proof of purchase (a store
rating with a receipt photo) kept in the locker too. Imports models only: the ratings service
calls `keep_rating_proof` when a receipt is sent."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.core.tz import TUNIS, tunis_today
from app.models.claims import Evidence
from app.models.commerce import Order, StoreRating
from app.models.identity import Profile
from app.models.proofs import ProofFile, ProofPurchase
from app.models.users import User
from app.services.proofs.common import ProofConflictError, int_setting
from app.services.settings import get_setting


async def purchase_for_order(
    session: AsyncSession, user: User, order: Order, side: str
) -> tuple[ProofPurchase, bool]:
    """The live purchase of this order on `side` (made when there is none): (purchase, made).
    The caller checked that the order is the account's on that side (`common.order_of`)."""
    found = await session.scalar(
        select(ProofPurchase)
        .where(
            ProofPurchase.user_id == user.id,
            ProofPurchase.side == side,
            ProofPurchase.order_id == order.id,
            ProofPurchase.removed_at.is_(None),
        )
        .with_for_update()
    )
    if found is not None:
        return found, False
    purchase = ProofPurchase(
        user_id=user.id,
        side=side,
        order_id=order.id,
        store_profile_id=order.store_profile_id,
        purchased_on=order.created_at.astimezone(TUNIS).date()
        if order.created_at
        else tunis_today(),
    )
    session.add(purchase)
    await session.flush()
    return purchase, True


async def live_count(session: AsyncSession, purchase_id: uuid.UUID) -> int:
    return int(
        await session.scalar(
            select(func.count())
            .select_from(ProofFile)
            .where(ProofFile.purchase_id == purchase_id, ProofFile.removed_at.is_(None))
        )
        or 0
    )


async def keep_files(
    session: AsyncSession,
    user: User,
    purchase: ProofPurchase,
    evidence_ids: list[uuid.UUID],
    *,
    rating_id: uuid.UUID | None = None,
    check_kinds: bool = True,
    enforce: bool = True,
) -> list[ProofFile]:
    """Adds the account's own uploaded files to the purchase. A file already kept elsewhere in
    the locker moves here (one live place per file); a file already in this purchase stays.
    `422 evidence_invalid` (not yours, not uploaded), `422 kind_not_kept` (its kind is not one of
    `proof_kinds`), `409 proof_files_full` (the purchase's limit; `enforce` False: a recording
    the session already let in, never lost after its upload)."""
    ids = list(dict.fromkeys(evidence_ids))
    if not ids:
        return []
    rows = {
        e.id: e
        for e in await session.scalars(
            select(Evidence).where(Evidence.id.in_(ids)).with_for_update()
        )
    }
    kinds = set(await get_setting(session, "proof_kinds")) if check_kinds else None
    for eid in ids:
        ev = rows.get(eid)
        if ev is None or ev.uploader_user_id != user.id or ev.status != "uploaded":
            raise ValidationFailedError(
                "some files are missing, not uploaded or not yours", code="evidence_invalid"
            )
        if kinds is not None and ev.kind_code not in kinds:
            raise ValidationFailedError(
                f"files of kind {ev.kind_code} are not kept here", code="kind_not_kept"
            )
    kept = {
        f.evidence_id: f
        for f in await session.scalars(
            select(ProofFile).where(ProofFile.evidence_id.in_(ids), ProofFile.removed_at.is_(None))
        )
    }
    new = [eid for eid in ids if eid not in kept or kept[eid].purchase_id != purchase.id]
    limit = await int_setting(session, "proof_files_per_purchase")
    if enforce and await live_count(session, purchase.id) + len(new) > limit:
        raise ProofConflictError(f"a purchase keeps {limit} files at most", code="proof_files_full")
    now = datetime.now(UTC)
    out: list[ProofFile] = []
    for eid in ids:
        old = kept.get(eid)
        if old is not None and old.purchase_id == purchase.id:
            if rating_id is not None and old.rating_id is None:
                old.rating_id = rating_id
            out.append(old)
            continue
        if old is not None:  # kept in another purchase: it moves (history: the old row stays)
            old.removed_at = now
            rating_id = rating_id or old.rating_id
            await session.flush()
        row = ProofFile(purchase_id=purchase.id, evidence_id=eid, rating_id=rating_id)
        session.add(row)
        out.append(row)
    purchase.updated_at = func.now()
    await session.flush()
    return out


async def keep_rating_proof(session: AsyncSession, user: User, rating: StoreRating) -> None:
    """A proof of purchase sent from Vérifier (a rating with a receipt photo) shows in the locker
    too: when the file was taken from the locker, its row gets the rating; else a purchase of that
    store, today, holds it. Never refuses: the rating is what matters."""
    if rating.proof_evidence_id is None:
        return
    kept = await session.scalar(
        select(ProofFile).where(
            ProofFile.evidence_id == rating.proof_evidence_id, ProofFile.removed_at.is_(None)
        )
    )
    if kept is not None:
        kept.rating_id = rating.id
        await session.flush()
        return
    profile = await session.get(Profile, rating.profile_id)
    purchase = ProofPurchase(
        user_id=user.id,
        side="buyer",
        store_profile_id=rating.profile_id,
        store_url=profile.url if profile is not None else None,
        purchased_on=tunis_today(),
    )
    session.add(purchase)
    await session.flush()
    session.add(
        ProofFile(
            purchase_id=purchase.id, evidence_id=rating.proof_evidence_id, rating_id=rating.id
        )
    )
    await session.flush()


__all__ = ["ProofConflictError", "keep_files", "keep_rating_proof", "purchase_for_order"]
