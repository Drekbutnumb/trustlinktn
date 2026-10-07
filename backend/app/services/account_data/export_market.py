"""The Marché part of "Mes données": her orders as a buyer (store names, products, prices, steps,
how it went), her ratings of stores, her messages in her conversations, and, for a store owner,
the store's details, products and orders.

Never: another person's phone or address. The store's orders carry no buyer at all (no name, no
number, no city, no account): reference, products, amounts, dates and states only. A conversation
gives her own messages (the other side's words are not hers to export).
"""

import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy import or_, select

from app.models.catalogue import Product, ProductVariant
from app.models.commerce import Order, OrderEvent, OrderLine, StoreRating
from app.models.messaging import Conversation, ConversationMessage
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDelivery, StoreDetails
from app.services.account_data.export_common import ExportContext, store_out
from app.services.reviews.shape import photo_state, shape_of

ORDER_DATES = (
    "created_at",
    "confirmed_at",
    "shipped_at",
    "delivered_at",
    "buyer_received_at",
    "buyer_not_received_at",
    "cancelled_at",
    "closed_at",
)


async def files(ctx: ExportContext) -> dict[str, Any]:
    out: dict[str, Any] = {
        "orders.json": await _orders(ctx),
        "ratings.json": await _ratings(ctx),
        "messages.json": await _messages(ctx),
    }
    store_ids = await _store_ids(ctx)
    if store_ids:
        out["store.json"] = await _stores(ctx, store_ids)
        out["store_products.json"] = await _products(ctx, store_ids)
        out["store_orders.json"] = await _store_orders(ctx, store_ids)
    return out


# ---------- her orders as a buyer ----------


async def _orders(ctx: ExportContext) -> list[dict[str, Any]]:
    user = ctx.user
    orders = await ctx.entities(
        "orders.json",
        select(Order)
        .where(
            or_(
                Order.buyer_user_id == user.id,
                Order.buyer_identifier_id == user.phone_identifier_id,
            )
        )
        .order_by(Order.created_at.desc(), Order.id.desc()),
    )
    if not orders:
        return []
    ids = [o.id for o in orders]
    stores = await ctx.stores([o.store_profile_id for o in orders])
    lines: dict[uuid.UUID, list] = defaultdict(list)
    for line in await ctx.s.scalars(select(OrderLine).where(OrderLine.order_id.in_(ids))):
        lines[line.order_id].append(
            {
                "product": line.name,
                "options": line.options,
                "unit_price": line.unit_price,
                "quantity": line.quantity,
            }
        )
    steps: dict[uuid.UUID, list] = defaultdict(list)
    for event in await ctx.s.scalars(
        select(OrderEvent).where(OrderEvent.order_id.in_(ids)).order_by(OrderEvent.created_at)
    ):
        step = {"status": event.status, "at": event.created_at}
        if event.actor_user_id == user.id and event.note:  # only her own words
            step["my_note"] = event.note
        steps[event.order_id].append(step)
    out = []
    for o in orders:
        both_shown = o.outcome_shown_at is not None
        out.append(
            {
                "reference": o.reference,
                "source": o.source,
                "store": store_out(stores.get(o.store_profile_id)),
                "status": o.status,
                "products": lines.get(o.id) or o.items,
                "subtotal": o.subtotal,
                "fee": o.fee,
                "total": o.total,
                "currency": o.currency,
                "payment_method": o.payment_method,
                "delivery": {
                    "mode": o.delivery_mode_code,
                    "governorate": o.governorate_code,
                    "city": o.city,
                    "company": o.delivery_company,
                    "tracking_number": o.tracking_number,
                    "expected_on": o.expected_on,
                },
                "receipt_number": o.receipt_number,
                "dates": {name: getattr(o, name) for name in ORDER_DATES},
                "how_it_went": {
                    "as_pictured": o.as_pictured,
                    "as_pictured_at": o.as_pictured_at,
                    # the store's answer about her shows once both answers show (REV-2)
                    "store_answer_went_well": o.store_went_well if both_shown else None,
                    "shown_at": o.outcome_shown_at,
                },
                "steps": steps.get(o.id, []),
            }
        )
    return out


