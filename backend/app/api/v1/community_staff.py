import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.community_deps import (
    Admin,
    Cursor,
    Limit,
    Pres,
)
from app.api.v1.community_schemas import (
    CommentOut,
    CommunityRefOut,
    Page,
    PostOut,
)
from app.services.community.animateurs import AnimateurRow, AnimateurService
from app.services.community.present import Presenter, member_name
from app.services.community.proposals import ProposalRow, ProposalService

router = APIRouter(prefix="/api/v1", tags=["community"])


class ProposalIn(BaseModel):
    name: str = Field(max_length=80, description="its name, e.g. Électroménager")
    description: str = Field(
        default="", max_length=2000, description="what people talk about there"
    )
    reason: str = Field(default="", max_length=1000, description="why it is missing (optional)")


class ProposalOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    reason: str
    status: Literal["pending", "accepted", "refused"]
    created_at: datetime
    decided_at: datetime | None
    decision_reason: str | None
    community: CommunityRefOut | None


class ProposerOut(BaseModel):
    user_id: uuid.UUID
    display_name: str


class AdminProposalOut(ProposalOut):
    proposer: ProposerOut


class ProposalDecisionIn(BaseModel):
    decision: Literal["accept", "refuse"]
    reason: str = Field(max_length=2000, description="the written reason, the member is told")
    slug: str | None = Field(
        default=None,
        max_length=48,
        description="accept only: the community's slug (default: made from the name)",
    )
    category: str | None = Field(default=None, max_length=32, description="accept only")


def _proposal_out(row: ProposalRow) -> ProposalOut:
    p = row.proposal
    return ProposalOut(
        id=p.id,
        name=p.name,
        description=p.description,
        reason=p.reason,
        status=p.status,  # type: ignore[arg-type]
        created_at=p.created_at,
        decided_at=p.decided_at,
        decision_reason=p.decision_reason,
        community=Presenter.community_ref(row.community) if row.community else None,
    )


def _admin_proposal_out(row: ProposalRow) -> AdminProposalOut:
    return AdminProposalOut(
        **_proposal_out(row).model_dump(),
        proposer=ProposerOut(user_id=row.proposer.id, display_name=member_name(row.proposer)),
    )


@router.post(
    "/communities/proposals",
    response_model=ProposalOut,
    status_code=status.HTTP_201_CREATED,
    summary="Propose a community",
)
async def propose_community(body: ProposalIn, user: CurrentUser, session: DbSession) -> ProposalOut:
    """Signed-in, active member. "A community is missing?": propose a name, what it is about
    and (optionally) why. An admin decides, with a written reason, and you are told
    (`community.proposal_decided`). The texts follow the community rules (no phone number, no
    label word, no store named). At most `community_proposals_per_week` a week.
    Errors: `422 invalid_name`, `invalid_description`, `invalid_reason`,
    `phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `field`, `spans`),
    `mention_not_allowed`; `409 community_exists` (+ `slug`), `proposal_exists`; `429
    rate_limited` (+ `retry_after_seconds`, `limit`, `window`)."""
    proposal = await ProposalService(session).propose(
        user, body.name, body.description, body.reason
    )
    await session.commit()
    return _proposal_out(ProposalRow(proposal, user, None))


@router.get(
    "/me/community-proposals",
    response_model=list[ProposalOut],
    summary="My community proposals",
)
async def list_my_community_proposals(user: CurrentUser, session: DbSession) -> list[ProposalOut]:
    """Signed-in, active member. Your proposals, newest first (at most 50), each with its
    status and, once decided, the admin's reason and the community that was created."""
    return [_proposal_out(r) for r in await ProposalService(session).mine(user)]


@router.get(
    "/admin/community-proposals",
    response_model=Page[AdminProposalOut],
    summary="Community proposals to decide",
)
async def list_community_proposals(
    admin: Admin,
    session: DbSession,
    status_: Annotated[
        Literal["pending", "accepted", "refused", "all"], Query(alias="status")
    ] = "pending",
    cursor: Cursor = None,
    limit: Limit = 20,
) -> Page[AdminProposalOut]:
    """Admin only. Proposals with the member's nickname (never a phone number). Pending ones
    oldest first (the one waiting longest), decided ones and `all` newest first.
    Errors: `403 forbidden`, `422 invalid_cursor`."""
    rows, next_cursor = await ProposalService(session).queue(status_, cursor, limit)
    return Page[AdminProposalOut](
        items=[_admin_proposal_out(r) for r in rows], next_cursor=next_cursor
    )


