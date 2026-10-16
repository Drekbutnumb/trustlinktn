"""The Marché, the reader's side (build map CAT-6, CAT-7, CAT-8): published products of verified,
open stores, search, the product page, saving a product, and the reader's governorate.

Reading needs no account; saving and searching by photo do. Comments: market_comments.py. "Me
prévenir quand il revient": market_alerts.py. Logic lives in app.services.catalogue.{market,
search, product_page}; these routes only translate.

No money passes through the site: a total is price + delivery, what is given to the delivery
person. Sorts are neutral (newest, price): nothing is paid or recommended, and a store's level
plays no part.
"""

import uuid
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import AppSettings, CurrentUser, DbSession, OptionalUser, RedisDep
from app.api.v1.market_schemas import (
    MarketFacetsOut,
    MarketGovernorateIn,
    MarketGovernorateOut,
    MarketPageOut,
    MarketPhotoMatchOut,
    MarketPhotoSearchIn,
    MarketPhotoSearchOut,
    MarketProductOut,
    MarketRecentOut,
    MarketSaveOut,
    MarketSearchOut,
    MarketSearchStoreOut,
    MarketSideOut,
    MarketUnderstoodOut,
)
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.catalogue.cards import (
    GOVERNORATE_PREFERENCE,
    MarketCards,
    money,
    reader_governorate,
)
from app.services.catalogue.facets import category_facets
from app.services.catalogue.market import (
    Filters,
    MarketService,
    Sort,
    delivery_filters,
    pairs_of,
)
from app.services.catalogue.product_page import MarketProductService
from app.services.catalogue.search import MarketSearch
from app.services.catalogue.side import MarketSideService

router = APIRouter(prefix="/api/v1", tags=["market"])

Cursor = Annotated[str | None, Query(max_length=512, description="next_cursor of the last page")]
Limit = Annotated[
    int | None,
    Query(ge=1, le=60, description="items per page (default: the setting market_page_size)"),
]
GovernorateQ = Annotated[
    str | None,
    Query(
        max_length=32,
        description="a governorate code: delivery totals are computed for it (default: the one "
        "kept with PUT /me/market/governorate, else none)",
    ),
]


class MarketFiltersQ:
    """The filters of the list and of the search, as query parameters."""

    def __init__(
        self,
        category: Annotated[str | None, Query(max_length=32)] = None,
        type: Annotated[str | None, Query(max_length=32, description="a product type")] = None,
        condition: Annotated[str | None, Query(max_length=32)] = None,
        price_min: Annotated[Decimal | None, Query(ge=0, max_digits=10, decimal_places=3)] = None,
        price_max: Annotated[Decimal | None, Query(ge=0, max_digits=10, decimal_places=3)] = None,
        size: Annotated[
            str | None, Query(max_length=32, description="a size code, in stock")
        ] = None,
        colour: Annotated[
            str | None, Query(max_length=32, description="a colour code, in stock")
        ] = None,
        in_stock: bool = False,
        store: Annotated[uuid.UUID | None, Query(description="a store's profile id")] = None,
        store_type: Annotated[str | None, Query(max_length=32)] = None,
        hashtag: Annotated[
            str | None, Query(max_length=60, description="a hashtag: any spelling of it")
        ] = None,
        option: Annotated[
            list[str] | None,
            Query(
                description="an option of the stock grid in stock, `axis:value` "
                "(`storage:128`, GET /market/facets); repeat for more"
            ),
        ] = None,
        fact: Annotated[
            list[str] | None,
            Query(
                description="a line of the product sheet, `field:value` (`brand:Samsung`, any "
                "case; GET /market/facets); repeat for more"
            ),
        ] = None,
        delivers: Annotated[
            bool,
            Query(description='"livré chez moi": only what the store delivers to the governorate'),
        ] = False,
        fast: Annotated[
            bool,
            Query(
                description='"livraison en 48 h": delivered to the governorate within '
                "`market_fast_delivery_days`"
            ),
        ] = False,
    ):
        self.filters = Filters(
            category=category,
            type_code=type,
            condition=condition,
            price_min=price_min,
            price_max=price_max,
            size=size,
            colour=colour,
            in_stock=in_stock,
            store=store,
            store_type=store_type,
            hashtag=hashtag,
            options=pairs_of(option, "option"),
            facts=pairs_of(fact, "sheet"),
        )
        self.delivers = delivers
        self.fast = fast

    async def resolved(self, session, viewer: User | None, governorate: str | None) -> Filters:
        """The filters, with the delivery ones for the reader's governorate (`422
        governorate_required` without one)."""
        if not (self.delivers or self.fast):
            return self.filters
        gov = await reader_governorate(session, viewer, governorate)
        return await delivery_filters(
            session, self.filters, gov, delivers=self.delivers, fast=self.fast
        )


