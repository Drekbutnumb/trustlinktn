"""The assistant says a day in the reader's language, never as an ISO date."""

from datetime import date

from app.core.tz import tunis_today
from app.services.ai.assistant import UserState, day_words

TODAY = date(2026, 10, 16)


def test_day_words_in_each_language():
    assert day_words("2026-10-26", "fr", TODAY) == "26 octobre"
    assert day_words("2026-10-26", "en", TODAY) == "26 October"
    assert day_words("2026-10-26", "ar", TODAY) == "26 أكتوبر"
    assert day_words("2027-01-03", "fr", TODAY) == "3 janvier 2027"  # another year: said
    assert day_words("2026-10-26", "de", TODAY) == "26 October"  # unknown language: English
    assert day_words(None, "fr", TODAY) == "-"


def test_state_lines_use_words():
    year = tunis_today().year
    state = UserState(
        filed=[
            {"id": "1", "title": "Robe", "status": "awaiting_response", "deadline": f"{year}-10-26"}
        ],
        filed_count=1,
        replies_due=[{"id": "2", "title": "Sac", "deadline": f"{year}-11-02"}],
    )
    lines = state.lines("fr")
    assert any("(échéance 2 novembre)" in line for line in lines)
    assert any("(échéance de réponse 26 octobre)" in line for line in lines)
    assert not any(f"{year}-" in line for line in lines)
