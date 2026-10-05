"""A Marché to talk in (section 7b, part A): an open verified store with a product, buyers, a Marché
order at that store, ready photos for messages, and small helpers to open a conversation, write in
it and read it through the API. People and stores are invented."""

import uuid
from dataclasses import dataclass

from app.models.catalogue import Product
from app.models.commerce import Order
from app.models.community import Media
from app.models.system import Setting
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store
from tests.db.store_order_factory import make_market_order

__all__ = [
    "API",
    "M",
    "Talk",
    "code",
    "make_talk",
    "message_photo",
    "open_conversation",
    "order_of",
    "read_conversation",
    "say",
    "set_settings",
]

M = {"colour": "beige", "size_clothes": "m"}


@dataclass
class Talk:
    shop: Shop
    product: Product
    headers: dict  # the buyer, Amira
    user_id: uuid.UUID


async def set_settings(session, **values) -> None:
    for key, value in values.items():
        await session.merge(Setting(key=key, value=value))
    await session.commit()


async def make_talk(session, signup, verified_stores) -> Talk:
    """An open store (Chic Store) with a robe in stock, and a buyer (Amira). The messages-per-minute
    limit is out of the way (it has its own test)."""
    await set_settings(session, messages_per_minute=1000)
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    product = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        stock={("beige", "m"): 10, ("beige", "l"): 10},
        name="Robe lin beige",
    )
    headers, user_id = await buyer(session, signup)
    return Talk(shop, product, headers, user_id)


async def order_of(session, talk: Talk, *steps: str, **kw) -> Order:
    """A Marché order of the buyer at the store, moved through `steps`."""
    return await make_market_order(
        session,
        store_profile_id=talk.shop.profile.id,
        store_user_id=talk.shop.user_id,
        buyer_user_id=talk.user_id,
        lines=[(talk.product, M, 1)],
        steps=steps,
        **kw,
    )


async def message_photo(session, user_id: uuid.UUID, **fields) -> Media:
    """A ready photo uploaded by the user, attached nowhere (what `POST /media/uploads` + complete
    leave behind)."""
    media = Media(
        uploader_user_id=user_id,
        storage_key=f"media/{uuid.uuid4()}.jpg",
        thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
        mime="image/jpeg",
        size_bytes=1000,
        width=800,
        height=1000,
        status="ready",
        **fields,
    )
    session.add(media)
    await session.commit()
    return media


async def open_conversation(api, headers, *, expect: int = 201, **body) -> dict:
    """POST /me/conversations with a product_id or an order_id (and maybe a first message)."""
    r = await api.post(f"{API}/me/conversations", json=body, headers=headers)
    assert r.status_code == expect, r.text
    return r.json()


async def say(api, headers, conversation_id, body: str | None = None, media_id=None, expect=201):
    """POST a message; returns the response (the item when it went through)."""
    payload = {
        k: v for k, v in (("body", body), ("media_id", str(media_id) if media_id else None)) if v
    }
    r = await api.post(
        f"{API}/me/conversations/{conversation_id}/messages", json=payload, headers=headers
    )
    assert r.status_code == expect, r.text
    return r


async def read_conversation(api, headers, conversation_id, **params) -> dict:
    r = await api.get(f"{API}/me/conversations/{conversation_id}", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()
