import uuid
from typing import Any, Literal

from sqlalchemy import Numeric, cast, func, literal_column

from app.models.commerce import StoreRating

CRITERIA = ("matches_photos", "delivery_time", "communication", "packaging")


def shape_of(rating: StoreRating) -> Literal["review", "criteria"]:
    return "review" if rating.stars is not None else "criteria"


def criteria_of(rating: StoreRating) -> dict[str, int] | None:
    marks = {c: int(v) for c in CRITERIA if (v := getattr(rating, c)) is not None}
    return marks or None


def mean_of(rating: StoreRating) -> float:
    if rating.stars is not None:
        return float(rating.stars)
    marks = criteria_of(rating)
    if not marks:
        raise ValueError("a rating has stars or its four criteria")
    return sum(marks.values()) / len(marks)


def stars_of(rating: StoreRating) -> int:
    return int(mean_of(rating) + 0.5)


def mean4_sql():
    return (
        StoreRating.matches_photos
        + StoreRating.delivery_time
        + StoreRating.communication
        + StoreRating.packaging
    ) / 4.0


def mark_sql():
    return func.coalesce(cast(StoreRating.stars, Numeric), mean4_sql())


def photo_state(photo: dict[str, Any]) -> Literal["waiting", "shown", "hidden"]:
    if photo.get("hidden"):
        return "hidden"
    return "shown" if photo.get("checked") else "waiting"


def photo_ids(rating: StoreRating, *states: str) -> list[uuid.UUID]:
    return [uuid.UUID(str(p["media_id"])) for p in rating.photos or [] if photo_state(p) in states]


SHOWN_PHOTO = "$[*] ? (@.checked == true && (!exists(@.hidden) || @.hidden == false))"


def has_shown_photo_sql():
    return func.jsonb_path_exists(StoreRating.photos, literal_column(f"'{SHOWN_PHOTO}'::jsonpath"))
