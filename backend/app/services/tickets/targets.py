import re
import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import unquote, urlsplit

from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.ticket_schemas import TicketTargetOut
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import Product, ProductComment
from app.models.checks import StoreCheck
from app.models.claims import Claim, DisputeFollow
from app.models.commerce import BasketLine, Carrier, Order, OrderLine, StoreRating
from app.models.community import Comment, Community, Post, PostFollow, StoreFollow
from app.models.identity import Profile
from app.models.messaging import Conversation, ConversationMessage
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.community.present import member_name
from app.services.market_orders.common import mine, store_lines
from app.services.permissions import has_verified_store
from app.services.public_disputes import listed_sql
from app.services.settings import get_setting

CONTENT_TYPES = ("post", "comment", "pcomment")
CARRIER_NAMESPACE = uuid.UUID("6f0a3f1e-52c8-4b8f-9a3e-7d2a1c5b9e10")
_PREVIEW = 60
_POOL = 50


def carrier_ref_id(code: str) -> uuid.UUID:
    return uuid.uuid5(CARRIER_NAMESPACE, code)


def accepted_types(subject_target_type: str | None) -> tuple[str, ...]:
    if subject_target_type is None:
        return ()
    if subject_target_type == "content":
        return CONTENT_TYPES
    return (subject_target_type,)


def _preview(text: str | None, size: int = _PREVIEW) -> str:
    flat = " ".join((text or "").split())
    return flat if len(flat) <= size else flat[: size - 1].rstrip() + "…"


@dataclass
class Described:
    label: str | None
    link: str | None


