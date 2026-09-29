from datetime import UTC, date, datetime

import app.core.tz as tz


def clock(at: datetime):
    class Clock(datetime):
        @classmethod
        def now(cls, tzinfo=None):
            return at.astimezone(tzinfo)

    return Clock


def test_tunisian_day_starts_an_hour_before_utc(monkeypatch):
    monkeypatch.setattr(tz, "datetime", clock(datetime(2026, 9, 29, 23, 30, tzinfo=UTC)))
    assert tz.tunis_today() == date(2026, 9, 30)
    monkeypatch.setattr(tz, "datetime", clock(datetime(2026, 9, 29, 22, 59, tzinfo=UTC)))
    assert tz.tunis_today() == date(2026, 9, 29)