async def _ratings(ctx: ExportContext) -> list[dict[str, Any]]:
    rows = await ctx.entities(
        "ratings.json",
        select(StoreRating)
        .where(StoreRating.rater_user_id == ctx.user.id)
        .order_by(StoreRating.created_at.desc(), StoreRating.id.desc()),
    )
    stores = await ctx.stores([r.profile_id for r in rows])
    return [
        {
            "store": store_out(stores.get(r.profile_id)),
            # a review as drawn has stars, "comme annoncé" and photos; an older rating has the four
            # marks (the other kind of mark is null)
            "shape": shape_of(r),
            "stars": r.stars,
            "as_described": r.as_described,
            "matches_photos": r.matches_photos,
            "delivery_time": r.delivery_time,
            "communication": r.communication,
            "packaging": r.packaging,
            "comment": r.comment,
            "photos": [
                {"media_id": p.get("media_id"), "state": photo_state(p), "reason": p.get("reason")}
                for p in r.photos or []
            ],
            "useful_count": r.useful_count,
            "status": r.status,
            "store_reply": r.store_reply,
            "rated_at": r.created_at,
        }
        for r in rows
    ]


# ---------- her messages ----------


async def _messages(ctx: ExportContext) -> list[dict[str, Any]]:
    """The conversations she is in (a product question, an order): her own messages."""
    user = ctx.user
    mine = await ctx.entities(
        "messages.json",
        select(ConversationMessage)
        .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
        .where(
            ConversationMessage.author_user_id == user.id,
            ConversationMessage.removed_at.is_(None),
            or_(Conversation.buyer_user_id == user.id, Conversation.store_user_id == user.id),
        )
        .order_by(ConversationMessage.created_at, ConversationMessage.id),
    )
    if not mine:
        return []
    by_conv: dict[uuid.UUID, list] = defaultdict(list)
    for m in mine:
        by_conv[m.conversation_id].append(m)
    convs = {
        c.id: c
        for c in await ctx.s.scalars(select(Conversation).where(Conversation.id.in_(by_conv)))
    }
    stores = await ctx.stores([c.store_profile_id for c in convs.values()])
    products = dict(
        (
            await ctx.s.execute(
                select(Product.id, Product.name).where(
                    Product.id.in_({c.product_id for c in convs.values() if c.product_id})
                )
            )
        ).all()
    )
    orders = dict(
        (
            await ctx.s.execute(
                select(Order.id, Order.reference).where(
                    Order.id.in_({c.order_id for c in convs.values() if c.order_id})
                )
            )
        ).all()
    )
    out = []
    for conv_id, rows in by_conv.items():
        c = convs[conv_id]
        out.append(
            {
                "about": {
                    "kind": c.kind_code,
                    "product": products.get(c.product_id),
                    "order": orders.get(c.order_id),
                },
                "store": store_out(stores.get(c.store_profile_id)),
                "my_side": "buyer" if c.buyer_user_id == user.id else "store",
                "my_messages": [
                    {
                        "text": m.body,
                        "with_photo": m.media_id is not None,
                        "phone_masked": m.masked,
                        "at": m.created_at,
                    }
                    for m in rows
                ],
            }
        )
    out.sort(key=lambda x: x["my_messages"][-1]["at"], reverse=True)
    return out


# ---------- a store owner: the store ----------


async def _store_ids(ctx: ExportContext) -> list[uuid.UUID]:
    """The stores she runs: a verified one (a live ownership) or one born here (its details)."""
    user = ctx.user
    owned = set(
        await ctx.s.scalars(
            select(OwnershipPeriod.profile_id).where(
                OwnershipPeriod.user_id == user.id, OwnershipPeriod.ended_at.is_(None)
            )
        )
    )
    owned |= set(
        await ctx.s.scalars(
            select(StoreDetails.profile_id).where(StoreDetails.owner_user_id == user.id)
        )
    )
    return sorted(owned, key=str)


