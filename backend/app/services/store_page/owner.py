"""What the owner does on the store page (SPG-6): pins, the order of the blocks, the look, the cover
and the logo; where it may post from its page; the numbers under its own posts.

Owner-only writes, every changed field also written to `store_detail_changes` (history over
overwrite). The facts record, the reviews and the disputes are never the owner's to change: nothing
here touches them. The owner's view is the public page itself (`viewer.is_owner`): there is no
separate editor.

- Pins: up to `store_page_pins_max` of the store's own published products, in the store's order
  (`422 too_many_pins`, `422 pin_invalid`, `422 duplicate_pin`).
- Blocks: codes of the blocks list (`blocks.py`), each once (`422 unknown_code`, `422
  duplicate_block`); an empty list goes back to the default order.
- Look: a layout and a tint of the lookup tables; a cover and a logo that are finished uploads of
  the owner (`422 media_not_found`), checked like a product photo (`422 media_flagged`: a visible
  phone number, until it is masked).
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import (
    PostOwnerNumbersOut,
    PostTargetOut,
    PostTargetsOut,
    PublicStorePageOut,
    StorePagePatchIn,
)
from app.models.catalogue import Product
from app.models.community import Comment, Community, Media, Post, PostView, Reaction
from app.models.stores import Category, StoreDetailChange, StoreDetails, StoreLayout, StoreTint
from app.models.users import User
from app.services.community.media import CHECK_KEY, MediaFlaggedError, check_state
from app.services.community.present import Presenter
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.settings import get_setting
from app.services.store_details import StoreFieldError, require_codes, to_json
from app.services.store_page import blocks
from app.services.store_page.common import labels, store_of_owner
from app.services.store_page.page import StorePageService

PRODUCT_POST_KIND = "shared_product"  # COM-4 (services/community/posts.py)
PATCHABLE = (
    "layout_code",
    "tint_code",
    "pinned_product_ids",
    "showcase_blocks",
    "cover_media_id",
    "logo_media_id",
)


class OwnerPage:
    def __init__(self, session: AsyncSession, user: User, *, s3_public, bucket: str, redis=None):
        self.s = session
        self.user = user
        self.s3_public = s3_public
        self.bucket = bucket
        self.redis = redis

    # ---------- the page ----------

    async def patch(self, body: StorePagePatchIn) -> PublicStorePageOut:
        """Saves the fields sent and answers the page, as the owner sees it. `404 no_store`,
        `403 store_not_verified`, `422` with a `field` (see the module's list)."""
        ref = await require_my_verified_store(self.s, self.user)
        details = await self._details(ref)
        sent = body.model_fields_set & set(PATCHABLE)
        new = {field: getattr(body, field) for field in sent}
        for field in ("pinned_product_ids", "showcase_blocks"):  # null clears a list
            if field in new and new[field] is None:
                new[field] = []
        new = await self._checked(ref, new)
        changes = {f: v for f, v in new.items() if v != getattr(details, f)}
        for field, value in changes.items():
            self.s.add(
                StoreDetailChange(
                    profile_id=ref.profile.id,
                    changed_by=self.user.id,
                    field=field,
                    old_value=to_json(getattr(details, field)),
                    new_value=to_json(value),
                )
            )
            setattr(details, field, value)
        if changes:
            await self.s.flush()
            await self.s.refresh(details)
        store = await store_of_owner(self.s, ref.profile.id, details)
        return await StorePageService(
            self.s, self.user, s3_public=self.s3_public, bucket=self.bucket, redis=self.redis
        ).build(store)

    async def _details(self, ref: MyStoreRef) -> StoreDetails:
        """The store's details row, locked (made the first time the owner saves anything)."""
        await self.s.execute(
            pg_insert(StoreDetails)
            .values(profile_id=ref.profile.id, owner_user_id=self.user.id)
            .on_conflict_do_nothing(index_elements=["profile_id"])
        )
        return await self.s.get_one(
            StoreDetails, ref.profile.id, with_for_update=True, populate_existing=True
        )

    async def _checked(self, ref: MyStoreRef, new: dict[str, Any]) -> dict[str, Any]:
        """The new values, each checked against its list or its owner; nothing is written yet."""
        if new.get("layout_code") is not None:
            await require_codes(self.s, StoreLayout, "layout_code", [new["layout_code"]])
        if new.get("tint_code") is not None:
            await require_codes(self.s, StoreTint, "tint_code", [new["tint_code"]])
        if "pinned_product_ids" in new:
            new["pinned_product_ids"] = await self._pins(ref, new["pinned_product_ids"])
        if "showcase_blocks" in new:
            new["showcase_blocks"] = self._blocks(new["showcase_blocks"])
        for field in ("cover_media_id", "logo_media_id"):
            if new.get(field) is not None:
                await self._my_picture(field, new[field])
        return new

    async def _pins(self, ref: MyStoreRef, ids: list[uuid.UUID]) -> list[uuid.UUID]:
        maximum = int(await get_setting(self.s, "store_page_pins_max"))
        if len(set(ids)) != len(ids):
            raise StoreFieldError(
                "duplicate_pin", "a product can be pinned once", "pinned_product_ids"
            )
        if len(ids) > maximum:
            raise StoreFieldError(
                "too_many_pins", f"at most {maximum} pinned products", "pinned_product_ids"
            )
        if ids:
            own = set(
                await self.s.scalars(
                    select(Product.id).where(
                        Product.id.in_(ids),
                        Product.profile_id == ref.profile.id,
                        Product.status == "published",
                        Product.removed_at.is_(None),
                    )
                )
            )
            if own != set(ids):
                raise StoreFieldError(
                    "pin_invalid",
                    "only your own published products can be pinned",
                    "pinned_product_ids",
                )
        return ids

    @staticmethod
    def _blocks(codes: list[str]) -> list[str]:
        unknown = [c for c in codes if c not in blocks.CODES]
        if unknown:
            raise StoreFieldError(
                "unknown_code",
                f"unknown block: {', '.join(sorted(set(unknown)))}",
                "showcase_blocks",
            )
        if len(set(codes)) != len(codes):
            raise StoreFieldError("duplicate_block", "a block can be there once", "showcase_blocks")
        return codes

    async def _my_picture(self, field: str, media_id: uuid.UUID) -> None:
        """A finished picture of the owner, checked like a product photo: a picture on which a
        phone number (or what `community_media_check_blocks` lists) is visible is refused until
        it is masked (`422 media_flagged`): the page shows the business number only."""
        media = await self.s.get(Media, media_id)
        if (
            media is None
            or media.uploader_user_id != self.user.id
            or media.status != "ready"
            or not media.mime.startswith("image/")
        ):
            raise StoreFieldError(
                "media_not_found",
                "upload the picture first (POST /media/uploads, then complete)",
                field,
            )
        blocks_ = [str(k) for k in await get_setting(self.s, "community_media_check_blocks")]
        if check_state((media.facts or {}).get(CHECK_KEY), blocks_) == "flag":
            error = MediaFlaggedError([media.id])
            error.extra = {**error.extra, "field": field}
            raise error

    # ---------- where the store may post from its page ----------

    async def post_targets(self) -> PostTargetsOut:
        """The category communities the store may share its products in from its page (COM-4): the
        communities tied to one of its categories (the ones it declared and the ones of its
        products), with how many it shared there today and how many it still may."""
        ref = await require_my_verified_store(self.s, self.user)
        details = await self.s.get(StoreDetails, ref.profile.id)
        wanted = set(details.category_codes or []) if details else set()
        wanted |= set(
            await self.s.scalars(
                select(Product.category_code)
                .where(
                    Product.profile_id == ref.profile.id,
                    Product.status.in_(("published", "scheduled")),
                    Product.removed_at.is_(None),
                )
                .distinct()
            )
        )
        cap = int(await get_setting(self.s, "store_product_posts_per_day"))
        if not wanted:
            return PostTargetsOut(limit_per_day=cap, items=[])
        communities = list(
            await self.s.scalars(
                select(Community)
                .where(Community.archived_at.is_(None), Community.product_category_code.in_(wanted))
                .order_by(Community.member_count.desc(), Community.name, Community.id)
            )
        )
        posted = dict(
            (
                await self.s.execute(
                    select(Post.community_id, func.count())
                    .where(
                        Post.store_profile_id == ref.profile.id,
                        Post.kind == PRODUCT_POST_KIND,
                        Post.created_at > datetime.now(UTC) - timedelta(days=1),
                    )
                    .group_by(Post.community_id)
                )
            ).all()
        )
        names = {
            c.code: c
            for c in await self.s.scalars(select(Category).where(Category.code.in_(wanted)))
        }
        presenter = Presenter(self.s, self.user, s3_public=self.s3_public, bucket=self.bucket)
        items = []
        for community in communities:
            code = community.product_category_code
            if code not in names:
                continue
            today = posted.get(community.id, 0)
            items.append(
                PostTargetOut(
                    community=presenter.community_ref(community),
                    product_category_code=code,
                    category=labels(names[code]),
                    posted_today=today,
                    remaining_today=max(0, cap - today),
                )
            )
        return PostTargetsOut(limit_per_day=cap, items=items)


async def owner_numbers(
    session: AsyncSession, posts: list[Post]
) -> dict[uuid.UUID, PostOwnerNumbersOut]:
    """The raw numbers under each post, for the store's owner only: every reader who opened it,
    every reaction by kind, the visible comments, the saves and the shares. (The public numbers
    count only what the anti-abuse rules count.)"""
    ids = [p.id for p in posts]
    if not ids:
        return {}
    views = dict(
        (
            await session.execute(
                select(PostView.post_id, func.count())
                .where(PostView.post_id.in_(ids))
                .group_by(PostView.post_id)
            )
        ).all()
    )
    kinds: dict[uuid.UUID, dict[str, int]] = {i: {} for i in ids}
    for post_id, kind, n in await session.execute(
        select(Reaction.target_id, Reaction.kind, func.count())
        .where(Reaction.target_type == "post", Reaction.target_id.in_(ids))
        .group_by(Reaction.target_id, Reaction.kind)
    ):
        kinds[post_id][kind] = n
    comments = dict(
        (
            await session.execute(
                select(Comment.post_id, func.count())
                .where(Comment.post_id.in_(ids), Comment.status == "visible")
                .group_by(Comment.post_id)
            )
        ).all()
    )
    return {
        p.id: PostOwnerNumbersOut(
            views=views.get(p.id, 0),
            reactions=sum(kinds[p.id].values()),
            reactions_by_kind=kinds[p.id],
            comments=comments.get(p.id, 0),
            saves=kinds[p.id].get("save", 0),
            shares=kinds[p.id].get("share", 0),
        )
        for p in posts
    }
