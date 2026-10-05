"""The member's saved things, from the tables where they live, as `Ref`s (newest first is the
caller's job). One query per kind; a member keeps a few dozen things, so this is read whole."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, DisputeFollow
from app.models.community import Reaction, StoreFollow
from app.models.saved import SavedDetail, SavedList, SavedSearch
from app.services.saved.common import Ref


async def load_refs(session: AsyncSession, user_id: uuid.UUID) -> list[Ref]:
    """Every saved thing of the member, with its live detail row (see details.py: a row older than
    the save it sits next to belongs to an earlier save and is left out)."""
    rows = {
        (d.target_type, d.target_id): d
        for d in await session.scalars(select(SavedDetail).where(SavedDetail.user_id == user_id))
    }
    refs: list[Ref] = []

    def add(type_: str, target_id: uuid.UUID, ident: str, saved_at) -> None:
        ref = Ref(type_, target_id, ident, saved_at)
        d = rows.get((type_, target_id))
        if d is not None and d.created_at >= saved_at:
            ref.detail = d
            ref.list_id, ref.note, ref.seen_at = d.list_id, d.note, d.seen_at
            ref.price_at_save, ref.alert_price = d.price_at_save, d.alert_price
        refs.append(ref)

    saves = await session.execute(
        select(Reaction.target_type, Reaction.target_id, Reaction.created_at).where(
            Reaction.user_id == user_id,
            Reaction.kind == "save",
            Reaction.target_type.in_(("product", "post")),
        )
    )
    for type_, target_id, at in saves:
        add(type_, target_id, str(target_id), at)
    disputes = await session.execute(
        select(DisputeFollow.claim_id, DisputeFollow.created_at, Claim.case_number)
        .join(Claim, Claim.id == DisputeFollow.claim_id)
        .where(
            DisputeFollow.user_id == user_id,
            DisputeFollow.removed_at.is_(None),
            Claim.case_number.is_not(None),
        )
    )
    for claim_id, at, case_number in disputes:
        add("dispute", claim_id, case_number, at)
    stores = await session.execute(
        select(StoreFollow.profile_id, StoreFollow.created_at).where(StoreFollow.user_id == user_id)
    )
    for profile_id, at in stores:
        add("store", profile_id, str(profile_id), at)
    for search in await session.scalars(
        select(SavedSearch).where(SavedSearch.user_id == user_id, SavedSearch.removed_at.is_(None))
    ):
        ref = Ref(
            "search",
            search.id,
            str(search.id),
            search.created_at,
            note=search.note,
            seen_at=search.last_seen_at,
            search=search,
        )
        refs.append(ref)
    return refs


async def live_lists(session: AsyncSession, user_id: uuid.UUID) -> list[SavedList]:
    """The member's lists (not removed), in their order."""
    return list(
        await session.scalars(
            select(SavedList)
            .where(SavedList.user_id == user_id, SavedList.removed_at.is_(None))
            .order_by(SavedList.sort, SavedList.created_at, SavedList.id)
        )
    )
