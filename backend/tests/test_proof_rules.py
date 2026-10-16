"""The proof locker's pure rules (services/proofs/rules.py) and the recorder's mime cleaning."""

from datetime import UTC, datetime, timedelta

from app.services.evidence import sniff_matches
from app.services.proofs import rules
from app.services.proofs.recorder import base_mime

T0 = datetime(2026, 10, 16, 10, 0, tzinfo=UTC)


def at(seconds: float) -> datetime:
    return T0 + timedelta(seconds=seconds)


def test_window_is_never_negative():
    assert rules.window_seconds(T0, at(42.5)) == 42.5
    assert rules.window_seconds(at(5), T0) == 0.0


def test_upload_must_come_within_the_longest_recording_plus_the_slack():
    assert rules.upload_in_time(T0, at(120), 120, 20)
    assert rules.upload_in_time(T0, at(140), 120, 20)
    assert not rules.upload_in_time(T0, at(140.5), 120, 20)


def test_completion_waits_until_the_session_expires():
    assert rules.complete_in_time(at(900), at(899))
    assert rules.complete_in_time(at(900), at(900))
    assert not rules.complete_in_time(at(900), at(901))


def test_a_video_longer_than_the_server_window_does_not_fit():
    assert rules.fits_window(30, T0, at(31), 20) is True
    assert rules.fits_window(51, T0, at(31), 20) is True  # within the slack
    assert rules.fits_window(52, T0, at(31), 20) is False  # filmed before the session opened
    assert rules.fits_window(None, T0, at(31), 20) is None  # length not read yet
    assert rules.fits_window(-1, T0, at(31), 20) is None


def test_words_are_cleaned():
    assert rules.clean_text("  a note \n with lines ", 100) == "a note \n with lines"
    assert rules.clean_text("   ", 100) is None
    assert rules.clean_text(None, 100) is None
    assert rules.clean_text("abcdef", 3) == "abc"
    assert rules.clean_label(" Robe  noire,\n taille M ", 120) == "Robe noire, taille M"
    assert rules.clean_label("x" * 200, 120) == "x" * 120


def test_media_recorder_mimes_lose_their_codecs():
    assert base_mime("video/webm;codecs=vp9,opus") == "video/webm"
    assert base_mime(" Video/MP4 ") == "video/mp4"


def test_webm_is_sniffed_by_its_ebml_header():
    assert sniff_matches("video/webm", b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81")
    assert not sniff_matches("video/webm", b"\x00\x00\x00\x18ftypmp42")
