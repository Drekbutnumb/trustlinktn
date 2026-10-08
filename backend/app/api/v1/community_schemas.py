"""Shared response models of the community API (posts, comments, media, authors), plus
the shared request dependencies of the community routers (optional viewer, presenter).

Used by community.py (core), community_feed.py (discovery) and community_moderation.py
(safety). Build these models with app.services.community.present.Presenter (batch loads:
authors, media URLs, viewer flags), never field by field in a route.

Privacy: an author is a display name + badges, or a store (public entity). Never a phone
number; a store's owner is never revealed.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Literal

from fastapi import Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, DbSession, OptionalUser, get_optional_user
from app.api.v1.market_card_schemas import MarketCardOut
from app.api.v1.public_disputes import DisputeCardOut
from app.api.v1.reference import LookupWords
from app.services.lookup_words import names_of

if TYPE_CHECKING:
    from app.models.community import ContentReportReason
    from app.services.community.present import Presenter


# ---------- pages ----------


class Page[T](BaseModel):
    """A page of a growing list. Pass next_cursor back as ?cursor= for the next page;
    null = no more items."""

    items: list[T]
    next_cursor: str | None = None


# ---------- authors, stores, communities ----------


class StoreRefOut(BaseModel):
    """A store (public entity): shown instead of the person who runs it."""

    profile_id: uuid.UUID
    platform: str
    handle: str | None
    url: str
    verified: bool  # ownership currently verified (badge "owner verified", never "trusted")
    # How: "social" (a code on its page elsewhere) | "native" (born on TrustLinkTN, e-mail).
    verification_kind: Literal["social", "native"] | None = None


class AuthorOut(BaseModel):
    """Who wrote it. kind=store: posted as a verified store (the owner stays private).
    kind=user: a member's display name. Never a phone number."""

    kind: Literal["user", "store"]
    display_name: str
    user_id: uuid.UUID | None = None  # kind=user only; never set for a store
    store: StoreRefOut | None = None  # kind=store only
    # Facts about the account, e.g. "verified_store" (store authors), "verified_seller"
    # (member who owns a verified store), "confirmed_buyer" (has a received order),
    # "official_carrier" (official account of a delivery company).
    badges: list[str] = Field(default_factory=list)


class ReportReasonOut(BaseModel):
    """A reason a member can pick when reporting a post or comment (lookup table). `label` is
    the older field (the English name); `name` has it in fr / ar / en."""

    code: str
    label: str
    name: LookupWords

    @classmethod
    def of(cls, r: "ContentReportReason") -> "ReportReasonOut":
        return cls(code=r.code, label=r.label, name=LookupWords(**names_of(r, r.label)))


class CommunityRefOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    icon: str | None


class AnimateurOut(BaseModel):
    """A member an admin named to animate a community: pins, and hides until a moderator
    decides. Only the public nickname."""

    nickname: str


class CommunityViewerOut(BaseModel):
    following: bool = False
    # The viewer animates this community: may pin / unpin and hide until a moderator decides.
    is_animateur: bool = False


class CommunityOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    description: str
    category: str | None
    icon: str | None  # icon name for the UI
    member_count: int
    post_count: int
    archived: bool  # read-only: no new posts
    # A category community is tied to a product category: stores share their products here
    # (COM-4). Null for the help communities.
    product_category_code: str | None = None
    created_at: datetime
    viewer: CommunityViewerOut
    animateurs: list[AnimateurOut] = Field(default_factory=list)  # named by the team


class MentionOut(BaseModel):
    """A store named in the text (@handle or link), shown as a fact card (open it with
    the store lookup: POST /api/v1/lookup/store {"url": ...})."""

    profile_id: uuid.UUID | None  # set for verified stores
    platform: str
    handle: str | None
    url: str
    verified: bool
    verification_kind: Literal["social", "native"] | None = None  # null: not verified


class MemberMentionOut(BaseModel):
    """A member named in a reply (@nickname): the nickname only (never a phone number). Typed by
    the writer: nobody is suggested or listed, and a mention says nothing about the member."""

    user_id: uuid.UUID
    nickname: str


# ---------- media ----------


