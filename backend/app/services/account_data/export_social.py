"""The community, saved things and "who looked" parts of "Mes données": her posts and comments
(in communities and under products), what she saved and follows with her lists, notes and saved
searches, and the log of who looked at her record.

Her own words and choices only. What she deleted herself is not listed again.
"""

import uuid
from typing import Any

from sqlalchemy import and_, not_, select

from app.models.catalogue import Product, ProductAlert, ProductComment
from app.models.claims import Claim, DisputeFollow
from app.models.community import (
    Comment,
    Community,
    CommunityFollow,
    Post,
    PostFollow,
    Reaction,
    StoreFollow,
)
from app.models.saved import SavedDetail, SavedList, SavedSearch
from app.services.account_data.export_common import ExportContext, store_out
from app.services.profiles.record import RecordService

VIEWS_PAGE = 200


async def files(ctx: ExportContext) -> dict[str, Any]:
    return {
        "posts.json": await _posts(ctx),
        "comments.json": await _comments(ctx),
        "product_comments.json": await _product_comments(ctx),
        "saved.json": await _saved(ctx),
        "who_looked.json": await _who_looked(ctx),
    }


# ---------- what she wrote ----------


async def _posts(ctx: ExportContext) -> list[dict[str, Any]]:
    posts = await ctx.entities(
        "posts.json",
        select(Post)
        .where(
            Post.author_user_id == ctx.user.id,
            not_(and_(Post.status == "removed", Post.removed_by == ctx.user.id)),
        )
        .order_by(Post.created_at.desc(), Post.id.desc()),
    )
    communities = await _communities(ctx, {p.community_id for p in posts})
    return [
        {
            "community": communities.get(p.community_id),
            "kind": p.kind,
            "title": p.title,
            "text": p.body,
            "price": p.price,
            "status": p.status,
            "posted_at": p.created_at,
            "edited_at": p.edited_at,
            "comments": p.comment_count,
        }
        for p in posts
    ]


