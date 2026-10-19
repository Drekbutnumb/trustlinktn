import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from redis.asyncio import Redis
from sqlalchemy import Select, and_, func, not_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import RateLimitedError
from app.models.catalogue import Product
from app.models.community import Community, Post, PostKind, PostView, Reaction
from app.models.identity import Profile
from app.models.ownership import OwnershipPeriod
from app.models.system import OutboxJob
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.catalogue.visibility import get_public_product, owns_store
from app.services.claims import ConflictError
from app.services.community import filters, limits
from app.services.community.media import MediaService
from app.services.community.present import active_staff, paginate
from app.services.community.ranking import Weights, load_weights, rescore_post
from app.services.community.shared_disputes import (
    SHARED_KIND,
    Shareable,
    already_shared,
    claim_to_share,
    tell_other_side,
)
from app.services.settings import get_setting

AUTHOR_DELETED = "deleted_by_author"
PRODUCT_KIND = "shared_product"
PRODUCT_CARDS = ("big", "mini")


class StoreProductPostLimitError(RateLimitedError):
    code = "store_product_post_limit"


async def owned_store(session: AsyncSession, user: User, profile_id: uuid.UUID) -> Profile:
    profile = await session.scalar(
        select(Profile)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(
            Profile.id == profile_id,
            OwnershipPeriod.user_id == user.id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
    )
    if profile is None:
        raise ForbiddenError(
            "you can only post as a store you own and verified", code="not_your_store"
        )
    return profile


_ARABIC = re.compile(r"[؀-ۿ]")
_ARABIZI = re.compile(r"\b[a-z]*[a-z][2357-9][a-z]+\b|\b[2357-9][a-z]{2,}\b", re.IGNORECASE)
_DERJA_WORDS = {
    "chnowa", "chnoua", "barcha", "behi", "bahi", "yesser", "kifech", "kifeh", "mte3",
    "mta3", "3andi", "3andek", "famma", "fama", "ena", "enti", "inti", "yaatik", "ya5i",
    "sahbi", "3lech", "3lach", "chkoun", "win", "wakteh", "9adeh", "gadeh", "lyoum",
}  # fmt: skip
_FRENCH_WORDS = {
    "le", "la", "les", "est", "et", "pour", "avec", "une", "des", "je", "vous", "bonjour",
    "merci", "prix", "livraison", "commande", "mais", "pas", "qui", "que", "sur", "dans",
}  # fmt: skip
_ENGLISH_WORDS = {
    "the", "is", "and", "for", "with", "you", "this", "that", "price", "delivery",
    "order", "have", "was", "what", "how", "anyone", "does", "where", "to", "buy", "any",
    "can", "my", "it", "of", "are", "who", "why", "when", "bought", "from", "shop",
}  # fmt: skip


def detect_language(text: str) -> str | None:
    if not text or not text.strip():
        return None
    letters = [ch for ch in text if ch.isalpha()]
    if letters and sum(1 for ch in letters if _ARABIC.match(ch)) / len(letters) > 0.3:
        return "ar"
    words = re.findall(r"[a-z0-9']+", text.lower())
    if not words:
        return None
    derja = sum(1 for w in words if w in _DERJA_WORDS) + len(_ARABIZI.findall(text))
    french = sum(1 for w in words if w in _FRENCH_WORDS)
    english = sum(1 for w in words if w in _ENGLISH_WORDS)
    best = max((derja, "derja"), (french, "fr"), (english, "en"))
    return best[1] if best[0] > 0 else None


def _staff_or_author(post: Post, viewer: User | None) -> bool:
    return viewer is not None and (active_staff(viewer) or post.author_user_id == viewer.id)


async def adjust_community_posts(session: AsyncSession, community_id: uuid.UUID, delta: int):
    await session.execute(
        update(Community)
        .where(Community.id == community_id)
        .values(post_count=func.greatest(Community.post_count + delta, 0))
        .execution_options(synchronize_session=False)
    )


async def apply_post_status(
    session: AsyncSession,
    post: Post,
    status: str,
    *,
    actor_id: uuid.UUID | None,
    reason: str | None = None,
) -> bool:
    if status not in ("visible", "hidden", "removed"):
        raise ValueError(f"unknown status: {status}")
    before = post.status
    if before == status:
        return False
    post.status = status
    if status == "visible":
        post.removed_at = post.removed_by = post.removal_reason = None
    else:
        post.removed_at = datetime.now(UTC)
        post.removed_by = actor_id
        post.removal_reason = reason
    if (before == "visible") != (status == "visible"):
        await adjust_community_posts(session, post.community_id, 1 if status == "visible" else -1)
    await session.flush()
    return True


@dataclass
class PostInput:
    community: str
    kind: str
    title: str
    body: str = ""
    media_ids: list[uuid.UUID] = field(default_factory=list)
    price: Decimal | None = None
    store_profile_id: uuid.UUID | None = None
    language: str | None = None
    case_number: str | None = None
    product_id: uuid.UUID | None = None
    product_card: str | None = None


@dataclass
class SharedProduct:
    product: Product
    store: Profile | None


class PostService:
    def __init__(self, session: AsyncSession, redis: Redis | None, media: MediaService):
        self.s = session
        self.redis = redis
        self.media = media
        self._weights: Weights | None = None

    async def weights(self) -> Weights:
        if self._weights is None:
            self._weights = await load_weights(self.s)
        return self._weights

    async def get(self, post_id: uuid.UUID, viewer: User | None, *, lock: bool = False) -> Post:
        post = await self.s.get(
            Post, post_id, with_for_update=True if lock else None, populate_existing=lock
        )
        if post is None or (post.status != "visible" and not _staff_or_author(post, viewer)):
            raise NotFoundError("post not found", code="post_not_found")
        return post

    async def record_view(self, post: Post, viewer: User | None) -> bool:
        if viewer is None or post.status != "visible" or post.author_user_id == viewer.id:
            return False
        inserted = await self.s.scalar(
            insert(PostView)
            .values(post_id=post.id, user_id=viewer.id)
            .on_conflict_do_nothing()
            .returning(PostView.post_id)
        )
        if inserted is None:
            return False
        await self.s.refresh(post, with_for_update=True)
        post.view_count += 1
        rescore_post(post, await self.weights())
        await self.s.flush()
        return True

    async def _community(self, slug: str) -> Community:
        community = await self.s.scalar(select(Community).where(Community.slug == slug.lower()))
        if community is None:
            raise NotFoundError("community not found", code="community_not_found")
        if community.archived_at is not None:
            raise ConflictError("this community is archived (read only)", code="community_archived")
        return community

    async def _check_text_limits(self, title: str | None, body: str | None) -> None:
        if title is not None:
            max_title = int(await get_setting(self.s, "community_title_max_chars"))
            if not 3 <= len(title.strip()) <= max_title:
                raise ValidationFailedError(
                    f"the title needs 3 to {max_title} characters", code="invalid_title"
                )
        if body is not None:
            max_body = int(await get_setting(self.s, "community_body_max_chars"))
            if len(body) > max_body:
                raise ValidationFailedError(
                    f"the text is too long (max {max_body} characters)", code="body_too_long"
                )

    async def create(self, user: User, data: PostInput) -> Post:
        community = await self._community(data.community)
        kind = await self.s.get(PostKind, data.kind)
        if kind is None or not kind.active:
            raise ValidationFailedError(f"unknown post kind: {data.kind}", code="invalid_kind")
        shared = await self._shared(user, community, data) if kind.code == SHARED_KIND else None
        if shared is None and data.case_number:
            raise ValidationFailedError(
                "only a post that shares a dispute has a case number",
                code="case_number_not_allowed",
            )
        product: SharedProduct | None = None
        if kind.code == PRODUCT_KIND:
            product = await self._shared_product(user, community, data)
        elif data.product_id is not None or data.product_card is not None:
            raise ValidationFailedError(
                "only a post that shares a product has a product", code="product_not_allowed"
            )
        store = None
        if product is not None:
            store = product.store
        elif data.store_profile_id is not None:
            store = await owned_store(self.s, user, data.store_profile_id)
        if kind.store_only and store is None:
            raise ForbiddenError(
                "store posts need a verified store (pass store_profile_id)",
                code="store_required",
            )
        if data.price is not None and not kind.store_only:
            raise ValidationFailedError(
                "only store posts can have a price", code="price_not_allowed"
            )
        typed_title, body = data.title.strip(), (data.body or "").strip()
        title = typed_title or (shared.title if shared else "")
        if not title and product is not None:
            max_title = int(await get_setting(self.s, "community_title_max_chars"))
            title = product.product.name[:max_title]
        await self._check_text_limits(title, body)
        max_media = int(await get_setting(self.s, "community_media_per_post"))
        media = await self.media.attachable(user, data.media_ids, max_media)
        written = bool(typed_title) or not (shared or product)
        check = await filters.ensure_allowed(
            self.s, title=typed_title if written else None, body=body
        )
        if self.redis is not None:
            await limits.check_posting(self.s, self.redis, user, "post")

        now = datetime.now(UTC)
        post = Post(
            community_id=community.id,
            author_user_id=user.id,
            store_profile_id=store.id if store else None,
            kind=kind.code,
            title=title,
            body=body,
            price=data.price,
            language=data.language or detect_language(f"{title}\n{body}"),
            mentions=check.mentions or None,
            shared_claim_id=shared.claim.id if shared else None,
            shared_product_id=product.product.id if product else None,
            product_card=data.product_card if product else None,
            last_activity_at=now,
        )
        await self._flush_new(post, community, shared)
        await self.s.refresh(post)
        self.media.attach(media, post_id=post.id)
        rescore_post(post, await self.weights())
        await adjust_community_posts(self.s, community.id, 1)
        if store is not None and media:
            await self.media.index_store_photos(media, store, user)
        if shared is not None:
            await tell_other_side(
                self.s, shared.claim, post, user, shared.poster_role, community.slug
            )
        self.s.add(OutboxJob(job_type="community.post_created", payload={"post_id": str(post.id)}))
        await self.s.flush()
        return post

    async def _shared(self, user: User, community: Community, data: PostInput) -> Shareable:
        if data.store_profile_id is not None:
            raise ValidationFailedError(
                "a shared dispute is posted under your own nickname, not as a store",
                code="store_not_allowed",
            )
        if data.media_ids:
            raise ValidationFailedError(
                "a shared dispute has no photo of its own: its masked proofs are in the card",
                code="media_not_allowed",
            )
        if not (data.case_number or "").strip():
            raise ValidationFailedError(
                "say which dispute to share (case_number)", code="case_number_required"
            )
        return await claim_to_share(self.s, user, community, data.case_number or "")

    async def _shared_product(
        self, user: User, community: Community, data: PostInput
    ) -> SharedProduct:
        if data.product_id is None:
            raise ValidationFailedError(
                "say which product to share (product_id)", code="product_required"
            )
        if data.product_card not in PRODUCT_CARDS:
            raise ValidationFailedError(
                "choose the card: big or mini (product_card)", code="product_card_required"
            )
        product = await get_public_product(self.s, data.product_id)
        owner = await owns_store(self.s, user, product.profile_id)
        if data.store_profile_id is not None and (
            not owner or data.store_profile_id != product.profile_id
        ):
            raise ValidationFailedError(
                "a product is shared as its own store, or under your own nickname",
                code="store_not_allowed",
            )
        if not owner:
            return SharedProduct(product, None)
        if community.product_category_code is None:
            raise ConflictError(
                "a store shares its products in the category communities (Fashion, Beauté...), "
                "not in the help communities",
                code="not_a_category_community",
            )
        cap = int(await get_setting(self.s, "store_product_posts_per_day"))
        now = datetime.now(UTC)
        recent = list(
            await self.s.scalars(
                select(Post.created_at)
                .where(
                    Post.community_id == community.id,
                    Post.store_profile_id == product.profile_id,
                    Post.kind == PRODUCT_KIND,
                    Post.created_at > now - timedelta(days=1),
                )
                .order_by(Post.created_at)
            )
        )
        if cap <= 0 or len(recent) >= cap:
            wait = int((recent[0] + timedelta(days=1) - now).total_seconds()) if recent else 86_400
            raise StoreProductPostLimitError(
                f"this store already shared {cap} product(s) here today",
                retry_after_seconds=max(wait, 1),
            )
        return SharedProduct(product, await owned_store(self.s, user, product.profile_id))

    async def _flush_new(self, post: Post, community: Community, shared: Shareable | None) -> None:
        if shared is None:
            self.s.add(post)
            await self.s.flush()
            return
        try:
            async with self.s.begin_nested():
                self.s.add(post)
                await self.s.flush()
        except IntegrityError as exc:
            existing = await self.s.scalar(
                select(Post.id).where(
                    Post.community_id == community.id,
                    Post.shared_claim_id == shared.claim.id,
                    Post.removed_at.is_(None),
                )
            )
            if existing is None:
                raise
            raise already_shared(existing) from exc

    async def edit(
        self,
        user: User,
        post_id: uuid.UUID,
        *,
        title: str | None = None,
        body: str | None = None,
        price: Decimal | None = None,
        clear_price: bool = False,
    ) -> Post:
        post = await self.s.get(Post, post_id, with_for_update=True, populate_existing=True)
        if post is None or post.author_user_id != user.id or post.status == "removed":
            raise NotFoundError("post not found", code="post_not_found")
        if post.status != "visible":
            raise ConflictError("a hidden post can't be edited", code="post_not_editable")
        if price is not None or clear_price:
            kind = await self.s.get_one(PostKind, post.kind)
            if not kind.store_only:
                raise ValidationFailedError(
                    "only store posts can have a price", code="price_not_allowed"
                )
        new_title = title.strip() if title is not None else post.title
        new_body = body.strip() if body is not None else post.body
        await self._check_text_limits(
            new_title if title is not None else None, new_body if body is not None else None
        )
        changed = (new_title, new_body) != (post.title, post.body)
        if changed:
            check = await filters.ensure_allowed(self.s, title=new_title, body=new_body)
            post.title, post.body = new_title, new_body
            post.mentions = check.mentions or None
            post.language = detect_language(f"{new_title}\n{new_body}") or post.language
        if price is not None or clear_price:
            changed = changed or post.price != price
            post.price = None if clear_price else price
        if changed:
            post.edited_at = datetime.now(UTC)
            self.s.add(
                OutboxJob(job_type="community.post_edited", payload={"post_id": str(post.id)})
            )
        await self.s.flush()
        return post

    async def delete(self, user: User, post_id: uuid.UUID) -> Post:
        post = await self.s.get(Post, post_id, with_for_update=True, populate_existing=True)
        if post is None or post.author_user_id != user.id:
            raise NotFoundError("post not found", code="post_not_found")
        if post.status == "removed":
            return post
        await apply_post_status(self.s, post, "removed", actor_id=user.id, reason=AUTHOR_DELETED)
        return post

    async def my_posts(
        self, user: User, cursor: str | None, limit: int
    ) -> tuple[list[Post], str | None]:
        stmt: Select = select(Post).where(
            Post.author_user_id == user.id,
            not_(and_(Post.status == "removed", Post.removed_by == user.id)),
        )
        return await paginate(
            self.s,
            stmt,
            [(Post.created_at, True), (Post.id, True)],
            cursor=cursor,
            limit=limit,
            key=lambda p: [p.created_at, p.id],
        )

    async def saved(
        self, user: User, cursor: str | None, limit: int
    ) -> tuple[list[Post], str | None]:
        stmt = (
            select(Post, Reaction.created_at.label("saved_at"), Reaction.id.label("rid"))
            .join(Reaction, Reaction.target_id == Post.id)
            .where(
                Reaction.user_id == user.id,
                Reaction.target_type == "post",
                Reaction.kind == "save",
                Post.status == "visible",
            )
        )
        rows, next_cursor = await paginate(
            self.s,
            stmt,
            [(Reaction.created_at, True), (Reaction.id, True)],
            cursor=cursor,
            limit=limit,
            key=lambda r: [r.saved_at, r.rid],
            scalars=False,
        )
        return [r[0] for r in rows], next_cursor