class PhotoMatchOut(BaseModel):
    """Where else this exact photo was seen (store-post photos only)."""

    platform: str
    handle: str | None
    url: str
    first_seen: date | None = None  # when we first saw / registered it there
    match: str | None = None  # identical | same_photo | similar


class MediaFactsOut(BaseModel):
    """Facts, not verdicts: 'this photo is a registered original of store X' / 'this
    photo was seen earlier on store X'."""

    registered_original_of: PhotoMatchOut | None = None
    seen_earlier_on: PhotoMatchOut | None = None


class MediaBoxOut(BaseModel):
    """A part of a picture, as fractions of its width and height (0..1)."""

    x: float
    y: float
    w: float
    h: float


class MediaCheckOut(BaseModel):
    """What the automatic check found in a picture the member sent (only the member who sent it
    sees this, until it is attached; never in a public list).

    state: `ok` (nothing to hide), `flag` (a phone number, or what the setting
    `community_media_check_blocks` lists, is visible: mask it with `POST /media/{id}/mask` or
    send another picture; a flagged picture can't join a post or a reply), `masked` (hidden
    since), `not_checked` (a file, or the check could not run). Lines of text holding a phone
    number are `phones`, faces are `faces`; each box is what a mask would cover."""

    state: Literal["ok", "flag", "masked", "not_checked"]
    phones: list[MediaBoxOut] = Field(default_factory=list)
    faces: list[MediaBoxOut] = Field(default_factory=list)


class MediaOut(BaseModel):
    id: uuid.UUID
    status: str  # pending_upload | ready | rejected
    mime: str  # image/jpeg once ready (a clean copy), or application/pdf (a file in a reply)
    url: str | None  # short-lived link (null until ready)
    thumb_url: str | None  # max 480 px JPEG (null for a file)
    width: int | None
    height: int | None
    facts: MediaFactsOut | None = None
    check: MediaCheckOut | None = None  # the sender's own view while sending (see MediaCheckOut)


class MediaUploadOut(BaseModel):
    """Step 1 of an upload: PUT the bytes to upload_url with these headers, then call
    POST /media/{id}/complete."""

    media: MediaOut
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str]
    expires_in: int


# ---------- posts ----------


class PostCountsOut(BaseModel):
    """Counted interactions only (own content, brand-new accounts and repeat devices
    don't count)."""

    comments: int
    upvotes: int
    helpful: int
    saves: int
    shares: int
    views: int


class PostViewerOut(BaseModel):
    """The signed-in viewer's own state (all false when signed out)."""

    upvoted: bool = False
    helpful: bool = False
    saved: bool = False
    shared: bool = False
    is_author: bool = False
    reported: bool = False  # already reported by the viewer: show "Reported", no button
    following: bool = False  # the viewer follows this post: told about new replies (COM-6)


class PriceFactOut(BaseModel):
    """Store posts: price compared with similar store posts (only with enough of them)."""

    below_similar_pct: int | None = None  # e.g. 60 = 60 % below the median
    similar_count: int | None = None
    median_price: Decimal | None = None


class PostAiFactsOut(BaseModel):
    """Public AI facts about a post (facts, never verdicts)."""

    price: PriceFactOut | None = None


class SharedDisputeOut(BaseModel):
    """The public dispute a post of kind `shared_dispute` carries: the live public card (the
    same one as in the disputes feed: the buyer is "Acheteur", texts and proofs masked), never
    anything else. `poster_role`: the poster's side in the dispute (they posted under their own
    nickname, as the composer said): `reporter` (the buyer) or `store` (the reported store /
    company); null when the poster is no longer a party. `available` false: the dispute is no
    longer public (pulled back, dismissed), there is no card."""

    available: bool
    poster_role: Literal["reporter", "store"] | None = None
    card: DisputeCardOut | None = None


class SharedProductOut(BaseModel):
    """The product a post of kind `shared_product` carries: its live Marché card (today's price
    and stock), shown as a big card or a mini line (`shape`). `available` false: the product is no
    longer on the Marché (paused, removed, its store closed): there is no card.
    `verified_purchase`: the poster really ordered it on the Marché (false until orders exist)."""

    available: bool
    shape: Literal["big", "mini"]
    card: MarketCardOut | None = None
    verified_purchase: bool = False