async def _stores(ctx: ExportContext, store_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    details = {
        d.profile_id: d
        for d in await ctx.s.scalars(
            select(StoreDetails).where(StoreDetails.profile_id.in_(store_ids))
        )
    }
    delivery = {
        d.profile_id: d
        for d in await ctx.s.scalars(
            select(StoreDelivery).where(StoreDelivery.profile_id.in_(store_ids))
        )
    }
    lines = await ctx.stores(store_ids)
    out = []
    for pid in store_ids:
        d, dl, line = details.get(pid), delivery.get(pid), lines.get(pid)
        out.append(
            {
                "store": store_out(line),
                "state": d.status if d else None,
                "tagline": d.tagline if d else None,
                "description": d.description if d else None,
                "hashtags": list(d.hashtags) if d else [],
                "categories": list(d.category_codes) if d else [],
                "shop": {"address": d.shop_address, "hours": d.shop_hours, "maps_url": d.maps_url}
                if d and d.has_shop
                else None,
                "opened_at": d.opened_at if d else None,
                "paused_at": d.paused_at if d else None,
                "closed_at": d.closed_at if d else None,
                "switches": {
                    "show_phone_without_click": d.show_phone_without_click,
                    "public_questions": d.public_questions,
                    "daily_summary": d.daily_summary,
                }
                if d
                else None,
                "delivery": {
                    "ships_from": dl.ships_from_code,
                    "modes": list(dl.mode_codes),
                    "fee_plan": dl.fee_plan_code,
                    "flat_fee": dl.flat_fee,
                    "south_fee": dl.south_fee,
                    "default_delay_days": dl.default_delay_days,
                }
                if dl
                else None,
            }
        )
    return out


async def _products(ctx: ExportContext, store_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    products = await ctx.entities(
        "store_products.json",
        select(Product)
        .where(Product.profile_id.in_(store_ids), Product.removed_at.is_(None))
        .order_by(Product.created_at.desc(), Product.id.desc()),
    )
    if not products:
        return []
    variants: dict[uuid.UUID, list] = defaultdict(list)
    for v in await ctx.s.scalars(
        select(ProductVariant).where(
            ProductVariant.product_id.in_([p.id for p in products]),
            ProductVariant.removed_at.is_(None),
        )
    ):
        variants[v.product_id].append({"options": v.options, "stock": v.stock, "price": v.price})
    stores = await ctx.stores(list({p.profile_id for p in products}))
    return [
        {
            "store": store_out(stores.get(p.profile_id)),
            "name": p.name,
            "description": p.description,
            "category": p.category_code,
            "price": p.price,
            "promo_price": p.promo_price,
            "promo_ends_at": p.promo_ends_at,
            "currency": p.currency,
            "status": p.status,
            "condition": p.condition_code,
            "hashtags": list(p.hashtags),
            "stock": variants.get(p.id, []),
            "created_at": p.created_at,
            "published_at": p.published_at,
        }
        for p in products
    ]


async def _store_orders(ctx: ExportContext, store_ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    """The store's orders without the buyer: no name, number, address, city or account."""
    orders = await ctx.entities(
        "store_orders.json",
        select(Order)
        .where(Order.store_profile_id.in_(store_ids))
        .order_by(Order.created_at.desc(), Order.id.desc()),
    )
    if not orders:
        return []
    lines: dict[uuid.UUID, list] = defaultdict(list)
    for line in await ctx.s.scalars(
        select(OrderLine).where(OrderLine.order_id.in_([o.id for o in orders]))
    ):
        lines[line.order_id].append(
            {
                "product": line.name,
                "options": line.options,
                "unit_price": line.unit_price,
                "quantity": line.quantity,
            }
        )
    stores = await ctx.stores(list({o.store_profile_id for o in orders}))
    return [
        {
            "reference": o.reference,
            "store": store_out(stores.get(o.store_profile_id)),
            "source": o.source,
            "status": o.status,
            "products": lines.get(o.id) or o.items,
            "subtotal": o.subtotal,
            "fee": o.fee,
            "total": o.total,
            "currency": o.currency,
            "payment_method": o.payment_method,
            "delivery_mode": o.delivery_mode_code,
            "governorate": o.governorate_code,
            "dates": {name: getattr(o, name) for name in ORDER_DATES},
        }
        for o in orders
    ]
