"""The buyer profile (build map ACC-1, ACC-2): the public profile by nickname, my own profile, my
record and who looked at it.

A profile is reached by its nickname only: there is no list, no search and no suggestion of people.
The record is private: she reads it, and a store reads it only through her profile inside an order
confirmed with her (watermarked, each display logged, she sees who looked). Logic lives in
`app.services.profiles`; these routes only translate.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.api.deps import CurrentUser, CurrentUserAllowSuspended, DbSession, OptionalUser
from app.api.v1.community_schemas import CommunityOut, Page, PostCardOut, get_presenter
from app.api.v1.profile_schemas import (
    MyProfileIn,
    MyProfileOut,
    ProfileReviewPageOut,
    PublicProfileResponse,
    RecordOut,
    RecordViewPageOut,
)
from app.services.community.present import Presenter
from app.services.profiles.own import OwnProfileService
from app.services.profiles.public import PublicProfileService
from app.services.profiles.record import RecordService

router = APIRouter(prefix="/api/v1", tags=["profiles"])

Nickname = Annotated[
    str, Path(min_length=1, max_length=40, description="her nickname (lowercase, 3-20 characters)")
]
Cursor = Annotated[str | None, Query(max_length=2048, description="next_cursor of the last page")]
Limit = Annotated[int, Query(ge=1, le=50)]
Pres = Annotated[Presenter, Depends(get_presenter)]


@router.get(
    "/public/profiles/{nickname}",
    response_model=PublicProfileResponse,
    summary="A buyer's public profile",
)
async def get_public_profile(
    nickname: Nickname,
    session: DbSession,
    viewer: OptionalUser,
    order_id: Annotated[
        uuid.UUID | None,
        Query(
            description="a store reading the buyer of one of ITS confirmed orders: the answer then "
            "also carries `record`, `order` and a `watermark`, and the display is logged for her"
        ),
    ] = None,
) -> PublicProfileResponse:
    """Anyone, no sign-in. The profile of a buyer: nickname, one line, a colour, member since, what
    is confirmed (never the number), counts, the "utile" received. Her orders, parcels and disputes
    are never here; `shown` holds the two numbers she chose to show (both off at the start).

    A store's nickname answers `{kind: "store", slug}` only: its profile is its page.

    With a verified store's token and `?order_id=`: when that store has a confirmed order with this
    buyer (confirmed, not declined or cancelled, inside the access window), the answer adds her
    record (`record`: the same numbers she reads at `GET /me/record`), the order and a watermark;
    the display is logged (she sees it in "Qui a regardé"). In every other case, for any reason,
    the answer is the public profile and says nothing about orders.

    Errors: `404 profile_not_found` (unknown, suspended or deleted), `422 invalid_input`."""
    out = await PublicProfileService(session).view(nickname, viewer, order_id)
    await session.commit()  # the logged display of the record, if any
    return out


@router.get(
    "/public/profiles/{nickname}/posts",
    response_model=Page[PostCardOut],
    summary="A buyer's public posts",
)
async def list_public_profile_posts(
    nickname: Nickname,
    session: DbSession,
    pres: Pres,
    cursor: Cursor = None,
    limit: Limit = 20,
) -> Page[PostCardOut]:
    """Anyone. Her visible posts, newest first (posts as herself: not a store's, not a shared
    dispute). Errors: `404 profile_not_found` (also for a store nickname), `422 invalid_cursor`."""
    posts, next_cursor = await PublicProfileService(session).posts(nickname, cursor, limit)
    return Page[PostCardOut](items=await pres.post_cards(posts), next_cursor=next_cursor)


@router.get(
    "/public/profiles/{nickname}/reviews",
    response_model=ProfileReviewPageOut,
    summary="The reviews a buyer wrote",
)
async def list_public_profile_reviews(
    nickname: Nickname, session: DbSession, pres: Pres, cursor: Cursor = None, limit: Limit = 20
) -> ProfileReviewPageOut:
    """Anyone. The ratings she wrote about stores, newest first; each one is a verified purchase
    (`verified_purchase: true`) and says its `shape` (a review as drawn, or the older four marks);
    the photos are the checked ones. Errors: `404 profile_not_found`, `422 invalid_cursor`."""
    return await PublicProfileService(session).reviews(nickname, cursor, limit, pres)


@router.get(
    "/public/profiles/{nickname}/communities",
    response_model=Page[CommunityOut],
    summary="The communities a buyer joined",
)
async def list_public_profile_communities(
    nickname: Nickname,
    session: DbSession,
    pres: Pres,
    cursor: Cursor = None,
    limit: Limit = 20,
) -> Page[CommunityOut]:
    """Anyone. The (live) communities she joined, by name. Errors: `404 profile_not_found`,
    `422 invalid_cursor`."""
    rows, next_cursor = await PublicProfileService(session).communities(nickname, cursor, limit)
    return Page[CommunityOut](items=await pres.communities(rows), next_cursor=next_cursor)


# ---------- mine ----------


@router.get("/me/profile", response_model=MyProfileOut, summary="My profile")
async def get_my_profile(user: CurrentUserAllowSuspended, session: DbSession) -> MyProfileOut:
    """Signed in. What the public sees of me, plus my two switches and my governorate.
    `public_kind: "store"` when a verified store owns this nickname's public page."""
    return await OwnProfileService(session).get(user)


@router.patch("/me/profile", response_model=MyProfileOut, summary="Edit my profile")
async def update_my_profile(
    body: MyProfileIn, user: CurrentUser, session: DbSession
) -> MyProfileOut:
    """Signed in, active. Send only what changes: `bio` (120 characters; null or empty clears it),
    `tint_code` (one of the six tints), `governorate_code`, and `switches` (`show_finished_orders`,
    `show_governorate`, both off at the start).

    The line is public next to my nickname, so it follows the community text rules: `422
    phone_number_not_allowed` and `422 accusation_not_allowed` (label words, always) with `field:
    "bio"` and the `spans`. Also `422 invalid_tint`, `422 invalid_governorate`, `422 invalid_input`
    (more than 120 characters)."""
    out = await OwnProfileService(session).update(user, body)
    await session.commit()
    return out


@router.get("/me/record", response_model=RecordOut, summary="My record")
async def get_my_record(user: CurrentUserAllowSuspended, session: DbSession) -> RecordOut:
    """Signed in (a suspended account too). The facts over my orders in every store, how they went,
    and the reports a moderator reviewed against my number: exactly what a store reads inside an
    order confirmed with me, and nothing more. Never a score, a label or a rank."""
    return await RecordService(session).record(user)


@router.get("/me/record/views", response_model=RecordViewPageOut, summary="Who looked at my record")
async def list_my_record_views(
    user: CurrentUserAllowSuspended, session: DbSession, cursor: Cursor = None, limit: Limit = 20
) -> RecordViewPageOut:
    """Signed in. "Qui a regardé": every time the store of one of my orders displayed my record, my
    phone or my address (`why: "order"`), and every time a verified store checked my number
    (`why: "buyer_report"`), newest first, each with the store and the order. Errors: `422
    invalid_cursor`."""
    return await RecordService(session).views(user, cursor, limit)
