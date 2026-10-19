from datetime import date, datetime, timedelta, timezone

TIMEZONE = "Africa/Tunis"
TUNIS = timezone(timedelta(hours=1), TIMEZONE)


def tunis_today() -> date:
    return datetime.now(TUNIS).date()