async def my_store_ids(session: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    return set(
        await session.scalars(
            select(OwnershipPeriod.profile_id).where(
                OwnershipPeriod.user_id == user_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )
    )


def _invalid(message: str = "this does not exist") -> ValidationFailedError:
    return ValidationFailedError(message, code="invalid_target")


_YOURS = "this one is yours"


async def _check_product(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    product = await s.get(Product, target_id)
    if product is None or product.status == "draft":
        raise _invalid()
    if product.owner_user_id == user.id:
        raise _invalid(_YOURS)


async def _check_store(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    if await s.get(Profile, target_id) is None:
        raise _invalid()
    if target_id in await my_store_ids(s, user.id):
        raise _invalid(_YOURS)


async def _check_user(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    other = await s.get(User, target_id)
    if other is None or other.status == "deleted":
        raise _invalid()
    if other.id == user.id:
        raise _invalid(_YOURS)


async def _check_content(model: type, s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    row = await s.get(model, target_id)
    if row is None or row.status == "removed":
        raise _invalid()
    if row.author_user_id == user.id:
        raise ForbiddenError("you can't report your own content", code="own_content")


async def _check_post(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    await _check_content(Post, s, user, target_id)


async def _check_comment(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    await _check_content(Comment, s, user, target_id)


async def _check_pcomment(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    await _check_content(ProductComment, s, user, target_id)


async def _check_rating(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    if await s.get(StoreRating, target_id) is None:
        raise _invalid()


async def _check_message(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    message = await s.get(ConversationMessage, target_id)
    conversation = await s.get(Conversation, message.conversation_id) if message else None
    if conversation is None or user.id not in (
        conversation.buyer_user_id,
        conversation.store_user_id,
    ):
        raise NotFoundError("message not found")
    mine_side = "buyer" if user.id == conversation.buyer_user_id else "store"
    if message.side == mine_side:
        raise _invalid("this message is yours")


async def carrier_of(s: AsyncSession, ref_id: uuid.UUID) -> Carrier | None:
    for carrier in await s.scalars(select(Carrier)):
        if carrier_ref_id(carrier.code) == ref_id:
            return carrier
    return None


async def _check_carrier(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    carrier = await carrier_of(s, target_id)
    if carrier is None or not carrier.active:
        raise _invalid()


async def _public_claim(s: AsyncSession, *where) -> Claim | None:
    return await s.scalar(select(Claim).where(listed_sql(), *where))


async def _check_dispute(s: AsyncSession, user: User, target_id: uuid.UUID) -> None:
    if await _public_claim(s, Claim.id == target_id) is None:
        raise _invalid("this dispute is not public")


_CHECKS = {
    "product": _check_product,
    "store": _check_store,
    "user": _check_user,
    "post": _check_post,
    "comment": _check_comment,
    "pcomment": _check_pcomment,
    "rating": _check_rating,
    "message": _check_message,
    "delivery_company": _check_carrier,
    "dispute": _check_dispute,
}


async def check_target(s: AsyncSession, user: User, kind: str, target_id: uuid.UUID) -> None:
    check = _CHECKS.get(kind)
    if check is None:
        raise _invalid("this kind of thing is not on offer here")
    await check(s, user, target_id)


_DISPUTE_PATH = re.compile(r"/disputes/([^/?#\s]+)/?$")


async def _dispute_of_link(s: AsyncSession, url: str) -> uuid.UUID:
    match = _DISPUTE_PATH.search(urlsplit(url).path)
    key = unquote(match.group(1)).strip() if match else ""
    claim = None
    if key:
        try:
            claim = await _public_claim(s, Claim.id == uuid.UUID(key))
        except ValueError:
            claim = await _public_claim(s, Claim.case_number == key.upper())
    if claim is None:
        raise _invalid("this link is not a public dispute")
    return claim.id


_LINKS = {"dispute": _dispute_of_link}


async def resolve_target_url(s: AsyncSession, kind: str | None, url: str) -> uuid.UUID | None:
    resolve = _LINKS.get(kind or "")
    return await resolve(s, url) if resolve is not None else None


Key = tuple[str, uuid.UUID]


async def _d_products(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = await s.scalars(select(Product).where(Product.id.in_(ids)))
    return {("product", p.id): Described(p.name, f"/products/{p.id}") for p in rows}


async def _d_stores(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    lines = await store_lines(s, ids)
    return {
        ("store", pid): Described(line.name, f"/stores/{line.slug}" if line.slug else None)
        for pid, line in lines.items()
    }


async def _d_users(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = await s.scalars(select(User).where(User.id.in_(ids)))
    return {
        ("user", u.id): Described(member_name(u), f"/profile/{u.nickname}" if u.nickname else None)
        for u in rows
    }


async def _d_posts(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = await s.scalars(select(Post).where(Post.id.in_(ids)))
    return {("post", p.id): Described(_preview(p.title), f"/posts/{p.id}") for p in rows}


async def _d_comments(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = await s.scalars(select(Comment).where(Comment.id.in_(ids)))
    return {("comment", c.id): Described(_preview(c.body), f"/posts/{c.post_id}") for c in rows}


async def _d_pcomments(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = await s.scalars(select(ProductComment).where(ProductComment.id.in_(ids)))
    return {
        ("pcomment", c.id): Described(_preview(c.body), f"/products/{c.product_id}") for c in rows
    }


async def _d_ratings(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    ratings = list(await s.scalars(select(StoreRating).where(StoreRating.id.in_(ids))))
    lines = await store_lines(s, [r.profile_id for r in ratings])
    out: dict[Key, Described] = {}
    for r in ratings:
        line = lines.get(r.profile_id)
        out[("rating", r.id)] = Described(
            line.name if line else None, f"/stores/{line.slug}" if line and line.slug else None
        )
    return out


async def _d_messages(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = (
        await s.execute(
            select(ConversationMessage.id, Order.reference, Product.name)
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .join(Order, Order.id == Conversation.order_id, isouter=True)
            .join(Product, Product.id == Conversation.product_id, isouter=True)
            .where(ConversationMessage.id.in_(ids))
        )
    ).all()
    return {
        ("message", mid): Described(reference or product, None) for mid, reference, product in rows
    }


async def _d_carriers(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    wanted = set(ids)
    out: dict[Key, Described] = {}
    for carrier in await s.scalars(select(Carrier)):
        ref = carrier_ref_id(carrier.code)
        if ref in wanted:
            out[("delivery_company", ref)] = Described(carrier.name, f"/delivery/{carrier.code}")
    return out


async def _d_disputes(s: AsyncSession, ids: list[uuid.UUID]) -> dict[Key, Described]:
    rows = await s.execute(
        select(Claim.id, Claim.case_number).where(Claim.id.in_(ids), Claim.case_number.is_not(None))
    )
    return {("dispute", cid): Described(case_no, f"/disputes/{case_no}") for cid, case_no in rows}


_DESCRIBERS = {
    "product": _d_products,
    "store": _d_stores,
    "user": _d_users,
    "post": _d_posts,
    "comment": _d_comments,
    "pcomment": _d_pcomments,
    "rating": _d_ratings,
    "message": _d_messages,
    "delivery_company": _d_carriers,
    "dispute": _d_disputes,
}


async def describe_many(
    s: AsyncSession, pairs: Iterable[tuple[str | None, uuid.UUID | None]]
) -> dict[Key, Described]:
    by_kind: dict[str, set[uuid.UUID]] = defaultdict(set)
    for kind, target_id in pairs:
        if kind in _DESCRIBERS and target_id is not None:
            by_kind[kind].add(target_id)
    out: dict[Key, Described] = {}
    for kind, ids in by_kind.items():
        out.update(await _DESCRIBERS[kind](s, list(ids)))
    return out


@dataclass
class _Seen:
    best: dict[uuid.UUID, tuple[datetime, str]]

    @classmethod
    def of(cls, *sources: tuple[str, Iterable[tuple[uuid.UUID, datetime]]]) -> "_Seen":
        best: dict[uuid.UUID, tuple[datetime, str]] = {}
        for via, rows in sources:
            for key, at in rows:
                if key not in best or at > best[key][0]:
                    best[key] = (at, via)
        return cls(best)

    def newest(self) -> list[uuid.UUID]:
        return sorted(self.best, key=lambda k: self.best[k][0], reverse=True)


async def _rows(s: AsyncSession, stmt) -> list[tuple[uuid.UUID, datetime]]:
    return [(a, b) for a, b in (await s.execute(stmt)).all() if a is not None]


async def _products(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    seen = _Seen.of(
        (
            "order",
            await _rows(
                s,
                select(OrderLine.product_id, func.max(Order.created_at))
                .join(Order, Order.id == OrderLine.order_id)
                .where(mine(user))
                .group_by(OrderLine.product_id),
            ),
        ),
        (
            "basket",
            await _rows(
                s,
                select(BasketLine.product_id, func.max(BasketLine.updated_at))
                .where(BasketLine.user_id == user.id, BasketLine.removed_at.is_(None))
                .group_by(BasketLine.product_id),
            ),
        ),
        (
            "comment",
            await _rows(
                s,
                select(ProductComment.product_id, func.max(ProductComment.created_at))
                .where(ProductComment.author_user_id == user.id, ProductComment.status == "visible")
                .group_by(ProductComment.product_id),
            ),
        ),
    )
    ids = seen.newest()
    if not ids:
        return []
    products = {
        p.id: p
        for p in await s.scalars(
            select(Product).where(
                Product.id.in_(ids), Product.status != "draft", Product.owner_user_id != user.id
            )
        )
    }
    lines = await store_lines(s, [p.profile_id for p in products.values()])
    out = []
    for pid in ids:
        if pid not in products:
            continue
        at, via = seen.best[pid]
        line = lines.get(products[pid].profile_id)
        out.append(
            TicketTargetOut(
                type="product",
                id=pid,
                name=products[pid].name,
                sub=line.name if line else None,
                at=at,
                via=via,
            )
        )
    return out[:limit]


async def _stores(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    seen = _Seen.of(
        (
            "order",
            await _rows(
                s,
                select(Order.store_profile_id, func.max(Order.created_at))
                .where(mine(user))
                .group_by(Order.store_profile_id),
            ),
        ),
        (
            "follow",
            await _rows(
                s,
                select(StoreFollow.profile_id, StoreFollow.created_at).where(
                    StoreFollow.user_id == user.id
                ),
            ),
        ),
        (
            "check",
            await _rows(
                s,
                select(StoreCheck.profile_id, StoreCheck.checked_at).where(
                    StoreCheck.user_id == user.id, StoreCheck.removed_at.is_(None)
                ),
            ),
        ),
    )
    own = await my_store_ids(s, user.id)
    ids = [i for i in seen.newest() if i not in own]
    if not ids:
        return []
    profiles = {p.id: p for p in await s.scalars(select(Profile).where(Profile.id.in_(ids)))}
    lines = await store_lines(s, ids)
    out = []
    for pid in ids:
        if pid not in lines:
            continue
        at, via = seen.best[pid]
        out.append(
            TicketTargetOut(
                type="store",
                id=pid,
                name=lines[pid].name,
                sub=profiles[pid].platform_code,
                at=at,
                via=via,
            )
        )
    return out[:limit]


async def _buyers(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    seen: dict[uuid.UUID, tuple[datetime, str, str | None]] = {}

    def keep(user_id: uuid.UUID, at: datetime, via: str, sub: str | None) -> None:
        if user_id != user.id and (user_id not in seen or at > seen[user_id][0]):
            seen[user_id] = (at, via, sub)

    if await has_verified_store(s, user):
        orders = await s.execute(
            select(Order.buyer_user_id, Order.created_at, Order.reference)
            .where(Order.seller_user_id == user.id, Order.buyer_user_id.is_not(None))
            .order_by(Order.created_at.desc())
            .limit(_POOL)
        )
        for buyer_id, at, reference in orders.all():
            keep(buyer_id, at, "order", reference)
    comments = await s.execute(
        select(Comment.author_user_id, Comment.created_at, Post.title)
        .join(Post, Post.id == Comment.post_id)
        .where(
            Post.author_user_id == user.id,
            Comment.author_user_id != user.id,
            Comment.status == "visible",
        )
        .order_by(Comment.created_at.desc())
        .limit(_POOL)
    )
    for author_id, at, title in comments.all():
        keep(author_id, at, "my_post", _preview(title))
    if not seen:
        return []
    users = {
        u.id: u
        for u in await s.scalars(select(User).where(User.id.in_(seen), User.status != "deleted"))
    }
    ordered = sorted(users, key=lambda k: seen[k][0], reverse=True)
    return [
        TicketTargetOut(
            type="user",
            id=uid,
            name=member_name(users[uid]),
            sub=seen[uid][2],
            at=seen[uid][0],
            via=seen[uid][1],
        )
        for uid in ordered[:limit]
    ]


async def _posts(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    seen = _Seen.of(
        (
            "comment",
            await _rows(
                s,
                select(Comment.post_id, func.max(Comment.created_at))
                .where(Comment.author_user_id == user.id, Comment.status == "visible")
                .group_by(Comment.post_id),
            ),
        ),
        (
            "follow",
            await _rows(
                s,
                select(PostFollow.post_id, PostFollow.created_at).where(
                    PostFollow.user_id == user.id, PostFollow.removed_at.is_(None)
                ),
            ),
        ),
    )
    out: list[TicketTargetOut] = []
    ids = seen.newest()
    if ids:
        posts = (
            await s.execute(
                select(Post, Community.name)
                .join(Community, Community.id == Post.community_id)
                .where(Post.id.in_(ids), Post.status != "removed", Post.author_user_id != user.id)
            )
        ).all()
        by_id = {p.id: (p, community) for p, community in posts}
        for pid in ids:
            if pid in by_id:
                at, via = seen.best[pid]
                out.append(
                    TicketTargetOut(
                        type="post",
                        id=pid,
                        name=_preview(by_id[pid][0].title),
                        sub=by_id[pid][1],
                        at=at,
                        via=via,
                    )
                )
    under_mine = await s.execute(
        select(Comment.id, Comment.body, Comment.created_at, Post.title)
        .join(Post, Post.id == Comment.post_id)
        .where(
            Post.author_user_id == user.id,
            Comment.author_user_id != user.id,
            Comment.status == "visible",
        )
        .order_by(Comment.created_at.desc())
        .limit(_POOL)
    )
    for cid, body, at, title in under_mine.all():
        out.append(
            TicketTargetOut(
                type="comment",
                id=cid,
                name=_preview(body),
                sub=_preview(title),
                at=at,
                via="my_post",
            )
        )
    out.sort(key=lambda t: t.at, reverse=True)
    return out[:limit]


async def _reviews(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    mine_stores = await my_store_ids(s, user.id)
    cond = StoreRating.rater_user_id == user.id
    if mine_stores:
        cond = or_(cond, StoreRating.profile_id.in_(mine_stores))
    ratings = list(
        await s.scalars(
            select(StoreRating)
            .where(cond, StoreRating.status != "rejected")
            .order_by(StoreRating.created_at.desc())
            .limit(_POOL)
        )
    )
    lines = await store_lines(s, [r.profile_id for r in ratings])
    return [
        TicketTargetOut(
            type="rating",
            id=r.id,
            name=lines[r.profile_id].name if r.profile_id in lines else "",
            sub=_preview(r.comment) if r.comment else None,
            at=r.created_at,
            via="mine" if r.rater_user_id == user.id else "my_store",
        )
        for r in ratings
    ][:limit]


async def _messages(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    my_side = case((Conversation.buyer_user_id == user.id, "buyer"), else_="store")
    rows = (
        await s.execute(
            select(
                ConversationMessage.id,
                ConversationMessage.created_at,
                Conversation.id,
                Conversation.buyer_user_id,
                Conversation.store_profile_id,
                Order.reference,
            )
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .join(Order, Order.id == Conversation.order_id)
            .where(
                Conversation.kind_code == "order",
                or_(Conversation.buyer_user_id == user.id, Conversation.store_user_id == user.id),
                ConversationMessage.side != my_side,
                ConversationMessage.removed_at.is_(None),
            )
            .order_by(ConversationMessage.created_at.desc())
            .limit(_POOL)
        )
    ).all()
    first: dict[uuid.UUID, tuple] = {}
    for row in rows:
        first.setdefault(row[2], row)
    picked = list(first.values())[:limit]
    lines = await store_lines(s, [r[4] for r in picked])
    buyers = {
        u.id: u for u in await s.scalars(select(User).where(User.id.in_([r[3] for r in picked])))
    }
    out = []
    for message_id, at, _conv, buyer_id, store_id, reference in picked:
        if buyer_id == user.id:
            other = lines[store_id].name if store_id in lines else None
        else:
            other = member_name(buyers[buyer_id]) if buyer_id in buyers else None
        out.append(
            TicketTargetOut(
                type="message", id=message_id, name=reference, sub=other, at=at, via="message"
            )
        )
    return out


async def _delivery(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    rows = (
        await s.execute(
            select(Order.carrier_code, func.max(Order.created_at))
            .where(
                or_(mine(user), Order.seller_user_id == user.id), Order.carrier_code.is_not(None)
            )
            .group_by(Order.carrier_code)
        )
    ).all()
    if not rows:
        return []
    when = dict(rows)
    carriers = {
        c.code: c
        for c in await s.scalars(
            select(Carrier).where(Carrier.code.in_(list(when)), Carrier.active)
        )
    }
    ordered = sorted(carriers, key=lambda code: when[code], reverse=True)
    return [
        TicketTargetOut(
            type="delivery_company",
            id=carrier_ref_id(code),
            name=carriers[code].name,
            sub=None,
            at=when[code],
            via="order",
        )
        for code in ordered[:limit]
    ]


async def _disputes(s: AsyncSession, user: User, limit: int) -> list[TicketTargetOut]:
    seen = _Seen.of(
        (
            "mine",
            await _rows(
                s,
                select(Claim.id, Claim.created_at).where(
                    Claim.claimant_user_id == user.id, listed_sql()
                ),
            ),
        ),
        (
            "follow",
            await _rows(
                s,
                select(DisputeFollow.claim_id, DisputeFollow.created_at).where(
                    DisputeFollow.user_id == user.id, DisputeFollow.removed_at.is_(None)
                ),
            ),
        ),
    )
    ids = seen.newest()
    if not ids:
        return []
    public = select(Claim.id, Claim.case_number).where(Claim.id.in_(ids), listed_sql())
    cases: dict[uuid.UUID, str] = {cid: case_no for cid, case_no in await s.execute(public)}
    out = []
    for cid in ids:
        if cid in cases:
            at, via = seen.best[cid]
            out.append(
                TicketTargetOut(type="dispute", id=cid, name=cases[cid], sub=None, at=at, via=via)
            )
    return out[:limit]


_SUGGESTERS = {
    "product": _products,
    "store": _stores,
    "buyer": _buyers,
    "post": _posts,
    "review": _reviews,
    "message": _messages,
    "delivery": _delivery,
    "personal_info": _disputes,
}


async def suggest_targets(s: AsyncSession, user: User, subject_code: str) -> list[TicketTargetOut]:
    suggester = _SUGGESTERS.get(subject_code)
    if suggester is None:
        return []
    limit = int(await get_setting(s, "ticket_targets_max"))
    return await suggester(s, user, limit)
