"""Communities: public list/get, admin create/edit/archive (audited), follow/unfollow.

Anyone reads without signing in. member_count = followers, kept in the same transaction
as the follow. An archived community stays readable but takes no new posts, comments or
followers.

A category community (Fashion, Beauté...) is tied to a product category
(`product_category_code`, set by an admin): a store may share its products there (COM-4); the
help communities (Avant d'acheter, Livraison...) have none.
"""

import re
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.community import Community, CommunityFollow
from app.models.stores import Category
from app.models.users import User
from app.services.audit import audit
from app.services.claims import ConflictError

SLUG = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$")
EDITABLE = ("name", "description", "category", "icon", "product_category_code")
# Words that are routes next to /communities/{slug}: a community can't take them as its slug.
RESERVED_SLUGS = {"subjects", "proposals"}


class CommunityService:
    def __init__(self, session: AsyncSession):
        self.s = session

    # ---------- read ----------

    async def list_all(self, include_archived: bool = False) -> list[Community]:
        """Active communities first, then by members and name (a short list: no paging)."""
        stmt = select(Community)
        if not include_archived:
            stmt = stmt.where(Community.archived_at.is_(None))
        stmt = stmt.order_by(
            Community.archived_at.is_not(None),
            Community.member_count.desc(),
            Community.name,
        )
        return list(await self.s.scalars(stmt))

    async def get(self, slug: str, *, lock: bool = False) -> Community:
        stmt = select(Community).where(Community.slug == slug.lower())
        if lock:
            stmt = stmt.with_for_update()
        community = await self.s.scalar(stmt)
        if community is None:
            raise NotFoundError("community not found", code="community_not_found")
        return community

    async def following(self, user: User) -> list[Community]:
        return list(
            await self.s.scalars(
                select(Community)
                .join(CommunityFollow, CommunityFollow.community_id == Community.id)
                .where(CommunityFollow.user_id == user.id)
                .order_by(Community.name)
            )
        )

    # ---------- admin ----------

    async def create(self, admin: User, slug: str, name: str, **fields: Any) -> Community:
        slug = slug.strip().lower()
        if not SLUG.match(slug):
            raise ValidationFailedError(
                "slug: lowercase letters, digits and dashes (2-48)", code="invalid_slug"
            )
        if slug in RESERVED_SLUGS:
            raise ValidationFailedError("this slug is reserved, pick another", code="invalid_slug")
        taken = await self.s.scalar(select(Community.id).where(Community.slug == slug))
        if taken is not None:
            raise ConflictError("this slug is already used", code="slug_taken")
        values = {k: v for k, v in fields.items() if k in EDITABLE and v is not None}
        if "product_category_code" in values:
            await self._require_category(values["product_category_code"])
        community = Community(slug=slug, name=name.strip(), created_by=admin.id, **values)
        self.s.add(community)
        await self.s.flush()
        await self.s.refresh(community)
        audit(
            self.s,
            admin.id,
            "community.created",
            "community",
            community.id,
            {"slug": slug, "name": community.name},
        )
        return community

    async def edit(self, admin: User, slug: str, changes: dict[str, Any]) -> Community:
        community = await self.get(slug, lock=True)
        before: dict[str, Any] = {}
        for key, value in changes.items():
            if key not in EDITABLE or getattr(community, key) == value:
                continue
            if key == "name" and not (value or "").strip():
                raise ValidationFailedError("a name is needed", code="invalid_name")
            if key == "product_category_code" and value is not None:
                await self._require_category(value)
            before[key] = getattr(community, key)
            setattr(community, key, value.strip() if isinstance(value, str) else value)
        if before:
            audit(
                self.s,
                admin.id,
                "community.updated",
                "community",
                community.id,
                {"before": before, "after": {k: getattr(community, k) for k in before}},
            )
            await self.s.flush()
            await self.s.refresh(community)
        return community

    async def _require_category(self, code: str) -> None:
        """A product category a store can sell in (never a forbidden one): 422 invalid_category."""
        category = await self.s.get(Category, code)
        if category is None or not category.active or category.forbidden:
            raise ValidationFailedError(
                f"unknown product category: {code}", code="invalid_category"
            )

    async def set_archived(
        self, admin: User, slug: str, archived: bool, reason: str | None = None
    ) -> Community:
        community = await self.get(slug, lock=True)
        if (community.archived_at is not None) == archived:
            return community
        community.archived_at = datetime.now(UTC) if archived else None
        audit(
            self.s,
            admin.id,
            "community.archived" if archived else "community.unarchived",
            "community",
            community.id,
            {"reason": (reason or "").strip() or None},
        )
        await self.s.flush()
        await self.s.refresh(community)
        return community

    # ---------- follow ----------

    async def _adjust_members(self, community_id: uuid.UUID, delta: int) -> None:
        await self.s.execute(
            update(Community)
            .where(Community.id == community_id)
            .values(member_count=func.greatest(Community.member_count + delta, 0))
            .execution_options(synchronize_session=False)
        )

    async def follow(self, user: User, slug: str) -> Community:
        community = await self.get(slug)
        if community.archived_at is not None:
            raise ConflictError("this community is archived", code="community_archived")
        added = await self.s.scalar(
            insert(CommunityFollow)
            .values(user_id=user.id, community_id=community.id)
            .on_conflict_do_nothing()
            .returning(CommunityFollow.id)
        )
        if added is not None:
            await self._adjust_members(community.id, 1)
            await self.s.refresh(community)
        return community

    async def unfollow(self, user: User, slug: str) -> Community:
        community = await self.get(slug)
        removed = await self.s.scalar(
            delete(CommunityFollow)
            .where(
                CommunityFollow.user_id == user.id,
                CommunityFollow.community_id == community.id,
            )
            .returning(CommunityFollow.id)
        )
        if removed is not None:
            await self._adjust_members(community.id, -1)
            await self.s.refresh(community)
        return community