def _rate_key(viewer: User | None, request: Request) -> str:
    """Whose searches are counted: the reader's id, or (signed out) a keyed hash of the address."""
    if viewer is not None:
        return f"u:{viewer.id}"
    host = request.client.host if request.client else "unknown"
    return f"ip:{get_crypto().hmac('ip', host).hex()[:32]}"


def _market(request: Request, session, settings, viewer: User | None, redis) -> MarketService:
    return MarketService(
        session,
        viewer,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    )


# ---------- the list ----------


@router.get("/market/products", response_model=MarketPageOut, summary="The Marché: products to buy")
async def list_market_products(
    request: Request,
    session: DbSession,
    settings: AppSettings,
    viewer: OptionalUser,
    redis: RedisDep,
    f: Annotated[MarketFiltersQ, Depends()],
    sort: Sort = "newest",
    governorate: GovernorateQ = None,
    cursor: Cursor = None,
    limit: Limit = None,
) -> MarketPageOut:
    """Public, no sign-in. Published products of verified stores that are open, newest first or by
    price (`sort`: `newest`, `price_asc`, `price_desc`: nothing is paid, boosted or recommended).
    `sort=followed` is "Suivies": only the products of the stores you follow, newest first (a
    filter, not a rank; needs sign-in). Each card has `terms` (preparation delay, free delivery,
    exchange, the store's own delivery and pick-up for it) and `excerpt` (the description's first
    characters, cut at a word). Filters: `category`, `type`, `condition`, `price_min`,
    `price_max` (the price now, the promotion price while it lasts), `size` and `colour` (in stock
    in that size / colour; both = one cell with both), `in_stock`, `store` (a profile id),
    `store_type`, `hashtag` (any spelling: "kattan" and "lin" are the same one), `option`
    (`storage:128`: in stock in it) and `fact` (`brand:Samsung`: a line of the sheet, any case;
    both from `GET /market/facets`). A page ends with `next_cursor` ("Voir plus"), never endless.

    With a governorate (`governorate`, else the reader's saved one, `PUT /me/market/governorate`)
    each card carries what delivery there costs and the total given to the delivery person;
    without one, `delivery` is null. A product the store does not deliver there says so and is
    still listed, unless `delivers` ("livré chez moi": only what is delivered there) or `fast`
    ("livraison en 48 h": delivered there within `market_fast_delivery_days`) is asked. Each card
    also carries `as_pictured` ("reçu comme sur la photo", from `market_as_pictured_min_answers`
    shown answers), `originals` (its photos are originals the store registered) and
    `first_words` (the first comment of someone who ordered it and received it).

    Errors: `401` (`sort=followed` without signing in), `422 unknown_governorate`,
    `governorate_required` (`delivers` / `fast` without a governorate), `invalid_filter`,
    `unknown_option`, `unknown_field`, `invalid_cursor`."""
    market = _market(request, session, settings, viewer, redis)
    filters = await f.resolved(session, viewer, governorate)
    cards, next_cursor, _ = await market.listing(
        filters, sort=sort, cursor=cursor, limit=limit, governorate=governorate
    )
    return MarketPageOut(items=cards, next_cursor=next_cursor)


@router.get("/market/recent", response_model=MarketRecentOut, summary="Arrivés récemment")
async def list_market_recent(
    request: Request,
    session: DbSession,
    settings: AppSettings,
    viewer: OptionalUser,
    redis: RedisDep,
    governorate: GovernorateQ = None,
) -> MarketRecentOut:
    """Public. The newest products (`market_recent_count`), by date: never by rank.

    Errors: `422 unknown_governorate`."""
    cards, _ = await _market(request, session, settings, viewer, redis).recent(governorate)
    return MarketRecentOut(items=cards)


@router.get(
    "/market/facets", response_model=MarketFacetsOut, summary="The filter rows of a category"
)
async def get_market_facets(
    session: DbSession,
    category: Annotated[str | None, Query(max_length=32, description="a category code")] = None,
) -> MarketFacetsOut:
    """Public. What the filter panel can offer for a category, from what is on sale now:
    `options` (the list options of the stock grid, "Stockage", with the values some product has in
    stock; filter with `option=<code>:<value>`) and `facts` (the sheet lines of the setting
    `market_filter_fields` that belong to the category, "Marque", "Matière", with the values stores
    wrote, the most common ones in alphabetical order; filter with `fact=<code>:<value>`). Colours
    and sizes have their own filters. Without a category: empty lists."""
    return await category_facets(session, category)