@router.post(
    "/admin/community-proposals/{proposal_id}/decision",
    response_model=AdminProposalOut,
    summary="Decide on a community proposal",
)
async def decide_community_proposal(
    proposal_id: uuid.UUID, body: ProposalDecisionIn, admin: Admin, session: DbSession
) -> AdminProposalOut:
    """Admin only, never on your own proposal. `accept` creates the community (through the
    same service as `createCommunity`; slug from the name unless given) and links it;
    `refuse` keeps the proposal. A written reason is required either way; the member is told
    (`community.proposal_decided`) and reads the reason in `listMyCommunityProposals`.
    Errors: `403 forbidden`, `403 own_proposal`, `404 proposal_not_found`, `409
    already_decided`, `slug_taken`; `422 reason_required`, `invalid_slug`, `slug_needed` (the
    name has no Latin letter: give a slug)."""
    row = await ProposalService(session).decide(
        admin, proposal_id, body.decision, body.reason, body.slug, body.category
    )
    await session.commit()
    return _admin_proposal_out(row)


def get_animateur_service(session: DbSession, redis: RedisDep) -> AnimateurService:
    return AnimateurService(session, redis)


Animateurs = Annotated[AnimateurService, Depends(get_animateur_service)]


class AnimateurIn(BaseModel):
    nickname: str = Field(
        min_length=1, max_length=40, description="the member's nickname (a leading @ is fine)"
    )


class AnimateurRowOut(BaseModel):
    user_id: uuid.UUID
    nickname: str | None
    named_at: datetime
    removed_at: datetime | None


def _animateur_row_out(row: AnimateurRow) -> AnimateurRowOut:
    return AnimateurRowOut(
        user_id=row.entry.user_id,
        nickname=row.nickname,
        named_at=row.entry.created_at,
        removed_at=row.entry.removed_at,
    )


@router.get(
    "/admin/communities/{community_id}/animateurs",
    response_model=list[AnimateurRowOut],
    summary="A community's animateurs, with history",
)
async def list_community_animateurs(
    community_id: uuid.UUID, admin: Admin, svc: Animateurs
) -> list[AnimateurRowOut]:
    """Admin only. Current animateurs first, then the ones who were taken off (history).
    Errors: `403 forbidden`, `404 community_not_found`."""
    return [_animateur_row_out(r) for r in await svc.roster(community_id)]


@router.post(
    "/admin/communities/{community_id}/animateurs",
    response_model=AnimateurRowOut,
    status_code=status.HTTP_201_CREATED,
    summary="Name an animateur",
)
async def name_community_animateur(
    community_id: uuid.UUID, body: AnimateurIn, admin: Admin, svc: Animateurs
) -> AnimateurRowOut:
    """Admin only. Names a member (by nickname) animateur of this community: they can pin
    posts and replies and hide content until a moderator decides, there only. They are told
    (`community.animateur_named`); audited. At most `community_animateurs_max` per community.
    Errors: `403 forbidden`, `404 community_not_found`, `user_not_found`; `409
    already_animateur`, `animateurs_full` (+ `limit`), `user_not_active`, `community_archived`."""
    row = await svc.name(admin, community_id, body.nickname)
    await svc.s.commit()
    return _animateur_row_out(row)


