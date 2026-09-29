"""Tunisian time. Days users see or type (claim dates, charts) are Tunisian days: between
midnight and 1 AM in Tunisia the UTC date is still yesterday."""

from datetime import date, datetime, timedelta, timezone

TIMEZONE = "Africa/Tunis"
TUNIS = timezone(timedelta(hours=1), TIMEZONE)  # UTC+1, no DST; Windows has no tz database


def tunis_today() -> date:
    return datetime.now(TUNIS).date()
