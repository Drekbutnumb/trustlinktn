"""The AI admin pages' texts as codes + values (the screens word them in fr / ar / en): a model
version's note (services/ai/training.py) and the watcher briefing's facts (watcher.py)."""

from app.models.ai import AiModel
from app.services.ai import training, watcher


def version(notes: str | None, **metrics) -> AiModel:
    return AiModel(name="claim_type", version=2, samples=10, metrics=metrics, notes=notes)


def test_a_stored_note_is_returned_as_stored():
    params = {"event": "nightly", "macro_f1": 0.7612, "compared_macro_f1": 0.7598}
    row = version("whatever", note={"code": "activated", "params": params})
    assert training.note_of(row) == ("activated", params)


def test_an_older_english_note_is_read_back_into_a_code():
    row = version(
        "nightly: activated: macro-F1 0.76 vs 0.76 (v1)",
        macro_f1=0.7612,
        compared_with={"version": 1, "macro_f1": 0.7598},
    )
    assert training.note_of(row) == (
        "activated",
        {
            "event": "nightly",
            "macro_f1": 0.7612,
            "compared_macro_f1": 0.7598,
            "compared_version": 1,
        },
    )
    kept = version("dashboard: kept inactive: macro-F1 0.70 < 0.80 (v3)")
    assert training.note_of(kept) == (
        "kept_inactive",
        {"event": "dashboard", "macro_f1": 0.7, "compared_macro_f1": 0.8, "compared_version": 3},
    )
    assert training.note_of(version("first use: first version")) == (
        "first_version",
        {"event": "first_use"},
    )
    assert training.note_of(version("command line: first version"))[1] == {"event": "command_line"}
    assert training.note_of(version("first version")) == ("first_version", {})
    assert training.note_of(version("written by hand")) == (None, {})
    assert training.note_of(version(None)) == (None, {})


def test_events_and_english_words():
    assert training.event_code("first use") == "first_use"
    assert training.event_code("nightly") == "nightly"
    assert training.event_code("command_line") == "command_line"
    assert training.event_code("A Test!") == "a_test"
    assert training.event_code("  ") is None and training.event_code(None) is None
    p = {"macro_f1": 0.8612, "compared_macro_f1": 0.84, "compared_version": 2}
    assert training.note_text("activated", p) == "activated: macro-F1 0.86 vs 0.84 (v2)"
    assert training.note_text("kept_inactive", p) == "kept inactive: macro-F1 0.86 < 0.84 (v2)"
    assert training.note_text("first_version", {}) == "first version"
    assert training.note_text("no_new_data", {}) == "no new data since the active version"
    assert training.note_text("already_active", {}) == "already active"
    assert set(training.NOTE_CODES) >= {"first_version", "activated", "kept_inactive"}


STATS = {
    "claims_filed_24h": 3,
    "fast_tracked_24h": 1,
    "claims_waiting_review": 2,
    "oldest_waiting_hours": 21,
    "waiting_final_review": 1,
    "posts_24h": 4,
    "comments_24h": 5,
    "open_content_reports": {"user": 1, "ai": 2},
    "open_alerts": {"claim_spike:attention": 1, "claims_backlog:info": 2},
    "open_attention_alerts": 1,
}


def test_the_briefing_facts_are_codes_with_their_values():
    items = watcher.rules_items(STATS)
    assert [i["code"] for i in items] == [
        "alerts_attention",
        "claims_waiting",
        "final_review_waiting",
        "content_reports",
        "last_24h",
    ]
    assert items[0]["params"] == {"n": 1, "kinds": ["claim_spike"]}
    assert items[1]["params"] == {"n": 2, "oldest_hours": 21}
    assert items[3]["params"] == {"n": 3, "ai": 2}
    assert items[4]["params"] == {"claims": 3, "fast_tracked": 1, "posts": 4, "comments": 5}
    assert all(i["code"] in watcher.BRIEF_CODES for i in items)
    assert watcher.rules_lines(STATS) == [
        "1 watcher alert(s) need attention: claim spike.",
        "2 claim(s) wait for review, the oldest for 21 h.",
        "1 fast-tracked claim(s) wait for the final review.",
        "3 open content report(s) (2 from the AI).",
        "Last 24 h: 3 claim(s) filed (1 fast-tracked), 4 post(s), 5 comment(s).",
    ]


def test_a_calm_briefing_says_so_first():
    calm = {
        **STATS,
        "claims_waiting_review": 0,
        "oldest_waiting_hours": None,
        "waiting_final_review": 0,
        "open_content_reports": {},
        "open_alerts": {},
        "open_attention_alerts": 0,
    }
    assert [i["code"] for i in watcher.rules_items(calm)] == ["calm", "last_24h"]
    assert watcher.rules_lines(calm)[0] == "Nothing needs attention right now."
