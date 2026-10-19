from sqlalchemy import ColumnElement, String, and_, case, cast, exists, false, or_, select, union
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product
from app.models.claims import Claim, DisputeFollow
from app.models.commerce import Order
from app.models.community import Community, CommunityFollow, Reaction, StoreFollow
from app.models.identity import IdentifierEdge, Profile
from app.models.stores import StoreDetails
from app.models.users import User

GROUPS = 3
NEVER_HAPPENED = ("cancelled", "declined")
LISTED = ("published",)


def about_stores(profile_ids) -> ColumnElement[bool]:
    now = select(Profile.identifier_id).where(Profile.id.in_(profile_ids))
    live = (IdentifierEdge.reason_code == "same_account", IdentifierEdge.status == "active")
    older_b = select(IdentifierEdge.identifier_b_id).where(
        *live, IdentifierEdge.identifier_a_id.in_(now)
    )
    older_a = select(IdentifierEdge.identifier_a_id).where(
        *live, IdentifierEdge.identifier_b_id.in_(now)
    )
    return and_(
        Claim.direction == "buyer_to_seller",
        or_(
            Claim.target_identifier_id.in_(now),
            Claim.target_identifier_id.in_(older_b),
            Claim.target_identifier_id.in_(older_a),
        ),
    )


def _my_stores(user: User):
    followed = select(StoreFollow.profile_id).where(StoreFollow.user_id == user.id)
    ordered = select(Order.store_profile_id).where(
        or_(Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id),
        Order.status.not_in(NEVER_HAPPENED),
    )
    saved = (
        select(Product.profile_id)
        .join(
            Reaction,
            and_(Reaction.target_type == "product", Reaction.target_id == Product.id),
        )
        .where(Reaction.user_id == user.id, Reaction.kind == "save")
    )
    return union(followed, ordered, saved).subquery()


async def followed_categories(session: AsyncSession, user: User) -> list[str]:
    return list(
        await session.scalars(
            select(Community.product_category_code)
            .join(CommunityFollow, CommunityFollow.community_id == Community.id)
            .where(
                CommunityFollow.user_id == user.id,
                Community.archived_at.is_(None),
                Community.product_category_code.is_not(None),
            )
            .distinct()
        )
    )


async def group_sql(session: AsyncSession, user: User) -> ColumnElement[int]:
    mine = _my_stores(user)
    followed_dispute = exists(
        select(DisputeFollow.id).where(
            DisputeFollow.user_id == user.id,
            DisputeFollow.claim_id == Claim.id,
            DisputeFollow.removed_at.is_(None),
        )
    )
    close = or_(about_stores(select(mine.c.profile_id)), followed_dispute)
    categories = await followed_categories(session, user)
    if categories:
        selling = select(Product.profile_id).where(
            Product.category_code.in_(categories), Product.status.in_(LISTED)
        )
        declared = select(StoreDetails.profile_id).where(
            StoreDetails.category_codes.op("&&")(cast(categories, ARRAY(String(32))))
        )
        same_kind = about_stores(select(union(selling, declared).subquery().c.profile_id))
    else:
        same_kind = false()
    return case((close, 0), (same_kind, 1), else_=2)
