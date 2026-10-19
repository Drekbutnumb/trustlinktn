from datetime import datetime


def window_seconds(started_at: datetime, stopped_at: datetime) -> float:
    return max(0.0, (stopped_at - started_at).total_seconds())


def upload_in_time(started_at: datetime, now: datetime, max_seconds: int, grace: int) -> bool:
    return window_seconds(started_at, now) <= max_seconds + grace


def complete_in_time(expires_at: datetime, now: datetime) -> bool:
    return now <= expires_at


def fits_window(
    duration_seconds: float | None, started_at: datetime, stopped_at: datetime, grace: int
) -> bool | None:
    if duration_seconds is None or duration_seconds < 0:
        return None
    return duration_seconds <= window_seconds(started_at, stopped_at) + grace


def clean_text(value: str | None, max_chars: int) -> str | None:
    if value is None:
        return None
    text = value.strip()
    if not text:
        return None
    return text[:max_chars]


def clean_label(value: str | None, max_chars: int) -> str | None:
    if value is None:
        return None
    return clean_text(" ".join(value.split()), max_chars)
