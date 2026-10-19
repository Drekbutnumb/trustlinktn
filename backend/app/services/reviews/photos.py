import uuid
from typing import Any

from sqlalchemy import func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.review_schemas import ReviewPhotoItemOut, ReviewStoreRefOut
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.commerce import Order, StoreRating
from app.models.community import Media
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.community.present import Presenter
from app.services.inbox import notify_user
from app.services.market_orders.common import store_lines
from app.services.permissions import is_staff
from app.services.reviews.shape import photo_state

WAITING = "$[*] ? (@.checked == false && @.hidden == false)"
KIND_PHOTO_HIDDEN = "review.photo_hidden"


def _waiting_sql():
    return func.jsonb_path_exists(StoreRating.photos, literal_column(f"'{WAITING}'::jsonpath"))


class ReviewPhotoChecks:
    def __init__(self, session: AsyncSession, presenter: Presenter):
        self.s = session
        self.pres = presenter

    async def queue(self, limit: int = 50) -> list[ReviewPhotoItemOut]:
        ratings = list(
            await self.s.scalars(
                select(StoreRating)
                .where(StoreRating.status == "published", _waiting_sql())
                .order_by(StoreRating.created_at, StoreRating.id)
                .limit(limit)
            )
        )
        if not ratings:
            return []
        media_ids = [
            uuid.UUID(str(p["media_id"]))
            for r in ratings
            for p in r.photos
            if photo_state(p) == "waiting"
        ]
        medias = {
            m.id: m for m in await self.s.scalars(select(Media).where(Media.id.in_(media_ids)))
        }
        shown = {m.id: m for m in await self.pres.media(medias.values())}
        stores = await store_lines(self.s, [r.profile_id for r in ratings])
        refs = dict(
            (
                await self.s.execute(
                    select(Order.id, Order.reference).where(
                        Order.id.in_([r.order_id for r in ratings if r.order_id])
                    )
                )
            ).all()
        )
        out = []
        for r in ratings:
            store = stores.get(r.profile_id)
            for p in r.photos:
                media_id = uuid.UUID(str(p["media_id"]))
                if photo_state(p) != "waiting" or media_id not in shown:
                    continue
                m = shown[media_id]
                out.append(
                    ReviewPhotoItemOut(
                        rating_id=r.id,
                        rater_user_id=r.rater_user_id,
                        media_id=media_id,
                        store=ReviewStoreRefOut(
                            name=store.name if store else "", slug=store.slug if store else None
                        ),
                        order_reference=refs.get(r.order_id),
                        stars=r.stars,
                        text=r.comment,
                        written_at=r.created_at,
                        waiting_since=r.created_at,
                        url=m.url,
                        thumb_url=m.thumb_url,
                        width=m.width,
                        height=m.height,
                        check=m.check,
                    )
                )
        return out[:limit]

    async def decide(
        self,
        mod: User,
        rating_id: uuid.UUID,
        media_id: uuid.UUID,
        decision: str,
        reason: str | None,
    ) -> dict[str, Any]:
        if not is_staff(mod):
            raise ForbiddenError("not allowed")
        reason = (reason or "").strip() or None
        if decision == "hide" and (reason is None or len(reason) < 3):
            raise ValidationFailedError("say why the photo is hidden", code="reason_required")
        rating = await self.s.get(
            StoreRating, rating_id, with_for_update=True, populate_existing=True
        )
        if rating is None or rating.status != "published":
            raise NotFoundError("photo not found", code="review_photo_not_found")
        photo = next((p for p in rating.photos if str(p.get("media_id")) == str(media_id)), None)
        if photo is None:
            raise NotFoundError("photo not found", code="review_photo_not_found")
        if rating.rater_user_id == mod.id:
            raise ForbiddenError("not your own review", code="conflict_of_interest")
        if photo_state(photo) != "waiting":
            raise ConflictError("this photo was already checked", code="already_decided")
        shown = decision == "show"
        decided = {
            **photo,
            "checked": shown,
            "hidden": not shown,
            "decided_by": str(mod.id),
            "reason": None if shown else reason,
        }
        rating.photos = [decided if p is photo else p for p in rating.photos]
        audit(
            self.s,
            mod.id,
            f"review_photo.{decision}",
            "rating",
            rating.id,
            {"media_id": str(media_id), "reason": reason},
        )
        if not shown:
            await notify_user(
                self.s,
                rating.rater_user_id,
                KIND_PHOTO_HIDDEN,
                {
                    "rating_id": str(rating.id),
                    "media_id": str(media_id),
                    **({"order_id": str(rating.order_id)} if rating.order_id else {}),
                },
            )
        await self.s.flush()
        return {
            "rating_id": rating.id,
            "media_id": media_id,
            "state": "shown" if shown else "hidden",
            "reason": decided["reason"],
        }
