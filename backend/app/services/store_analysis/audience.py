"""`GET /me/store/audience`: who saw the store's products, in numbers (DSH-5).

Read from `product_views` (one row per viewer, product and place, deduped; see `views.py`):
- people = different `viewer_key`s; views = rows; interactions = the actions below;
- places (where it was seen), governorates (where the readers are), hours of the day (Tunis);
- actions of the period: saves of its products, "utile" on its posts, shares of its posts, questions
  under its products, new followers;
- its community posts of the period with their owner numbers (SPG-6);
- deltas against the period before (in %, followers in units).

Hard rules: numbers only, never who looked; a place or a governorate that counts fewer than
`audience_min_people` (5) people is `under_five` and shows no number (the views and opens of a
place go with it: a single view would give the person away). Nothing here is the trust score.
"""

import uuid
from datetime import datetime

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_analysis_schemas import (
    AudienceActionOut,
    AudienceDeltasOut,
    AudienceGovernorateOut,
    AudienceHourOut,
    AudiencePlaceOut,
    AudiencePostOut,
    StoreAudienceOut,
)
from app.models.catalogue import Product, ProductComment, ProductView
from app.models.community import Community, Post, Reaction, StoreFollow
from app.models.stores import Governorate
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting
from app.services.store_analysis.common import (
    Period,
    change_pct,
    hidden,
    min_people,
    resolve_period,
    tunis_hour,
)
from app.services.store_page.common import labels
from app.services.store_page.owner import owner_numbers

KINDS = ("save", "useful", "share", "question", "follow")  # the order of the drawing
USEFUL = ("upvote", "helpful")  # the reactions that say "utile" under a post


