"""The public store page (build map section 8a, SPG-1…6): one page per verified store, readable
without an account, by the store's short name (`/stores/<slug>` on the site).

- `GET /public/stores/{slug}`          the whole page (the owner's view is the same page);
- `GET /public/stores/{slug}/products` its products: search inside the store, categories, sorts,
  a timeline;
- `GET /public/stores/{slug}/reviews`  reviews of verified purchases and "how it went";
- `GET /public/stores/{slug}/disputes` its public disputes (masked, section 2's cards);
- `GET /public/stores/by-profile/{id}` the short name of a store known by its profile id;
- `POST /public/stores/{slug}/business-phone` "Afficher le numéro": its business number, logged;
- `PATCH /me/store/page`               the owner's pins, blocks and look;
- `GET /me/store/post-targets`         where the store may share its products from its page.

The follow button keeps its route (`PUT /stores/{profile_id}/follow`, now with
`notify_products`) and the store's posts keep theirs (`GET /stores/{profile_id}/posts`, with the
owner's numbers): both in community_feed.py. Shapes: store_page_schemas.py. Logic:
app/services/store_page/.

Hard rules: no sign-in to read; the facts record is kept by TrustLinkTN (nothing here lets a store
edit, hide or curate it, and no field carries the trust score); only public disputes, masked; "vous
et cette boutique" is the reader's own and private; facts only, never a label.
"""

import uuid
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Request

from app.api.deps import AppSettings, CurrentUser, DbSession, OptionalUser, RedisDep
from app.api.v1.community_schemas import get_presenter
from app.api.v1.public_disputes import CURSOR, DisputePageOut
from app.api.v1.review_schemas import ReviewFilterQ, ReviewSortQ
from app.api.v1.store_page_schemas import (
    BusinessPhoneShownOut,
    PostTargetsOut,
    PublicStorePageOut,
    ReviewsPageOut,
    StorePagePatchIn,
    StoreProductsOut,
    StoreSlugOut,
)
from app.models.users import User
from app.services.community.present import Presenter
from app.services.store_analysis.views import Viewer
from app.services.store_page.catalogue import StoreCatalogue
from app.services.store_page.common import find_page_store, find_public_store, profile_ids_of
from app.services.store_page.disputes import store_disputes
from app.services.store_page.owner import OwnerPage
from app.services.store_page.page import StorePageService
from app.services.store_page.phone import show_business_phone
from app.services.store_page.reviews import reviews_page

router = APIRouter(prefix="/api/v1", tags=["store page"])
Pres = Annotated[Presenter, Depends(get_presenter)]  # short-lived picture links

SLUG = Path(
    min_length=1, max_length=80, description="the store's short name", examples=["chic-store"]
)
Limit = Annotated[int | None, Query(ge=1, le=60, description="items per page")]
GovernorateQ = Annotated[
    str | None,
    Query(
        max_length=32,
        description="a governorate code: delivery totals on the cards are computed for it "
        "(default: the one the reader kept, else none)",
    ),
]


def _page_service(
    request: Request, session, settings, viewer: User | None, redis
) -> StorePageService:
    return StorePageService(
        session,
        viewer,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    )


# ---------- anyone ----------


# Before `/public/stores/{slug}`: "by-profile" is a route, not a short name.
@router.get(
    "/public/stores/by-profile/{profile_id}",
    response_model=StoreSlugOut,
    summary="The short name of a store, by its profile id",
)
async def get_store_slug(
    profile_id: uuid.UUID,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    redis: RedisDep,
    viewer: OptionalUser,
) -> StoreSlugOut:
    """Anyone, no sign-in. For links that only know the profile id (a dispute, a card, a post, a
    store report): where the store's page is. Same rule as the page. A page elsewhere that the
    store's owner verified and linked to her store (e.g. the Instagram of a store born here)
    answers with that store, `linked: true`.

    Errors: `404 store_not_found` (not verified, closed, not open yet, or no short name)."""
    return await _page_service(request, session, settings, viewer, redis).slug_of(profile_id)


