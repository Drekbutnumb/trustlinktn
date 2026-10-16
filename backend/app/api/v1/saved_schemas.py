"""Shapes of the saved page (build map 8c, SAV-1 and SAV-2): the member's saved things, what changed
on each since, their lists. Everything here is private to the member.

Names start with `SavedItem` / `SavedList` / `SavedSeen` so no other module meets them.
An item is one of five kinds (`type`), told apart by that field: the card of the thing is `item`
(the Marché card, the post card, the public dispute card, the store line, the saved search), and
`changes` says what happened to it as facts (never "a good deal", never a verdict).
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.community_schemas import PostCardOut
from app.api.v1.market_card_schemas import MarketCardOut
from app.api.v1.public_disputes import DisputeCardOut

# ---------- changes (SAV-2): facts since the member saved or last looked ----------


class SavedItemProductChangesOut(BaseModel):
    """A saved product: the price now against the price when it was saved, and its stock."""

    price_now: Decimal | None = Field(
        description="what it costs now (the promotion price while it lasts); null once it is "
        "no longer on sale"
    )
    price_at_save: Decimal | None = Field(
        description="the price shown when it was saved; null for a save from before this page"
    )
    dropped_by: Decimal | None = Field(
        description="price_at_save minus price_now, only when the price is lower; else null"
    )
    back_in_stock: bool = Field(
        description="it came back in stock since the last look (since it was saved, if you never "
        "looked) and is in stock now"
    )
    sold_out: bool = Field(description="nothing is in stock now")
    low_stock: bool = Field(description='the last few ("plus que 2"; never the exact stock)')
    off_sale: bool = Field(description="no longer on the Marché (paused, removed, store closed)")


class SavedItemPostChangesOut(BaseModel):
    new_comments: int = Field(description="visible comments by others since the last look")


class SavedItemStateChangeOut(BaseModel):
    """A public dispute moved from one public state to another (they describe the evidence)."""

    model_config = ConfigDict(populate_by_name=True)

    from_: Literal["unverified", "final_review", "verified"] | None = Field(
        alias="from", description="null: it was not public yet when you started to follow it"
    )
    to: Literal["unverified", "final_review", "verified"]


class SavedItemDisputeChangesOut(BaseModel):
    state_changed: SavedItemStateChangeOut | None = Field(
        description="its public state now against the one at your last look (or when you "
        "followed it); null when it did not change"
    )
    new_turns: int = Field(description="entries of either side since the last look")
    outcome_set: bool = Field(description="an outcome was recorded since the last look")


class SavedItemStoreChangesOut(BaseModel):
    new_products: int = Field(description="products put online since the last look")
    new_posts: int = Field(description="posts the store made since the last look")


class SavedItemSearchChangesOut(BaseModel):
    new_results: int = Field(description="products published since the last look that match it")


# ---------- the items ----------


class SavedLineStoreOut(BaseModel):
    """A followed store: a public line (never its owner)."""

    profile_id: uuid.UUID
    name: str
    slug: str | None = Field(description="the store page: /stores/<slug>")
    verification_kind: Literal["social", "native"] | None = Field(
        description="how it is verified now; null when it is not verified any more"
    )


class SavedLineSearchOut(BaseModel):
    """A saved Marché search."""

    id: uuid.UUID
    name: str | None
    query: dict[str, Any] = Field(
        description="{q, category, governorate, price_min, price_max, sort}"
    )
    last_count: int = Field(description="results when it was last counted")


class _SavedItemBase(BaseModel):
    key: str = Field(
        description='"<type>:<id>"; the id of a dispute is its case number (TL-2026-0143)'
    )
    saved_at: datetime
    list_id: uuid.UUID | None = Field(description="the list it is in; null: no list")
    note: str | None = Field(description="the member's private note")
    unseen: bool = Field(description="something changed since the last look")
    available: bool = Field(
        description="false: it is no longer shown (a product off sale, a hidden post, a dispute "
        "that left the public list); `item` is null and it can only be taken off the list"
    )


class SavedItemProductOut(_SavedItemBase):
    type: Literal["product"]
    item: MarketCardOut | None
    changes: SavedItemProductChangesOut
    alert_price: bool = Field(description='"Me prévenir si le prix baisse" is on')


class SavedItemPostOut(_SavedItemBase):
    type: Literal["post"]
    item: PostCardOut | None
    changes: SavedItemPostChangesOut


class SavedItemDisputeOut(_SavedItemBase):
    type: Literal["dispute"]
    item: DisputeCardOut | None
    changes: SavedItemDisputeChangesOut


class SavedItemStoreOut(_SavedItemBase):
    type: Literal["store"]
    item: SavedLineStoreOut | None
    changes: SavedItemStoreChangesOut


class SavedItemSearchOut(_SavedItemBase):
    type: Literal["search"]
    item: SavedLineSearchOut | None
    changes: SavedItemSearchChangesOut
    alert_new: bool = Field(
        description='"alerte nouveautés" is on (`PATCH /me/saved/searches/{id}` switches it)'
    )


SavedItemAnyOut = Annotated[
    SavedItemProductOut
    | SavedItemPostOut
    | SavedItemDisputeOut
    | SavedItemStoreOut
    | SavedItemSearchOut,
    Field(discriminator="type"),
]


class SavedItemCountsOut(BaseModel):
    """Over everything the member saved, whatever the filters of the page."""

    all: int
    product: int
    post: int
    dispute: int
    store: int
    search: int
    unseen: int = Field(description='the strip "Depuis votre dernière visite"')


class SavedListOut(BaseModel):
    id: uuid.UUID
    name: str
    sort: int
    count: int = Field(description="saved things in it")


class SavedItemsOut(BaseModel):
    """Newest saved first. Pass next_cursor back as ?cursor= for more; null = no more."""

    items: list[SavedItemAnyOut]
    next_cursor: str | None
    counts: SavedItemCountsOut
    lists: list[SavedListOut]


# ---------- writing ----------


class SavedItemIn(BaseModel):
    """Send only what to change. `list_id: null` takes the item out of its list; `note: ""` clears
    the note."""

    note: str | None = Field(default=None, max_length=200)
    list_id: uuid.UUID | None = None
    alert_price: bool | None = Field(
        default=None, description="products only: tell me when the price drops (SAV-3)"
    )


class SavedItemRemovedOut(BaseModel):
    key: str
    saved: bool = False


class SavedGoneRemovedOut(BaseModel):
    removed: int = Field(
        description="how many saved products were taken off (the ones no longer for sale)"
    )


class SavedListsOut(BaseModel):
    lists: list[SavedListOut]
    max: int = Field(description="how many lists a member can keep (saved_lists_max)")


class SavedListIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)


class SavedListPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    sort: int | None = Field(default=None, ge=0, le=1000, description="its place among the lists")


class SavedListRemovedOut(BaseModel):
    id: uuid.UUID
    released: int = Field(description="items that went back to no list")


class SavedSeenIn(BaseModel):
    keys: list[str] | None = Field(
        default=None,
        max_length=500,
        description='item keys ("product:<id>"); empty or missing = everything',
    )


class SavedSeenOut(BaseModel):
    seen_at: datetime
    marked: int = Field(description="items marked as seen")
    unseen: int = Field(description="items still unseen")