class AudienceService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def audience(self, user: User, days: int | None) -> StoreAudienceOut:
        """`404 no_store`, `403 store_not_verified`, `422 invalid_period`."""
        ref = await require_my_verified_store(self.s, user)
        period = await resolve_period(self.s, days)
        pid = ref.profile.id
        minimum = await min_people(self.s)

        people, views = await self._totals(pid, period.start, period.end)
        before_people, before_views = await self._totals(pid, period.prev_start, period.start)
        actions = await self._actions(pid, period.start, period.end)
        before_actions = await self._actions(pid, period.prev_start, period.start)
        interactions, before_interactions = sum(actions.values()), sum(before_actions.values())
        return StoreAudienceOut(
            days=period.days,
            people=people,
            views=views,
            interactions=interactions,
            followers=await self._followers(pid),
            deltas=AudienceDeltasOut(
                people=change_pct(people, before_people),
                views=change_pct(views, before_views),
                interactions=change_pct(interactions, before_interactions),
                followers=actions["follow"],
            ),
            places=await self._places(pid, period, minimum),
            governorates=await self._governorates(pid, period, minimum),
            hours=await self._hours(pid, period),
            actions=[AudienceActionOut(kind=k, n=actions[k]) for k in KINDS],
            posts=await self._posts(pid, period),
        )

    # ---------- what the views say ----------

    async def _totals(self, pid: uuid.UUID, start: datetime, end: datetime) -> tuple[int, int]:
        people, views = (
            await self.s.execute(
                select(func.count(distinct(ProductView.viewer_key)), func.count()).where(
                    ProductView.store_profile_id == pid,
                    ProductView.created_at >= start,
                    ProductView.created_at < end,
                )
            )
        ).one()
        return people, views

    async def _places(self, pid: uuid.UUID, period: Period, minimum: int):
        rows = (
            await self.s.execute(
                select(
                    ProductView.place,
                    func.count(distinct(ProductView.viewer_key)),
                    func.count(),
                    func.count().filter(ProductView.opened),
                )
                .where(
                    ProductView.store_profile_id == pid,
                    ProductView.created_at >= period.start,
                    ProductView.created_at < period.end,
                )
                .group_by(ProductView.place)
                .order_by(func.count().desc(), ProductView.place)
            )
        ).all()
        out = []
        for place, people, views, opens in rows:
            under = hidden(people, minimum)
            out.append(
                AudiencePlaceOut(
                    place=place,
                    people=None if under else people,
                    views=None if under else views,
                    opens=None if under else opens,
                    under_five=under,
                )
            )
        return out

    async def _governorates(self, pid: uuid.UUID, period: Period, minimum: int):
        people = func.count(distinct(ProductView.viewer_key))
        rows = (
            await self.s.execute(
                select(ProductView.governorate_code, people)
                .where(
                    ProductView.store_profile_id == pid,
                    ProductView.governorate_code.is_not(None),
                    ProductView.created_at >= period.start,
                    ProductView.created_at < period.end,
                )
                .group_by(ProductView.governorate_code)
                .order_by(people.desc(), ProductView.governorate_code)
            )
        ).all()
        places = {g.code: g for g in await self.s.scalars(select(Governorate))}
        out = []
        for code, n in rows:
            if code not in places:
                continue
            under = hidden(n, minimum)
            out.append(
                AudienceGovernorateOut(
                    code=code,
                    name=labels(places[code]),
                    people=None if under else n,
                    under_five=under,
                )
            )
        return out

    async def _hours(self, pid: uuid.UUID, period: Period) -> list[AudienceHourOut]:
        hour = tunis_hour(ProductView.created_at)
        counted = {
            int(h): n
            for h, n in (
                await self.s.execute(
                    select(hour, func.count())
                    .where(
                        ProductView.store_profile_id == pid,
                        ProductView.created_at >= period.start,
                        ProductView.created_at < period.end,
                    )
                    .group_by(hour)
                )
            ).all()
        }
        return [AudienceHourOut(hour=h, views=counted.get(h, 0)) for h in range(24)]

    # ---------- what readers did ----------

    async def _actions(self, pid: uuid.UUID, start: datetime, end: datetime) -> dict[str, int]:
        """What readers did in [start, end): saved a product, found a post useful, shared a post,
        asked a question under a product, followed the store. Counts, never who."""
        products = select(Product.id).where(Product.profile_id == pid)
        posts = select(Post.id).where(Post.store_profile_id == pid, Post.removed_at.is_(None))
        when = (Reaction.created_at >= start, Reaction.created_at < end)

        async def reactions(target_type: str, targets, kinds: tuple[str, ...]) -> int:
            return (
                await self.s.scalar(
                    select(func.count()).where(
                        Reaction.target_type == target_type,
                        Reaction.target_id.in_(targets),
                        Reaction.kind.in_(kinds),
                        *when,
                    )
                )
                or 0
            )

        questions = (
            await self.s.scalar(
                select(func.count()).where(
                    ProductComment.product_id.in_(products),
                    ProductComment.kind == "question",
                    ProductComment.parent_id.is_(None),
                    ProductComment.store_profile_id.is_(None),  # a store's own words are not asked
                    ProductComment.status == "visible",
                    ProductComment.removed_at.is_(None),
                    ProductComment.created_at >= start,
                    ProductComment.created_at < end,
                )
            )
            or 0
        )
        follows = (
            await self.s.scalar(
                select(func.count()).where(
                    StoreFollow.profile_id == pid,
                    StoreFollow.created_at >= start,
                    StoreFollow.created_at < end,
                )
            )
            or 0
        )
        return {
            "save": await reactions("product", products, ("save",)),
            "useful": await reactions("post", posts, USEFUL),
            "share": await reactions("post", posts, ("share",))
            + await reactions("product", products, ("share",)),
            "question": questions,
            "follow": follows,
        }

    async def _followers(self, pid: uuid.UUID) -> int:
        return await self.s.scalar(select(func.count()).where(StoreFollow.profile_id == pid)) or 0

    async def _posts(self, pid: uuid.UUID, period: Period) -> list[AudiencePostOut]:
        """The store's visible posts of the period, newest first, with the owner's numbers."""
        limit = int(await get_setting(self.s, "audience_posts_max"))
        posts = list(
            await self.s.scalars(
                select(Post)
                .where(
                    Post.store_profile_id == pid,
                    Post.removed_at.is_(None),
                    Post.status == "visible",
                    Post.created_at >= period.start,
                    Post.created_at < period.end,
                )
                .order_by(Post.created_at.desc(), Post.id.desc())
                .limit(limit)
            )
        )
        if not posts:
            return []
        numbers = await owner_numbers(self.s, posts)
        names = dict(
            (
                await self.s.execute(
                    select(Community.id, Community.name).where(
                        Community.id.in_({p.community_id for p in posts})
                    )
                )
            ).all()
        )
        return [
            AudiencePostOut(
                post_id=p.id,
                title=p.title,
                community_name=names.get(p.community_id),
                created_at=p.created_at,
                views=numbers[p.id].views,
                reactions=numbers[p.id].reactions,
                comments=numbers[p.id].comments,
            )
            for p in posts
        ]