@router.get("/public/stores/{slug}", response_model=PublicStorePageOut, summary="A store's page")
async def get_public_store_page(
    request: Request,
    session: DbSession,
    settings: AppSettings,
    redis: RedisDep,
    viewer: OptionalUser,
    slug: str = SLUG,
    governorate: GovernorateQ = None,
) -> PublicStorePageOut:
    """Anyone, no sign-in (a token makes `viewer` richer: whether you follow it, "me prévenir des
    nouveaux produits", whether it is your store, and "Vous et cette boutique": your own orders and
    disputes with it, private). Who the store is and how it was verified (`social`: "Vérifiée", a
    code on its page elsewhere; `native`: "Vérifiée sur TrustLinkTN", a store born here), its look,
    the real shop with hours (`open_now`), returns, delivery by governorate, the counts (the
    followers' number only), its **facts record** (kept by TrustLinkTN: the store can neither edit
    nor hide it, and it carries no trust score) and the Vitrine (`showcase`: pinned, new, most
    ordered, latest posts, in the store's block order) and "Quand elle répond" (`reply_week`: the
    reply time day by day, null under the minimum of answers). A paused store is shown with its
    `status` and its products (no new order); a closed one with its `status`, its facts, reviews and
    disputes, no shop and no products. `business_phone` carries the store's business number only
    when it switched "show the number without a click" on. The owner's view is this page with
    `viewer.is_owner`. A store still in preparation has no page for anyone but its signed-in owner,
    who gets it as a preview (`viewer.preview: true`; nothing is recorded, nobody can follow or
    order).

    Errors: `404 store_not_found` (not verified, or not open yet and not yours), `422
    unknown_governorate`."""
    return await _page_service(request, session, settings, viewer, redis).by_slug(slug, governorate)


@router.get(
    "/public/stores/{slug}/products",
    response_model=StoreProductsOut,
    summary="A store's products",
)
async def list_store_products(
    request: Request,
    session: DbSession,
    settings: AppSettings,
    redis: RedisDep,
    viewer: OptionalUser,
    slug: str = SLUG,
    q: Annotated[
        str | None,
        Query(
            max_length=200,
            description="search inside the store: every word must be in the name or the "
            "description, or be one of the product's hashtags (any spelling)",
        ),
    ] = None,
    category: Annotated[str | None, Query(max_length=32)] = None,
    sort: Literal["new", "price_asc", "price_desc", "most_ordered"] = "new",
    group: Annotated[
        Literal["month"] | None,
        Query(description="month: `groups` carries the timeline (products by month)"),
    ] = None,
    price_min: Annotated[Decimal | None, Query(ge=0, max_digits=10, decimal_places=3)] = None,
    price_max: Annotated[Decimal | None, Query(ge=0, max_digits=10, decimal_places=3)] = None,
    in_stock: bool = False,
    hashtag: Annotated[
        str | None, Query(max_length=60, description="a hashtag of the store: any spelling")
    ] = None,
    governorate: GovernorateQ = None,
    cursor: Annotated[
        str | None, Query(max_length=512, description="next_cursor of the last page")
    ] = None,
    limit: Limit = None,
) -> StoreProductsOut:
    """Anyone, no sign-in. The store's products the Marché shows (published, the store verified
    and open or paused; none once it is closed), as Marché cards. Sorts are neutral: `new`,
    `price_asc`, `price_desc`, or `most_ordered` (how many orders the store took: a count, nothing
    is paid).
    `categories` counts the store's categories among what the search finds; `groups` (with
    `group=month`) is the timeline: how many products went online each month. The signed-in owner
    of a store still in preparation gets her own published products (the preview of the page).

    Errors: `404 store_not_found`, `422 invalid_cursor`, `unknown_governorate`, `invalid_sort`."""
    store = await find_page_store(session, viewer, slug=slug)
    catalogue = StoreCatalogue(
        session,
        viewer,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
        preview_profile_id=store.id if store.preview else None,
    )
    return await catalogue.listing(
        store.id,
        q=q,
        category=category,
        sort=sort,
        group=group,
        cursor=cursor,
        limit=limit,
        governorate=governorate,
        price_min=price_min,
        price_max=price_max,
        in_stock=in_stock,
        hashtag=hashtag,
    )


@router.get(
    "/public/stores/{slug}/reviews",
    response_model=ReviewsPageOut,
    summary="A store's reviews",
)
async def list_store_reviews(
    session: DbSession,
    viewer: OptionalUser,
    pres: Pres,
    slug: str = SLUG,
    cursor: Annotated[str | None, Query(max_length=200, description="next_cursor")] = None,
    limit: Limit = None,
    filter_: ReviewFilterQ = "all",
    sort: ReviewSortQ = "newest",
) -> ReviewsPageOut:
    """Anyone, no sign-in. Reviews of verified purchases only (an order of the store, or a receipt
    a moderator checked), with the store's single answer (it can never delete a review).
    `filter` narrows the list: `all`, `photos` (a photo a moderator checked) or `not_as_described`
    (the buyer said "pas comme annoncé"); `sort` is `newest` (default) or `useful` ("Les plus
    utiles": "utile" votes, then newest). `next_cursor` belongs to the sort it came from.
    `summary`: "comme sur la photo" and how it went (counts of finished orders whose answers are
    shown), the ratings' average, spread and "comme annoncé" answers, and `counts`: how many
    reviews each filter holds, whatever filter is on. Each review shows its author's nickname,
    its `shape` (a review as drawn: stars, comme annoncé, text, photos; or the older four marks,
    `criteria`) and the reviewed `product` (the first line of its order, when the Marché still
    shows it). Photos are the checked ones only; signed in, `viewer_useful` says whether the
    reader marked a review useful (`PUT /reviews/{id}/useful`). "Utile" only orders the list: it
    never touches a tier, a fact or a rating.

    Errors: `404 store_not_found`, `422 invalid_cursor`, `invalid_input` (an unknown filter or
    sort)."""
    store = await find_public_store(session, slug=slug)
    return await reviews_page(
        session,
        await profile_ids_of(session, store.profile),
        cursor=cursor,
        limit=limit,
        viewer=viewer,
        presenter=pres,
        filter_name=filter_,
        sort=sort,
    )