@router.delete(
    "/admin/communities/{community_id}/animateurs/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Take an animateur off",
)
async def remove_community_animateur(
    community_id: uuid.UUID, user_id: uuid.UUID, admin: Admin, svc: Animateurs
) -> Response:
    """Admin only. Takes the role back (the line stays in the history; what they pinned or
    hid stays as it is). They are told (`community.animateur_removed`); audited.
    Errors: `403 forbidden`, `404 community_not_found`, `animateur_not_found`."""
    await svc.remove(admin, community_id, user_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class AnimateurHideIn(BaseModel):
    reason_code: str = Field(
        min_length=2, max_length=24, description="a code from GET /content-reports/reasons"
    )
    note: str | None = Field(
        default=None, max_length=1000, description='for the moderators; required for "other"'
    )


class AnimateurHideOut(BaseModel):
    target_type: Literal["post", "comment"]
    target_id: uuid.UUID
    post_id: uuid.UUID
    status: str


def _hide_out(target_type: Literal["post", "comment"], target) -> AnimateurHideOut:
    return AnimateurHideOut(
        target_type=target_type,
        target_id=target.id,
        post_id=target.id if target_type == "post" else target.post_id,
        status=target.status,
    )


@router.post("/posts/{post_id}/pin", response_model=PostOut, summary="Pin a post")
async def pin_post(post_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres) -> PostOut:
    """Signed-in animateur of the post's community. The post comes first in that community's
    feed (at most `community_pins_per_community`; pinned ones, the last pinned first).
    Idempotent. Audited. Pinning never touches tiers, facts or ratings.
    Errors: `403 not_animateur`, `404 post_not_found`, `409 not_visible`, `pin_limit` (+
    `limit`), `community_archived`."""
    post = await svc.pin_post(user, post_id)
    await svc.s.commit()
    return await pres.post(post)


@router.delete("/posts/{post_id}/pin", response_model=PostOut, summary="Unpin a post")
async def unpin_post(post_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres) -> PostOut:
    """Signed-in animateur of the post's community. Idempotent.
    Errors: `403 not_animateur`, `404 post_not_found`, `409 community_archived`."""
    post = await svc.unpin_post(user, post_id)
    await svc.s.commit()
    return await pres.post(post)


@router.post("/comments/{comment_id}/pin", response_model=CommentOut, summary="Pin a reply")
async def pin_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres
) -> CommentOut:
    """Signed-in animateur of the community the comment's post belongs to. The reply comes
    first under its post; one per post (a new pin takes the place of the old one). A reply
    directly under the post only. Idempotent. Audited.
    Errors: `403 not_animateur`, `404 comment_not_found`, `409 not_visible`,
    `community_archived`; `422 not_top_level`."""
    comment = await svc.pin_comment(user, comment_id)
    await svc.s.commit()
    return await pres.comment(comment)


@router.delete("/comments/{comment_id}/pin", response_model=CommentOut, summary="Unpin a reply")
async def unpin_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres
) -> CommentOut:
    """Signed-in animateur of the community the comment's post belongs to. Idempotent.
    Errors: `403 not_animateur`, `404 comment_not_found`, `409 community_archived`."""
    comment = await svc.unpin_comment(user, comment_id)
    await svc.s.commit()
    return await pres.comment(comment)


@router.post(
    "/posts/{post_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Hide a post until a moderator decides",
)
async def animateur_hide_post(
    post_id: uuid.UUID, body: AnimateurHideIn, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur of the post's community, not on your own post. The post becomes
    hidden (a line "waiting for a moderator" in the community's feed, see
    `listFeedHiddenPosts`) and an open report with source `animateur` goes to the
    moderators' queue; they restore, dismiss or remove it, with a written reason. The author is
    told (`content.hidden`). Take it back yourself with `animateurRestorePost` while no
    moderator has decided. Audited; at most `community_animateur_hides_per_day` a day.
    Errors: `403 not_animateur`, `own_content`; `404 post_not_found`; `409 not_visible`,
    `community_archived`; `422 invalid_reason`, `note_required`, `note_too_long`; `429
    rate_limited`."""
    post = await svc.hide(user, "post", post_id, body.reason_code, body.note)
    await svc.s.commit()
    return _hide_out("post", post)


@router.delete(
    "/posts/{post_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Take a hide back",
)
async def animateur_restore_post(
    post_id: uuid.UUID, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur who hid the post, while no moderator has decided: the post is
    visible again, the report is closed (note `undone_by_animateur`) and the author is told
    (`content.restored`). Member reports that came in meanwhile still count.
    Errors: `403 not_animateur`, `404 post_not_found`, `409 not_hidden_by_you`,
    `community_archived`."""
    post = await svc.undo_hide(user, "post", post_id)
    await svc.s.commit()
    return _hide_out("post", post)


@router.post(
    "/comments/{comment_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Hide a reply until a moderator decides",
)
async def animateur_hide_comment(
    comment_id: uuid.UUID, body: AnimateurHideIn, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur of the community the comment's post belongs to, not on your own
    reply. Same as `animateurHidePost`, for a comment or reply (a pin on it is dropped).
    Errors: `403 not_animateur`, `own_content`; `404 comment_not_found`; `409 not_visible`,
    `community_archived`; `422 invalid_reason`, `note_required`, `note_too_long`; `429
    rate_limited`."""
    comment = await svc.hide(user, "comment", comment_id, body.reason_code, body.note)
    await svc.s.commit()
    return _hide_out("comment", comment)


@router.delete(
    "/comments/{comment_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Take a reply hide back",
)
async def animateur_restore_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur who hid the reply, while no moderator has decided. Same as
    `animateurRestorePost`.
    Errors: `403 not_animateur`, `404 comment_not_found`, `409 not_hidden_by_you`,
    `community_archived`."""
    comment = await svc.undo_hide(user, "comment", comment_id)
    await svc.s.commit()
    return _hide_out("comment", comment)
