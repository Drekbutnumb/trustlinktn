from typing import Annotated

from fastapi import Depends, Query, Request

from app.api.deps import AppSettings, DbSession, RedisDep, require_role
from app.api.v1.community_schemas import (
    get_presenter,
)
from app.models.users import User
from app.services.community.comments import CommentService
from app.services.community.communities import CommunityService
from app.services.community.follows import PostFollowService
from app.services.community.media import MediaService
from app.services.community.posts import PostService
from app.services.community.present import Presenter
from app.services.community.reactions import ReactionService


def get_media_service(
    request: Request, session: DbSession, redis: RedisDep, settings: AppSettings
) -> MediaService:
    state = request.app.state
    return MediaService(session, redis, state.s3, state.s3_public, settings.s3_bucket_evidence)


MediaSvc = Annotated[MediaService, Depends(get_media_service)]


def get_post_service(session: DbSession, redis: RedisDep, media: MediaSvc) -> PostService:
    return PostService(session, redis, media)


def get_comment_service(session: DbSession, redis: RedisDep, media: MediaSvc) -> CommentService:
    return CommentService(session, redis, media)


def get_follow_service(session: DbSession, redis: RedisDep) -> PostFollowService:
    return PostFollowService(session, redis)


def get_reaction_service(session: DbSession, redis: RedisDep) -> ReactionService:
    return ReactionService(session, redis)


def get_community_service(session: DbSession) -> CommunityService:
    return CommunityService(session)


Posts = Annotated[PostService, Depends(get_post_service)]
Comments = Annotated[CommentService, Depends(get_comment_service)]
Follows = Annotated[PostFollowService, Depends(get_follow_service)]
Reactions = Annotated[ReactionService, Depends(get_reaction_service)]
Communities = Annotated[CommunityService, Depends(get_community_service)]
Pres = Annotated[Presenter, Depends(get_presenter)]
Admin = Annotated[User, Depends(require_role("admin"))]
Cursor = Annotated[str | None, Query(max_length=512, description="next_cursor of the last page")]
Limit = Annotated[int, Query(ge=1, le=50)]
