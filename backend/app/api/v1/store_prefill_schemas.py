import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

PrefillSource = Literal["page_bio", "page_description"]


class PrefillTaglineOut(BaseModel):
    """The shop's one line ("en une phrase"), cleaned and cut to the field's limit."""

    value: str
    source: PrefillSource
    shortened: bool
    removed: list[str]


class PrefillCategoriesOut(BaseModel):
    """Categories the page's words point to (setting `store_prefill_category_words`)."""

    value: list[str]
    source: PrefillSource
    words: list[str]


class PrefillHashtagsOut(BaseModel):
    """The hashtags written on the page that pass the shop hashtag rules."""

    value: list[str]
    source: PrefillSource
    left_out: int


class PrefillLogoOut(BaseModel):
    """The page's picture, proposed only while the store has no logo. To keep it, take it with
    `POST /me/store/prefill/logo`, then save the media id as `logo_media_id`."""

    source: Literal["page_picture"]
    url: str


class StorePrefillOut(BaseModel):
    """What the store's page elsewhere says, as a proposal: nothing is saved.
    `state`: `ready` (a reading of the page exists: the values below, from `snapshot_at`),
    `reading` (no reading yet, one is on its way: ask again in a minute), `unavailable` (the page
    could not be read lately: `last_result`). A value the page does not give is `null`.
    `refreshing`: a newer reading was asked (the one shown is older than
    `store_prefill_max_age_days`, or there is none)."""

    state: Literal["ready", "reading", "unavailable"]
    refreshing: bool
    platform: str
    page_url: str
    snapshot_id: uuid.UUID | None
    snapshot_at: datetime | None
    last_result: str | None
    tagline: PrefillTaglineOut | None
    categories: PrefillCategoriesOut | None
    hashtags: PrefillHashtagsOut | None
    logo: PrefillLogoOut | None
    expires_in: int