@router.get(
    "/public/stores/{slug}/disputes",
    response_model=DisputePageOut,
    summary="A store's public disputes",
)
async def list_store_page_disputes(
    session: DbSession,
    slug: str = SLUG,
    cursor: str | None = CURSOR,
    limit: Annotated[int | None, Query(ge=1, le=50)] = None,
) -> DisputePageOut:
    """Anyone, no sign-in. The public disputes about the store (also under its earlier names), the
    newest activity first: section 2's masked cards, nothing else. The buyer is "Acheteur", texts
    and proofs are masked; people, buyers, delivery agents and seller-to-buyer claims are never
    here. A profile id in place of the short name is also accepted
    (`GET /public/stores/{profile_id}/disputes` of the public disputes).

    Errors: `404 store_not_found` (a short name), `404 not_found` (a profile id), `422
    invalid_cursor`."""
    try:
        profile_id = uuid.UUID(slug)
    except ValueError:
        profile_id = (await find_public_store(session, slug=slug)).id
    return DisputePageOut.model_validate(
        await store_disputes(session, profile_id, cursor=cursor, limit=limit)
    )


@router.post(
    "/public/stores/{slug}/business-phone",
    response_model=BusinessPhoneShownOut,
    summary="Show a store's business number",
)
async def post_store_business_phone(
    request: Request,
    session: DbSession,
    redis: RedisDep,
    viewer: OptionalUser,
    slug: str = SLUG,
) -> BusinessPhoneShownOut:
    """Public, no sign-in (a token or the `X-Device-Key` header says who asks). "Afficher le
    numéro": the store's own SMS-confirmed business number, the one it chose to show, as
    `"+216 22 123 456"`. Never a person's phone: a store with no business number has none to show.
    Every display is logged (the account when signed in, else a hash of the device) and one reader
    may ask `business_phone_views_per_hour` times an hour (10).

    Errors: `404 store_not_found` (no page), `404 no_business_phone` (the store has none to
    show), `429 rate_limited` (`retry_after_seconds`)."""
    who = Viewer(
        user=viewer,
        device_key=request.headers.get("x-device-key"),
        ip=request.client.host if request.client else "unknown",
        user_agent=request.headers.get("user-agent", ""),
    )
    phone = await show_business_phone(session, redis, who, slug)
    await session.commit()
    return BusinessPhoneShownOut(phone=phone)


# ---------- the owner ----------


@router.patch("/me/store/page", response_model=PublicStorePageOut, summary="Change my store's page")
async def patch_my_store_page(
    body: StorePagePatchIn,
    request: Request,
    user: CurrentUser,
    session: DbSession,
    settings: AppSettings,
    redis: RedisDep,
) -> PublicStorePageOut:
    """The store owner. Saves the fields sent (every change is logged) and answers the page as the
    owner sees it: the layout and the tint (lookup tables), up to `store_page_pins_max` pinned
    products (the store's own published ones, in order), the blocks shown and their order (an empty
    list = the default order), the cover and the logo (finished uploads of the owner). The facts
    record, the reviews and the disputes are not the owner's to change.

    Errors: `404 no_store`, `403 store_not_verified`, `422 unknown_code` (`field`: layout_code,
    tint_code, showcase_blocks), `422 too_many_pins`, `422 pin_invalid`, `422 duplicate_pin`,
    `422 duplicate_block`, `422 media_not_found`, `422 media_flagged` (a phone number is visible
    on the cover or the logo, as on a product photo: mask it, `POST /media/{id}/mask`, or send
    another one)."""
    out = await OwnerPage(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    ).patch(body)
    await session.commit()
    return out


@router.get(
    "/me/store/post-targets",
    response_model=PostTargetsOut,
    summary="Where my store may share products from its page",
)
async def get_my_store_post_targets(
    request: Request, user: CurrentUser, session: DbSession, settings: AppSettings
) -> PostTargetsOut:
    """The store owner. The category communities of the store's categories (the rule of shared
    products: a store shares its products in category communities only, a few a day), each with how
    many it shared there today and how many it still may.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await OwnerPage(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
    ).post_targets()
