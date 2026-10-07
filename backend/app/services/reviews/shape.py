"""The two shapes of a rating and its one mark (import-light: no service imports).

A rating has stars (a review as drawn) or the four criteria (the older shape); the database keeps
that with the check `one_shape`. Everything that averages or lists ratings goes through here so a
row of either shape is handled the same way."""

import uuid
from typing import Any, Literal

from sqlalchemy import Numeric, cast, func, literal_column

from app.models.commerce import StoreRating

CRITERIA = ("matches_photos", "delivery_time", "communication", "packaging")


def shape_of(rating: StoreRating) -> Literal["review", "criteria"]:
    """`review` (stars, as drawn) or `criteria` (the older four marks)."""
    return "review" if rating.stars is not None else "criteria"


def criteria_of(rating: StoreRating) -> dict[str, int] | None:
    """The four marks that exist, or None when the row has none (a review as drawn)."""
    marks = {c: int(v) for c in CRITERIA if (v := getattr(rating, c)) is not None}
    return marks or None


def mean_of(rating: StoreRating) -> float:
    """The row's one mark: its stars, else the mean of its criteria."""
    if rating.stars is not None:
        return float(rating.stars)
    marks = criteria_of(rating)
    if not marks:  # the database check makes this impossible
        raise ValueError("a rating has stars or its four criteria")
    return sum(marks.values()) / len(marks)


def stars_of(rating: StoreRating) -> int:
    """The row's mark rounded half up: 1-5 (what a page shows as stars)."""
    return int(mean_of(rating) + 0.5)


def mean4_sql():
    """The four criteria's mean in SQL (null for a row that has none)."""
    return (
        StoreRating.matches_photos
        + StoreRating.delivery_time
        + StoreRating.communication
        + StoreRating.packaging
    ) / 4.0


def mark_sql():
    """The row's one mark in SQL: its stars, else the four criteria's mean."""
    return func.coalesce(cast(StoreRating.stars, Numeric), mean4_sql())


def photo_state(photo: dict[str, Any]) -> Literal["waiting", "shown", "hidden"]:
    """waiting (not checked yet), shown (checked) or hidden (a moderator hid it for good)."""
    if photo.get("hidden"):
        return "hidden"
    return "shown" if photo.get("checked") else "waiting"


def photo_ids(rating: StoreRating, *states: str) -> list[uuid.UUID]:
    """The media ids of the review's photos in these states, in the order sent."""
    return [uuid.UUID(str(p["media_id"])) for p in rating.photos or [] if photo_state(p) in states]


# A photo is shown when a moderator checked it and did not hide it (`hidden` may be missing in an
# older row).
SHOWN_PHOTO = "$[*] ? (@.checked == true && (!exists(@.hidden) || @.hidden == false))"


def has_shown_photo_sql():
    """The review has at least one photo the public sees."""
    return func.jsonb_path_exists(StoreRating.photos, literal_column(f"'{SHOWN_PHOTO}'::jsonpath"))
