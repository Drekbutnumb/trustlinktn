"""Shapes of "Remplir depuis ma page" (STO-8, `GET /me/store/prefill`). Logic:
`app/services/store_prefill.py`."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

# Where a value was read: the bio the page ships in its source (TikTok), or the page's short
# description (og:description, the bio on most pages); the page's picture (og:image).
PrefillSource = Literal["page_bio", "page_description"]


class PrefillTaglineOut(BaseModel):
    """The shop's one line ("en une phrase"), cleaned and cut to the field's limit."""

    value: str
    source: PrefillSource
    shortened: bool  # cut to the field's limit (ends with "…")
    # What was taken out: page_text (counters, the platform's own sentence, the page's name),
    # link, email, verification_code (the ownership code left in the bio), mention, hashtag,
    # phone_number, label_word
    removed: list[str]


class PrefillCategoriesOut(BaseModel):
    """Categories the page's words point to (setting `store_prefill_category_words`)."""

    value: list[str]  # categories codes (active, top level), in the order the page names them
    source: PrefillSource
    words: list[str]  # the words of the setting that were found, one per category


class PrefillHashtagsOut(BaseModel):
    """The hashtags written on the page that pass the shop hashtag rules."""

    value: list[str]  # stored form (no "#", lower case), at most `store_hashtags_max`
    source: PrefillSource
    left_out: int  # hashtags of the page not proposed: over the limit or refused by the rules


class PrefillLogoOut(BaseModel):
    """The page's picture, proposed only while the store has no logo. To keep it, take it with
    `POST /me/store/prefill/logo`, then save the media id as `logo_media_id`."""

    source: Literal["page_picture"]
    url: str  # short-lived link to show it (`expires_in`)


class StorePrefillOut(BaseModel):
    """What the store's page elsewhere says, as a proposal: nothing is saved.

    `state`: `ready` (a reading of the page exists: the values below, from `snapshot_at`),
    `reading` (no reading yet, one is on its way: ask again in a minute), `unavailable` (the page
    could not be read lately: `last_result`). A value the page does not give is `null`.
    `refreshing`: a newer reading was asked (the one shown is older than
    `store_prefill_max_age_days`, or there is none)."""

    state: Literal["ready", "reading", "unavailable"]
    refreshing: bool
    platform: str  # instagram | facebook | tiktok | tayara
    page_url: str
    snapshot_id: uuid.UUID | None
    snapshot_at: datetime | None
    # the latest reading when it did not open the page: blocked | not_found | error |
    # other_account (the name now belongs to another account); null otherwise
    last_result: str | None
    tagline: PrefillTaglineOut | None
    categories: PrefillCategoriesOut | None
    hashtags: PrefillHashtagsOut | None
    logo: PrefillLogoOut | None
    expires_in: int  # seconds the logo link lasts
