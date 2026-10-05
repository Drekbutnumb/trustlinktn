"""Following a public dispute (THR-5): a reader who is not a party follows a dispute against a
store or a delivery company, finds it in "Suivis" and hears when it moves (a `dispute.moved`
notification, at most one per dispute per day). Only public disputes can be followed: a person, a
number, a buyer or an agent is never public, so never listed or followed."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, DbSession
from app.api.v1.public_disputes import CASE, CURSOR, LIMIT, DisputeCardOut
from app.core.crypto import get_crypto
from app.services.dispute_follows import DisputeFollowService

router = APIRouter(prefix="/api/v1", tags=["public disputes"])


def get_service(session: DbSession) -> DisputeFollowService:
    return DisputeFollowService(session, get_crypto())


Service = Annotated[DisputeFollowService, Depends(get_service)]


class DisputeFollowOut(BaseModel):
    case_number: str
    following: bool


class FollowedDisputeOut(DisputeCardOut):
    """A public dispute card + the reader's own side of it."""

    followed_at: datetime = Field(description="since when the reader follows it")
    seen_at: datetime | None = Field(description="the reader's last look; null = never")
    moved: bool = Field(
        description="it moved since the last look (an entry of either side, an outcome); never "
        "looked: since the reader followed it"
    )


class FollowedDisputePageOut(BaseModel):
    """Newest activity first. Pass next_cursor back as ?cursor= for more; null = no more."""

    model_config = ConfigDict(from_attributes=True)

    items: list[FollowedDisputeOut]
    next_cursor: str | None


class DisputeSeenOut(BaseModel):
    case_number: str
    seen_at: datetime


@router.put(
    "/public/disputes/{case_number}/follow",
    response_model=DisputeFollowOut,
    summary="Follow a public dispute",
)
async def follow_dispute(
    session: DbSession, user: CurrentUser, svc: Service, case_number: str = CASE
) -> DisputeFollowOut:
    """Signed in, not a party. You will hear (a `dispute.moved` notification, at most one per
    dispute per day) when the dispute moves, and find it in `GET /me/followed-disputes`. Only
    public disputes against stores and delivery companies can be followed. Idempotent.

    Errors: `404 not_found` (unknown, private, pulled back or dismissed), `409
    party_cannot_follow` (you are a party: it is already in your disputes)."""
    await svc.follow(user, case_number)
    await session.commit()
    return DisputeFollowOut(case_number=case_number.strip().upper(), following=True)


@router.delete(
    "/public/disputes/{case_number}/follow",
    response_model=DisputeFollowOut,
    summary="Stop following a public dispute",
)
async def unfollow_dispute(
    session: DbSession, user: CurrentUser, svc: Service, case_number: str = CASE
) -> DisputeFollowOut:
    """Signed in. Stops the notices; the dispute leaves your "Suivis". Idempotent (the follow is
    kept with a removal date). Works on a dispute that is no longer public too.

    Errors: `404 not_found` (no such case number)."""
    await svc.unfollow(user, case_number)
    await session.commit()
    return DisputeFollowOut(case_number=case_number.strip().upper(), following=False)


@router.get(
    "/me/followed-disputes",
    response_model=FollowedDisputePageOut,
    summary="The public disputes I follow",
)
async def my_followed_disputes(
    user: CurrentUser,
    svc: Service,
    cursor: str | None = CURSOR,
    limit: int = LIMIT,
) -> FollowedDisputePageOut:
    """Signed in. The "Suivis" list: the public disputes you follow (those still public), newest
    activity first, as public cards (masked, the buyer anonymous) with `moved` since your last
    look and `followed_at`. Never a person, a number or a buyer.

    Errors: `401 unauthorized`, `422 invalid_cursor`."""
    return FollowedDisputePageOut.model_validate(await svc.followed(user, cursor, limit))


@router.post(
    "/me/followed-disputes/{case_number}/seen",
    response_model=DisputeSeenOut,
    summary="I looked at a dispute I follow",
)
async def followed_dispute_seen(
    session: DbSession, user: CurrentUser, svc: Service, case_number: str = CASE
) -> DisputeSeenOut:
    """Signed in. Marks one followed dispute as seen: `moved` goes back to false until it moves
    again. (Your own claims: `POST /claims/{claim_id}/seen`; everything: `POST /me/claims/seen`.)

    Errors: `404 not_found` (not a dispute you follow)."""
    seen_at = await svc.mark_seen(user, case_number)
    await session.commit()
    return DisputeSeenOut(case_number=case_number.strip().upper(), seen_at=seen_at)