class PostCardOut(BaseModel):
    """A post in a list (feed, search, saved...)."""

    id: uuid.UUID
    community: CommunityRefOut
    # discussion | question | store_post | shared_dispute | shared_product
    # (GET /community/reference)
    kind: str
    title: str
    body_preview: str
    author: AuthorOut
    media: list[MediaOut]  # first 4
    media_count: int
    price: Decimal | None = None  # store posts only
    currency: str
    language: str | None
    mentions: list[MentionOut]
    counts: PostCountsOut
    viewer: PostViewerOut
    ai_facts: PostAiFactsOut | None = None
    has_accepted_answer: bool  # question posts: the author marked an answer
    shared_dispute: SharedDisputeOut | None = None  # kind shared_dispute only
    shared_product: SharedProductOut | None = None  # kind shared_product only (COM-4)
    pinned: bool = False  # pinned by the community's animateur: first in that community's feed
    created_at: datetime
    edited_at: datetime | None
    last_activity_at: datetime
    status: str  # visible | hidden | removed (non-visible only shown to the author/staff)


class PostRefOut(BaseModel):
    id: uuid.UUID
    title: str
    kind: str
    community: CommunityRefOut


# ---------- comments ----------


class CommentCountsOut(BaseModel):
    replies: int
    upvotes: int
    helpful: int


class CommentViewerOut(BaseModel):
    upvoted: bool = False
    helpful: bool = False
    is_author: bool = False
    reported: bool = False  # already reported by the viewer


class CommentOut(BaseModel):
    """A comment and (in trees) its replies, nested. A removed/hidden comment that has
    replies stays as a placeholder (author null, body empty, status set)."""

    id: uuid.UUID
    post_id: uuid.UUID
    parent_id: uuid.UUID | None
    depth: int  # 0 = top level; replies allowed up to depth 8
    author: AuthorOut | None
    body: str
    media: list[MediaOut]
    counts: CommentCountsOut
    viewer: CommentViewerOut
    is_accepted: bool
    mentions: list[MentionOut] = Field(default_factory=list)  # stores named (@handle or a link)
    member_mentions: list[MemberMentionOut] = Field(default_factory=list)  # members named (@nick)
    # Under a post that shares a dispute: `store` = the reported store's own reply (written as the
    # store; a company: its official representatives'), pinned first; `reporter` = the post's author
    # when they posted as the buyer. Null everywhere else.
    dispute_side: Literal["reporter", "store"] | None = None
    pinned: bool = False  # pinned under its post by the community's animateur (one per post)
    created_at: datetime
    edited_at: datetime | None
    status: str
    replies: list["CommentOut"] = Field(default_factory=list)
    # Visible direct replies not included here (open GET /comments/{id} to see them).
    more_replies: int = 0


class MyCommentOut(CommentOut):
    """A comment in 'my comments', with the post it belongs to."""

    post: PostRefOut


class PostOut(PostCardOut):
    """A full post (post page)."""

    body: str
    accepted_comment_id: uuid.UUID | None
    accepted_comment: CommentOut | None = None  # shown on top of question posts
    removal_reason: str | None = None  # author/staff only, when removed or hidden


# ---------- reactions ----------


class PostReactionsOut(BaseModel):
    post_id: uuid.UUID
    counts: PostCountsOut
    viewer: PostViewerOut
    counted: bool  # this reaction counts in the ranking (see PostCountsOut)


class CommentReactionsOut(BaseModel):
    comment_id: uuid.UUID
    counts: CommentCountsOut
    viewer: CommentViewerOut
    counted: bool


# ---------- shared dependencies (optional sign-in, presenter) ----------

# Optional sign-in is shared by every public route that adapts to the reader
# (app.api.deps); these names stay for the community routers.
get_viewer = get_optional_user
Viewer = OptionalUser


def get_presenter(
    request: Request, session: DbSession, settings: AppSettings, viewer: Viewer
) -> "Presenter":
    """Presenter for the current viewer. In a route:
    `Pres = Annotated[Presenter, Depends(get_presenter)]`."""
    from app.services.community.present import Presenter  # no import cycle

    return Presenter(
        session,
        viewer,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
    )
