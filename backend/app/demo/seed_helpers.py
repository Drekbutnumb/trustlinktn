import asyncio
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, update

from app.demo import art
from app.demo.personas import PHONES
from app.demo.seed_posts import DEMO_POSTS
from app.demo.seed_world import (
    ATELIER,
    CHIC,
    DEMO_CARRIER,
    JASMIN,
    MODE,
    PROMO,
    WHO,
    DemoPost,
    Talk,
)
from app.models.commerce import Order
from app.models.community import Comment, Community, Post
from app.models.identity import Profile
from app.models.images import Notification
from app.models.ownership import OwnershipChallenge
from app.models.stores import StoreDelivery, StoreDetails
from app.models.users import User
from app.services.browser import PageFetch
from app.services.claims import ClaimsService
from app.services.community.comments import CommentService
from app.services.community.media import MediaService
from app.services.community.posts import PostInput, PostService
from app.services.community.ranking import load_weights, rescore_post
from app.services.image_index import ImageIndexService
from app.services.native_store import slug_for
from app.services.orders import OrderService
from app.services.ownership import new_code
from app.services.store_check import StoreCheckService


class SeedHelpers:
    def who(self, name: str) -> User:
        return self.users[WHO[name]]

    async def community_photo(self, media: MediaService, owner: User, data: bytes) -> uuid.UUID:
        ticket = await media.create_upload(owner, "image/jpeg", len(data))
        await asyncio.to_thread(
            self.s3.put_object,
            Bucket=self.bucket,
            Key=ticket.media.storage_key,
            Body=data,
            ContentType="image/jpeg",
        )
        return (await media.complete(owner, ticket.media.id)).id

    async def demo_post(self, posts: PostService, media: MediaService, spec: DemoPost) -> Post:
        author = self.who(spec.who)
        photos = [
            (art.real_photo(p) or art.product_photo(0, p.upper()))
            if isinstance(p, str)
            else art.product_photo(*p)
            for p in spec.photos
        ]
        if spec.reposted:
            photos = [art.reposted(data) for data in photos]
        store = self.stores[spec.who] if spec.kind == "store_post" else None
        post = await posts.create(
            author,
            PostInput(
                community=spec.community,
                kind=spec.kind,
                title=spec.title,
                body=spec.body,
                media_ids=[await self.community_photo(media, author, data) for data in photos],
                price=Decimal(spec.price) if spec.price else None,
                store_profile_id=store.id if store else None,
            ),
        )
        self.posts[spec.key] = post
        return post

    async def demo_talks(
        self,
        comments: CommentService,
        post: Post,
        talks: list[Talk],
        parent: Comment | None,
        made: list[tuple[Talk, Comment]],
    ) -> None:
        for t in talks:
            comment = await comments.create(
                self.who(t.who),
                post.id,
                t.body,
                parent_id=parent.id if parent else None,
                store_profile_id=self.stores[t.who].id if t.as_store else None,
            )
            made.append((t, comment))
            if t.key:
                self.talks[t.key] = comment
            await self.demo_talks(comments, post, t.replies, comment, made)

    async def spread_in_time(self, threads: dict[str, list[Comment]]) -> None:
        now = datetime.now(UTC)
        weights = await load_weights(self.s)
        for spec in DEMO_POSTS:
            post, made = self.posts[spec.key], threads[spec.key]
            at = now - timedelta(hours=spec.hours_ago)
            step = min(timedelta(minutes=50), (now - at) / (len(made) + 1))
            post.created_at = post.last_activity_at = at
            for i, comment in enumerate(made, 1):
                comment.created_at = post.last_activity_at = at + step * i
                await self.s.execute(
                    update(Notification)
                    .where(Notification.payload["comment_id"].astext == str(comment.id))
                    .values(created_at=comment.created_at)
                )
            rescore_post(post, weights)
        await self.s.execute(update(Community).values(created_at=now - timedelta(days=120)))
        await self.s.flush()

    async def buyer_received(self, orders: OrderService, buyer: User, order: Order) -> None:
        await orders.mark_received(buyer, order_id=order.id)

    async def delivery_claim(
        self,
        reporter,
        target,
        type_code,
        title,
        text_,
        kinds,
        *,
        timeline=None,
        related=None,
        as_store=False,
        amount=None,
        filed_ago: timedelta = timedelta(days=8),
    ):
        ev_ids = [await self.evidence(reporter, k, data) for k, data in kinds]
        claim = await ClaimsService(self.s, self.redis, self.crypto).file_claim(
            reporter,
            title=title,
            type_code=type_code,
            direction="to_delivery",
            target_type=target["type"],
            target_value=target["value"],
            target_provider=None,
            platform=None,
            incident_date=date.today() - timedelta(days=9),
            amount=Decimal(amount) if amount else None,
            text=text_,
            evidence_ids=ev_ids,
            carrier_code=DEMO_CARRIER,
            as_store=as_store,
            timeline=timeline,
            related_claim_id=related,
        )
        await self.s.flush()
        self.filed_ago[claim.id] = filed_ago
        await self.forget_daily_limit(reporter.id)
        return claim

    OPEN_STORES = (
        (
            CHIC,
            "chic_owner",
            "Chic Store",
            "Robes et sacs choisis à Tunis, envoyés partout en Tunisie.",
            "resell",
            ["fashion"],
            ["robes", "sacs"],
            "terracotta",
            "tunis",
            "exchange_7d",
            118,
        ),
        (
            MODE,
            "mode_owner",
            "Mode Sfax",
            "Prêt-à-porter femme, petites séries, depuis Sfax.",
            "brand",
            ["fashion"],
            ["sfax", "mode"],
            "ocean",
            "sfax",
            "refund_7d",
            198,
        ),
        (
            PROMO,
            "promo_owner",
            "Promo Nabeul",
            "Bons prix sur la maison et la cuisine, à Nabeul.",
            "resell",
            ["home"],
            ["maison"],
            "olive",
            "nabeul",
            "exchange_7d",
            19,
        ),
    )

    async def scene_store_setup(self) -> None:
        u = self.users
        now = datetime.now(UTC)
        for row in self.OPEN_STORES:
            url, key, name, tagline, kind, cats, tags, tint, ships, policy, days = row
            profile = await self.profile(url)
            opened = now - timedelta(days=days)
            self.s.add(
                StoreDetails(
                    profile_id=profile.id,
                    owner_user_id=u[key].id,
                    name=name,
                    tagline=tagline,
                    store_type_code=kind,
                    category_codes=cats,
                    hashtags=tags,
                    tint_code=tint,
                    return_policy_code=policy,
                    status="open",
                    first_product_skipped_at=opened,
                    opened_at=opened,
                    slug=slug_for(name),
                )
            )
            self.s.add(
                StoreDelivery(
                    profile_id=profile.id,
                    ships_from_code=ships,
                    mode_codes=["carrier"],
                    fee_plan_code="flat",
                    flat_fee=Decimal("7.000"),
                    default_delay_days=2,
                )
            )

        atelier = await self.profile(ATELIER)
        code = new_code()
        self.s.add(
            OwnershipChallenge(
                user_id=u["atelier_owner"].id,
                profile_id=atelier.id,
                code=code,
                status="pending",
                method="bio_code",
                expires_at=now + timedelta(hours=40),
            )
        )

        jasmin = await self.verified_store(u["jasmin_owner"], JASMIN, days_ago=1)
        self.s.add(
            StoreDetails(
                profile_id=jasmin.id,
                owner_user_id=u["jasmin_owner"].id,
                name="Jasmin Déco",
                tagline="Coussins et nappes brodés à la main, à Sousse.",
                store_type_code="make",
                category_codes=["home"],
                hashtags=["faitmain", "sousse"],
                tint_code="prune",
            )
        )
        self.s.add(
            StoreDelivery(
                profile_id=jasmin.id,
                ships_from_code="sousse",
                mode_codes=["carrier", "pickup"],
                fee_plan_code="flat_south",
                flat_fee=Decimal("7.000"),
                south_fee=Decimal("9.000"),
                default_delay_days=3,
            )
        )
        await self.s.flush()
        self.cheat.append(("Step 18: /setup as atelier_owner, the code to place", code))
        self.cheat.append(("Step 18: /setup as jasmin_owner, 2 of 4 steps done", str(jasmin.id)))

    async def profile(self, url: str) -> Profile:
        ident, _ = await self.identity.add("profile", url, source="demo")
        return await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))

    async def snapshot(self, profile: Profile, photos: dict[str, bytes], profile_data=None):
        async def fetch(url: str) -> PageFetch:
            return PageFetch(
                result="ok",
                url=url,
                final_url=url,
                status=200,
                title="demo",
                description="demo store",
                text="x" * 300,
                html=b"<html></html>",
                screenshot=None,
                profile=profile_data,
                image_urls=list(photos),
            )

        async def download(url: str) -> bytes:
            return photos[url]

        svc = StoreCheckService(self.s, self.s3, self.bucket, self.crypto, fetch)
        await svc.snapshot_profile(profile)
        indexer = ImageIndexService(self.s, self.s3, self.bucket, self.crypto, download)
        from app.models.images import Image

        for image in list(
            await self.s.scalars(
                select(Image).where(Image.profile_id == profile.id, Image.status == "pending")
            )
        ):
            await indexer.index(image.id)

    async def order(
        self, orders: OrderService, owner: User, buyer_key: str, item: str, price: str
    ) -> Order:
        created = await orders.create(
            owner,
            store_url=None,
            buyer_phone=PHONES[buyer_key],
            items=[{"name": item, "qty": 1, "unit_price": price}],
            payment_method="cod",
            delivery_company="ColisExpress",
            tracking_number=None,
            city="Tunis",
            note=None,
            ip=None,
        )
        return created.order