# ---------- search ----------


@router.get("/market/search", response_model=MarketSearchOut, summary="Search the Marché")
async def search_market(
    request: Request,
    session: DbSession,
    settings: AppSettings,
    viewer: OptionalUser,
    redis: RedisDep,
    f: Annotated[MarketFiltersQ, Depends()],
    q: Annotated[str, Query(min_length=1, max_length=300)],
    sort: Sort = "newest",
    governorate: GovernorateQ = None,
    cursor: Cursor = None,
    limit: Limit = None,
    typeahead: Annotated[
        bool,
        Query(description='the answers while typing: not logged for the stores\' "La demande"'),
    ] = False,
) -> MarketSearchOut:
    """Public. Words become filters: "moins de 100", "< 100", "taht 100" (a price), "taille M",
    "pointure 42", "xl" (a size), a colour or a category in French, Arabic, English, Derja or
    Arabizi ("a7mar", "أحمر"). Every other word finds the products that carry it as a hashtag
    (any spelling: "kattan", "كتان" and "lin" are one hashtag; "lin" never finds "Maison Lina"),
    or have it in their name or description; a product must match every word. `understood` says
    what was read (shown as removable chips). `stores`: the stores that carry the word as one of
    their own shop hashtags. The filters of the list (`category`, `colour`...) can be added; they
    win over what the words say. Newest first (or by price): nothing is ranked.

    A phone number is never searched: `422 phone_number_not_allowed` (a number is checked with
    Vérifier, signed in). At most `search_per_minute` searches a minute per reader. The first page
    of a search is logged for the stores' "La demande" (the words, how many products it found, the
    category and the governorate; never an account, a device or an address), except the answers
    while typing (`typeahead`).

    Errors: `422 unknown_governorate`, `governorate_required`, `invalid_filter`,
    `unknown_option`, `unknown_field`, `invalid_cursor`, `phone_number_not_allowed`;
    `429 rate_limited`."""
    filters = await f.resolved(session, viewer, governorate)
    found = await MarketSearch(
        session,
        viewer,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    ).search(
        q,
        filters,
        sort=sort,
        cursor=cursor,
        limit=limit,
        governorate=governorate,
        rate_key=_rate_key(viewer, request),
        typeahead=typeahead,
    )
    await session.commit()  # the first page of the search is logged (words only, never who)
    u = found.understood
    return MarketSearchOut(
        understood=MarketUnderstoodOut(
            price_max=money(u.price_max),
            price_min=money(u.price_min),
            size=u.size,
            colour=u.colour,
            category=u.category,
            hashtags=u.hashtags,
            words=u.words,
        ),
        products=MarketPageOut(items=found.cards, next_cursor=found.next_cursor),
        stores=[MarketSearchStoreOut(**s) for s in found.stores],
    )


@router.post("/market/search/photo", response_model=MarketPhotoSearchOut, summary="Search by photo")
async def search_market_by_photo(
    body: MarketPhotoSearchIn,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    user: CurrentUser,
    redis: RedisDep,
    governorate: GovernorateQ = None,
) -> MarketPhotoSearchOut:
    """Signed-in, active member. Finds the products whose photos match a picture you uploaded
    (`createMediaUpload`, `completeMediaUpload`) in the image index: the same file (`identical`) or
    the same photo resized or recompressed (`same_photo`), best match first. Your picture is never
    added to the index or attached to anything. A fact about photos, not about the store.

    Errors: `404 media_not_found`, `422 not_a_picture`, `unknown_governorate`;
    `429 rate_limited`."""
    found = await MarketSearch(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    ).by_photo(user, body.media_id, governorate, rate_key=_rate_key(user, request))
    return MarketPhotoSearchOut(
        items=[MarketPhotoMatchOut(match=kind, product=card) for kind, card in found]
    )


# ---------- the product page ----------


def _page(request: Request, session, settings, viewer, redis) -> MarketProductService:
    return MarketProductService(
        session,
        viewer,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    )


