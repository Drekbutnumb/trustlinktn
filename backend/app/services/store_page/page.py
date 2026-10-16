"""The whole public store page (SPG-1): `GET /public/stores/{slug}`.

Everything a visitor needs, in one answer: who the store is and how it was verified, its look, the
real shop, returns, delivery by governorate, the counts, the facts record, the Vitrine and the
reader's own state. A page exists only for a store that is verified now and open, paused or closed
(shown with its state; a closed store keeps its facts, reviews and disputes, and has no shop and no
product); the owner's view is the same page with `viewer.is_owner` (the facts are the same ones
everybody sees).

Hard rules: no phone number but the store's own SMS-confirmed business number, and only when its
owner switched "show it without a click" on (otherwise it is shown on a click, elsewhere); the
owner is never shown, the facts record is not the store's to edit, and no number here is the trust
score.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import Labels
from app.api.v1.store_page_schemas import (
    CodeNameOut,
    DeliveryZoneOut,
    FaqLineOut,
    PageCountsOut,
    PageDeliveryOut,
    PageVerificationOut,
    PublicStorePageOut,
    ReturnsOut,
    ShopGovernorateOut,
    ShopOut,
    StoreSlugOut,
)
from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.community import Post, StoreFollow
from app.models.stores import (
    Category,
    Governorate,
    ReturnPolicyKind,
    StoreDelivery,
    StoreDeliveryZone,
    StoreType,
)
from app.models.users import User
from app.services.business_phone import BusinessPhoneService
from app.services.catalogue.cards import KnownStore, reader_governorate
from app.services.community.feed import visible_posts
from app.services.community.present import Presenter
from app.services.store_details import DAYS, hours_out
from app.services.store_page.catalogue import StoreCatalogue
from app.services.store_page.common import (
    PageStore,
    Pictures,
    StoreNotFoundError,
    accounts_of,
    code_name,
    find_page_store,
    find_public_store,
    labels,
)
from app.services.store_page.facts import facts, store_keys
from app.services.store_page.reply_week import reply_week
from app.services.store_page.showcase import build_showcase
from app.services.store_page.viewer import viewer_of


def open_now(hours: dict[str, Any] | None, at: datetime) -> bool | None:
    """Is the shop open at `at` (Tunis time)? From the hours the store declared: a slot is open
    from its opening up to its closing. None for "sur rendez-vous" and when no hours are given."""
    if not hours or hours.get("appointment") is True:
        return None
    days = {d: hours[d] for d in DAYS if d in hours}
    if not days:
        return None
    local = at.astimezone(TUNIS)
    today = f"{local:%H:%M}"
    return any(start <= today < end for start, end in days.get(DAYS[local.weekday()], []))


async def delivery_zones(session: AsyncSession, profile_id: uuid.UUID) -> PageDeliveryOut:
    """What the store delivers, governorate by governorate: the same rules as the delivery quote
    (`StoreDeliveryService.quote`), for every governorate at once. Not listed = not served."""
    row = await session.get(StoreDelivery, profile_id)
    if row is None or row.fee_plan_code is None:
        return PageDeliveryOut(ships_from=None, modes=[], governorates=[])
    places = list(
        await session.scalars(
            select(Governorate)
            .where(Governorate.active.is_(True))
            .order_by(Governorate.sort, Governorate.code)
        )
    )
    zones = {}
    if row.fee_plan_code == "per_governorate":
        zones = {
            z.governorate_code: z
            for z in await session.scalars(
                select(StoreDeliveryZone).where(StoreDeliveryZone.profile_id == profile_id)
            )
        }
    out = []
    for place in places:
        if row.fee_plan_code == "flat":
            fee, delay = row.flat_fee, None
        elif row.fee_plan_code == "flat_south":
            fee, delay = (row.south_fee if place.region == "south" else row.flat_fee), None
        elif row.fee_plan_code == "per_governorate":
            zone = zones.get(place.code)
            if zone is None or not zone.served:
                continue
            fee, delay = zone.fee, zone.delay_days
        else:
            continue
        out.append(
            DeliveryZoneOut(
                code=place.code,
                fee=fee,
                delay_days=delay if delay is not None else row.default_delay_days,
            )
        )
    return PageDeliveryOut(
        ships_from=row.ships_from_code, modes=list(row.mode_codes or []), governorates=out
    )


class StorePageService:
    def __init__(
        self,
        session: AsyncSession,
        viewer: User | None,
        *,
        s3_public,
        bucket: str,
        redis=None,
    ):
        self.s = session
        self.viewer = viewer
        self.s3_public = s3_public
        self.bucket = bucket
        self.redis = redis
        self.presenter = Presenter(session, viewer, s3_public=s3_public, bucket=bucket)
        self.catalogue = StoreCatalogue(
            session, viewer, s3_public=s3_public, bucket=bucket, redis=redis
        )

    # ---------- the routes' entries ----------

    async def by_slug(self, slug: str, governorate: str | None = None) -> PublicStorePageOut:
        """`404 store_not_found` for a store that is not verified, or not open, paused or closed
        (its signed-in owner sees it while it is in preparation: `viewer.preview`)."""
        return await self.build(await find_page_store(self.s, self.viewer, slug=slug), governorate)

    async def slug_of(self, profile_id: uuid.UUID) -> StoreSlugOut:
        """The short name of a store known by its profile id, under the same rule as the page."""
        store = await find_public_store(self.s, profile_id=profile_id)
        if store.details.slug is None:
            raise StoreNotFoundError("store not found")
        return StoreSlugOut(
            slug=store.details.slug, name=store.details.name, linked=store.id != profile_id
        )

    # ---------- the page ----------

    async def build(self, store: PageStore, governorate: str | None = None) -> PublicStorePageOut:
        details, profile = store.details, store.profile
        if store.preview:  # the owner's look at her store in preparation: her products show
            self.catalogue.preview_profile_id = store.id
        keys = await store_keys(self.s, profile)  # read once, handed to every part
        record = await facts(self.s, store.id, redis=self.redis, keys=keys)
        # the store's line on its product cards: the rows and the tier this page already holds
        self.catalogue.known_stores[store.id] = KnownStore(profile, details, record.evidence_state)
        pictures = await Pictures(self.s, s3_public=self.s3_public, bucket=self.bucket).many(
            [details.logo_media_id, details.cover_media_id]
        )
        products = await self.catalogue.count(store.id)
        counts = PageCountsOut(
            followers=await self._followers(store.id),
            products=products,
            posts=await self._posts(store.id),
            reviews=record.ratings.count,
            disputes=record.disputes.public,
        )
        gov = await reader_governorate(self.s, self.viewer, governorate)
        phone = await self._business_phone(store, keys.profile_ids)
        return PublicStorePageOut(
            profile_id=store.id,
            slug=details.slug,
            name=store.name,
            handle=profile.current_handle,
            platform=profile.platform_code,
            status=store.status,  # type: ignore[arg-type]
            tagline=details.tagline,
            description=details.description,
            type=await self._type(details.store_type_code),
            verification=PageVerificationOut(
                kind=store.kind,  # type: ignore[arg-type]
                verified_at=record.since,  # type: ignore[arg-type]  # the first verification
                accounts=await accounts_of(self.s, store),
            ),
            logo=pictures.get(details.logo_media_id) if details.logo_media_id else None,
            cover=pictures.get(details.cover_media_id) if details.cover_media_id else None,
            tint_code=details.tint_code,
            layout_code=details.layout_code,
            hashtags=list(details.hashtags or []),
            categories=await self._categories(list(details.category_codes or [])),
            shop=await self._shop(store),
            returns=await self._returns(store),
            faq=[FaqLineOut(q=i["question"], a=i["answer"]) for i in details.faq or []],
            delivery=await delivery_zones(self.s, store.id),
            business_phone=phone if store.details.show_phone_without_click else None,
            has_business_phone=phone is not None,
            counts=counts,
            facts=record,
            showcase=await build_showcase(self.s, store, self.catalogue, self.presenter, gov),
            viewer=await viewer_of(self.s, self.viewer, store, identifiers=keys.identifiers),
            # under the minimum of answers there is no reply time, so no week to read either
            reply_week=(
                await reply_week(self.s, store.id) if record.reply_hours is not None else None
            ),
        )

    # ---------- the parts ----------

    async def _business_phone(self, store: PageStore, profile_ids: list[uuid.UUID]) -> str | None:
        """The store's public business number (SMS-confirmed, its owner verified now), the same
        number, in the same words, as the lookup's and "Afficher le numéro"'s; None when it has
        none. The page prints it only with `store_details.show_phone_without_click` on. Never the
        owner's own phone."""
        return await BusinessPhoneService(self.s, get_crypto()).public_number(
            [store.id, *[i for i in profile_ids if i != store.id]]
        )

    async def _followers(self, profile_id: uuid.UUID) -> int:
        return (
            await self.s.scalar(
                select(func.count())
                .select_from(StoreFollow)
                .where(StoreFollow.profile_id == profile_id)
            )
            or 0
        )

    async def _posts(self, profile_id: uuid.UUID) -> int:
        return (
            await self.s.scalar(
                select(func.count()).select_from(
                    visible_posts().where(Post.store_profile_id == profile_id).subquery()
                )
            )
            or 0
        )

    async def _type(self, code: str | None) -> CodeNameOut | None:
        row = await self.s.get(StoreType, code) if code else None
        return code_name(row) if row is not None else None

    async def _categories(self, codes: list[str]) -> list[CodeNameOut]:
        if not codes:
            return []
        rows = {
            c.code: c
            for c in await self.s.scalars(select(Category).where(Category.code.in_(codes)))
        }
        return [code_name(rows[c]) for c in codes if c in rows]

    async def _shop(self, store: PageStore) -> ShopOut | None:
        d = store.details
        if not d.has_shop or d.status == "closed":  # a closed store has no shop to show
            return None
        place = (
            await self.s.get(Governorate, d.shop_governorate_code)
            if d.shop_governorate_code
            else None
        )
        return ShopOut(
            address=d.shop_address,
            governorate=ShopGovernorateOut(code=place.code, name=labels(place)) if place else None,
            hours=hours_out(d.shop_hours),
            maps_url=d.maps_url,
            open_now=open_now(d.shop_hours, datetime.now(TUNIS)),
        )

    async def _returns(self, store: PageStore) -> ReturnsOut | None:
        d = store.details
        if d.return_policy_code:
            row = await self.s.get(ReturnPolicyKind, d.return_policy_code)
            if row is not None:
                return ReturnsOut(
                    code=row.code, name=labels(row), text=labels(row, "text"), own=False
                )
        if d.return_policy_text:
            words = d.return_policy_text
            return ReturnsOut(
                code=None, name=None, text=Labels(fr=words, ar=words, en=words), own=True
            )
        return None