async def _comments(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = await ctx.entities(
        "comments.json",
        select(Comment)
        .where(
            Comment.author_user_id == ctx.user.id,
            not_(and_(Comment.status == "removed", Comment.removed_by == ctx.user.id)),
        )
        .order_by(Comment.created_at.desc(), Comment.id.desc()),
    )
    posts = {
        p.id: p
        for p in await ctx.s.scalars(select(Post).where(Post.id.in_({c.post_id for c in rows})))
    }
    return [
        {
            "post": posts[c.post_id].title if c.post_id in posts else None,
            "text": c.body,
            "status": c.status,
            "written_at": c.created_at,
            "edited_at": c.edited_at,
        }
        for c in rows
    ]


async def _product_comments(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = await ctx.entities(
        "product_comments.json",
        select(ProductComment)
        .where(
            ProductComment.author_user_id == ctx.user.id,
            ProductComment.status != "removed",
        )
        .order_by(ProductComment.created_at.desc(), ProductComment.id.desc()),
    )
    names = await _product_names(ctx, {c.product_id for c in rows})
    return [
        {
            "product": names.get(c.product_id),
            "kind": c.kind,
            "text": c.body,
            "status": c.status,
            "written_at": c.created_at,
            "edited_at": c.edited_at,
        }
        for c in rows
    ]


async def _communities(ctx: ExportContext, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    return dict(
        (
            await ctx.s.execute(select(Community.id, Community.slug).where(Community.id.in_(ids)))
        ).all()
    )


async def _product_names(ctx: ExportContext, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    return dict(
        (await ctx.s.execute(select(Product.id, Product.name).where(Product.id.in_(ids)))).all()
    )


# ---------- what she saved and follows ----------


async def _saved(ctx: ExportContext) -> dict[str, Any]:
    uid = ctx.user.id
    lists = await ctx.entities(
        "saved.json",
        select(SavedList)
        .where(SavedList.user_id == uid, SavedList.removed_at.is_(None))
        .order_by(SavedList.sort, SavedList.created_at),
    )
    list_names = {x.id: x.name for x in lists}
    details = await ctx.entities(
        "saved.json",
        select(SavedDetail).where(SavedDetail.user_id == uid).order_by(SavedDetail.created_at),
    )
    saves = (
        await ctx.s.execute(
            select(Reaction.target_type, Reaction.target_id, Reaction.created_at)
            .where(Reaction.user_id == uid, Reaction.kind == "save")
            .order_by(Reaction.created_at.desc())
            .limit(ctx.rows_max)
        )
    ).all()
    labels = await _labels(ctx, {t for _, t, _ in saves} | {d.target_id for d in details})
    by_target = {(d.target_type, d.target_id): d for d in details}
    items = []
    for target_type, target_id, at in saves:
        d = by_target.pop((target_type, target_id), None)
        items.append(_item(target_type, labels.get(target_id), at, d, list_names))
    for (target_type, target_id), d in by_target.items():  # a saved dispute / store has no save row
        items.append(_item(target_type, labels.get(target_id), d.created_at, d, list_names))
    searches = await ctx.entities(
        "saved.json",
        select(SavedSearch)
        .where(SavedSearch.user_id == uid, SavedSearch.removed_at.is_(None))
        .order_by(SavedSearch.created_at.desc()),
    )
    return {
        "lists": [{"name": x.name, "created_at": x.created_at} for x in lists],
        "items": items,
        "searches": [
            {
                "name": s.name,
                "query": s.query,
                "alert_on_new_results": s.alert_new,
                "note": s.note,
                "saved_at": s.created_at,
            }
            for s in searches
        ],
        "followed_stores": await _followed_stores(ctx),
        "followed_disputes": await _followed_disputes(ctx),
        "followed_communities": await _followed_communities(ctx),
        "followed_posts": await _followed_posts(ctx),
        "product_alerts": await _product_alerts(ctx),
    }


def _item(target_type: str, label: str | None, at, d: SavedDetail | None, list_names) -> dict:
    return {
        "type": target_type,
        "label": label,
        "saved_at": at,
        "list": list_names.get(d.list_id) if d is not None and d.list_id else None,
        "note": d.note if d is not None else None,
        "price_when_saved": d.price_at_save if d is not None else None,
        "price_alert": d.alert_price if d is not None else False,
    }


async def _labels(ctx: ExportContext, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    """A public name for what she saved: a post's title, a product's name, a dispute's case
    number, a store's public name."""
    out: dict[uuid.UUID, str] = {}
    if not ids:
        return out
    for pid, title in await ctx.s.execute(select(Post.id, Post.title).where(Post.id.in_(ids))):
        out[pid] = title
    out.update(await _product_names(ctx, ids))
    for cid, number in await ctx.s.execute(
        select(Claim.id, Claim.case_number).where(Claim.id.in_(ids), Claim.case_number.is_not(None))
    ):
        out[cid] = number
    for pid, line in (await ctx.stores(list(ids))).items():
        out[pid] = line.name
    return out


async def _followed_stores(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = (
        await ctx.s.execute(
            select(StoreFollow.profile_id, StoreFollow.notify_products, StoreFollow.created_at)
            .where(StoreFollow.user_id == ctx.user.id)
            .order_by(StoreFollow.created_at.desc())
            .limit(ctx.rows_max)
        )
    ).all()
    lines = await ctx.stores([pid for pid, _, _ in rows])
    return [
        {"store": store_out(lines.get(pid)), "tell_me_of_new_products": notify, "since": at}
        for pid, notify, at in rows
    ]


async def _followed_disputes(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = (
        await ctx.s.execute(
            select(Claim.case_number, DisputeFollow.created_at)
            .join(Claim, Claim.id == DisputeFollow.claim_id)
            .where(
                DisputeFollow.user_id == ctx.user.id,
                DisputeFollow.removed_at.is_(None),
                Claim.case_number.is_not(None),
            )
            .order_by(DisputeFollow.created_at.desc())
            .limit(ctx.rows_max)
        )
    ).all()
    return [{"case_number": number, "since": at} for number, at in rows]


async def _followed_communities(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = (
        await ctx.s.execute(
            select(Community.slug, CommunityFollow.created_at)
            .join(Community, Community.id == CommunityFollow.community_id)
            .where(CommunityFollow.user_id == ctx.user.id)
            .order_by(CommunityFollow.created_at.desc())
            .limit(ctx.rows_max)
        )
    ).all()
    return [{"community": slug, "since": at} for slug, at in rows]


async def _followed_posts(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = (
        await ctx.s.execute(
            select(Post.title, PostFollow.created_at)
            .join(Post, Post.id == PostFollow.post_id)
            .where(PostFollow.user_id == ctx.user.id, PostFollow.removed_at.is_(None))
            .order_by(PostFollow.created_at.desc())
            .limit(ctx.rows_max)
        )
    ).all()
    return [{"post": title, "since": at} for title, at in rows]


async def _product_alerts(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = (
        await ctx.s.execute(
            select(ProductAlert, Product.name)
            .join(Product, Product.id == ProductAlert.product_id)
            .where(ProductAlert.user_id == ctx.user.id, ProductAlert.removed_at.is_(None))
            .order_by(ProductAlert.created_at.desc())
            .limit(ctx.rows_max)
        )
    ).all()
    return [
        {
            "product": name,
            "options": a.options,
            "asked_at": a.created_at,
            "told_at": a.notified_at,
        }
        for a, name in rows
    ]


# ---------- who looked ----------


async def _who_looked(ctx: ExportContext) -> list[dict[str, Any]]:
    """The log of her record, as "Qui a regardé" shows it: the store, the day, and why."""
    service = RecordService(ctx.s, ctx.crypto)
    out: list[dict[str, Any]] = []
    cursor: str | None = None
    while len(out) < ctx.rows_max:
        page = await service.views(ctx.user, cursor, VIEWS_PAGE)
        out += [
            {
                "store": {"name": v.store.name, "slug": v.store.slug},
                "at": v.at,
                "why": v.why,
                "what": v.what,
                "order": v.order_reference,
            }
            for v in page.items
        ]
        cursor = page.next_cursor
        if cursor is None:
            break
    if len(out) > ctx.rows_max:
        out = out[: ctx.rows_max]
        ctx.cut.append("who_looked.json")
    elif cursor is not None:
        ctx.cut.append("who_looked.json")
    return out