@router.get("/market/products/{product_id}", response_model=MarketProductOut, summary="A product")
async def get_market_product(
    product_id: uuid.UUID,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    viewer: OptionalUser,
    redis: RedisDep,
    governorate: GovernorateQ = None,
) -> MarketProductOut:
    """Public. One product: all its photos (with where else the same photo was seen, when it was),
    the sheet, the options with what is in stock (`low_stock`: "plus que 2"; never the exact
    stock), the price history and the promotion, what delivery to the reader's governorate costs
    and the total given to the delivery person (no money passes through the site), the store (its
    page, how it was verified, its evidence tier, its numbers), the number of comments and six
    other products of the store. `terms`: the preparation delay, free delivery, exchange (and its
    days) and whether the store's own delivery and pick-up apply to this product. `as_pictured`
    ("reçu comme sur la photo"): the shown answers of the buyers who received it, from
    `market_as_pictured_min_answers` answers (`available` false and no numbers before).
    `buyer_photos` ("Les acheteurs"): photos of buyers' reviews a moderator checked, with the
    reviewer's nickname, the day she received it and her "comme annoncé ?". Comments:
    `GET /market/products/{id}/comments`.

    Errors: `404 product_not_found` (a draft, a paused or removed product, a store that is not
    open), `422 unknown_governorate`."""
    return await _page(request, session, settings, viewer, redis).get(product_id, governorate)


@router.put(
    "/market/products/{product_id}/save", response_model=MarketSaveOut, summary="Save a product"
)
async def save_market_product(
    product_id: uuid.UUID,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    user: CurrentUser,
    redis: RedisDep,
) -> MarketSaveOut:
    """Signed-in, active member. Saves the product to your own list (nothing public). Idempotent.

    Errors: `404 product_not_found`, `429 rate_limited`."""
    out = await _page(request, session, settings, user, redis).save(user, product_id, True)
    await session.commit()
    return out


@router.delete(
    "/market/products/{product_id}/save",
    response_model=MarketSaveOut,
    summary="Unsave a product",
)
async def unsave_market_product(
    product_id: uuid.UUID,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    user: CurrentUser,
    redis: RedisDep,
) -> MarketSaveOut:
    """Signed-in, active member. Takes the product off your list. Idempotent.

    Errors: `404 product_not_found`."""
    out = await _page(request, session, settings, user, redis).save(user, product_id, False)
    await session.commit()
    return out


# ---------- the right column ----------


@router.get("/me/market/side", response_model=MarketSideOut, summary="The Marché's right column")
async def get_my_market_side(
    request: Request, session: DbSession, settings: AppSettings, user: CurrentUser, redis: RedisDep
) -> MarketSideOut:
    """Signed-in. For you alone: your last product questions (`questions`: the product, when you
    asked, whether the store answered) and the last distinct products you opened (`recent`: cards,
    newest first). Only products the Marché shows now; the products come from your own views, which
    no store can read by person."""
    cards = MarketCards(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    )
    return await MarketSideService(session, user, cards).get()


# ---------- the reader's governorate ----------


@router.get(
    "/me/market/governorate",
    response_model=MarketGovernorateOut,
    summary="My governorate on the Marché",
)
async def get_my_market_governorate(user: CurrentUser, session: DbSession) -> MarketGovernorateOut:
    """Signed-in. The governorate the Marché computes your delivery totals for; null = none."""
    return MarketGovernorateOut(code=await reader_governorate(session, user))


@router.put(
    "/me/market/governorate",
    response_model=MarketGovernorateOut,
    summary="Choose my governorate on the Marché",
)
async def set_my_market_governorate(
    body: MarketGovernorateIn, user: CurrentUser, session: DbSession
) -> MarketGovernorateOut:
    """Signed-in. "Livré à Sfax": kept on your account, so every card shows the delivery to it.
    Errors: `422 unknown_governorate`."""
    code = await reader_governorate(session, None, body.code)
    user.preferences = {**(user.preferences or {}), GOVERNORATE_PREFERENCE: code}
    await session.commit()
    return MarketGovernorateOut(code=code)


@router.delete(
    "/me/market/governorate",
    response_model=MarketGovernorateOut,
    summary="Forget my governorate on the Marché",
)
async def clear_my_market_governorate(
    user: CurrentUser, session: DbSession
) -> MarketGovernorateOut:
    """Signed-in. No governorate any more: the cards carry no delivery totals."""
    prefs = dict(user.preferences or {})
    prefs.pop(GOVERNORATE_PREFERENCE, None)
    user.preferences = prefs
    await session.commit()
    return MarketGovernorateOut(code=None)
