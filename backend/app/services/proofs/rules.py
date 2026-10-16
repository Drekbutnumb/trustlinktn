"""The proof locker's pure rules (no database): what a recording's server times say, and how a
purchase's words are cleaned. The phone app and the website mirror them (`frontend/src/features/
proofs/rules.ts`); the server decides.

A recording is trusted for its server times when:
- it was asked to upload within `max_seconds + grace` of the session's start (`upload_in_time`);
- its bytes reached the server before the session expired (`complete_in_time`);
- the video itself is not longer than the time the camera could have been on, the server's
  window plus the grace (`fits_window`): a longer video was filmed before the session opened.
"""

from datetime import datetime


def window_seconds(started_at: datetime, stopped_at: datetime) -> float:
    """The seconds between the server's start and the server's end of a recording."""
    return max(0.0, (stopped_at - started_at).total_seconds())


def upload_in_time(started_at: datetime, now: datetime, max_seconds: int, grace: int) -> bool:
    """The browser asks for the upload no later than the longest recording plus the slack."""
    return window_seconds(started_at, now) <= max_seconds + grace


def complete_in_time(expires_at: datetime, now: datetime) -> bool:
    return now <= expires_at


def fits_window(
    duration_seconds: float | None, started_at: datetime, stopped_at: datetime, grace: int
) -> bool | None:
    """Is the video no longer than the time between the server's start and end (plus the
    slack)? None while its length is not read yet (the worker reads it) or unreadable."""
    if duration_seconds is None or duration_seconds < 0:
        return None
    return duration_seconds <= window_seconds(started_at, stopped_at) + grace


def clean_text(value: str | None, max_chars: int) -> str | None:
    """Spaces squeezed, empty = None, cut to `max_chars` (a purchase's label or note)."""
    if value is None:
        return None
    text = value.strip()
    if not text:
        return None
    return text[:max_chars]


def clean_label(value: str | None, max_chars: int) -> str | None:
    """A label is one line: inner runs of spaces and line breaks become one space."""
    if value is None:
        return None
    return clean_text(" ".join(value.split()), max_chars)
