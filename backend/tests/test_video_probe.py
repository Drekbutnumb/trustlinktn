"""A video's own metadata through ffprobe (services/video_evidence.py): the date, the device, the
rotation and whether it carries a GPS position — never the coordinates."""

import os
import shutil
import subprocess

import pytest

from app.services import video_evidence

PHONE_VIDEO = {
    "format": {
        "tags": {
            "creation_time": "2026-10-01T10:00:00.000000Z",
            "com.apple.quicktime.make": "Apple",
            "com.apple.quicktime.model": "iPhone 13",
            "com.apple.quicktime.location.ISO6709": "+36.8065+010.1815+010.000/",
            "com.apple.quicktime.software": "17.4",
        }
    },
    "streams": [
        {"codec_type": "audio"},
        {"codec_type": "video", "side_data_list": [{"rotation": -90}]},
    ],
}


def test_the_metadata_kept_never_holds_the_coordinates():
    facts = video_evidence.probe_facts(PHONE_VIDEO)
    assert facts == {
        "source": "ffprobe",
        "created": "2026-10-01T10:00:00.000000Z",
        "device": "Apple iPhone 13",
        "software": "17.4",
        "rotation": -90,
        "has_gps": True,
    }
    assert "36.8065" not in str(facts) and "010.1815" not in str(facts)


def test_an_android_rotate_tag_and_no_position():
    data = {
        "format": {"tags": {"com.android.manufacturer": "samsung", "com.android.model": "SM-A546"}},
        "streams": [{"codec_type": "video", "tags": {"rotate": "90"}}],
    }
    facts = video_evidence.probe_facts(data)
    assert (facts["device"], facts["rotation"], facts["has_gps"]) == ("samsung SM-A546", 90, False)
    assert video_evidence.probe_facts({}) == {
        "source": "ffprobe",
        "created": None,
        "device": None,
        "software": None,
        "rotation": None,
        "has_gps": False,
    }


def _ffmpeg() -> str | None:
    probe = video_evidence.ffprobe_bin()
    if probe is None:
        return None
    sibling = os.path.join(os.path.dirname(probe), "ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    return sibling if os.path.isfile(sibling) else shutil.which("ffmpeg")


def test_a_real_file_read_by_ffprobe(tmp_path):
    ffmpeg = _ffmpeg()
    if ffmpeg is None:
        pytest.skip("no ffmpeg / ffprobe on this machine")
    out = tmp_path / "clip.mp4"
    subprocess.run(
        [
            ffmpeg,
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=1:size=64x64:rate=10",
            "-metadata",
            "creation_time=2026-10-01T10:00:00Z",
            "-metadata",
            "location=+36.8065+010.1815/",
            "-y",
            str(out),
        ],
        check=True,
        timeout=60,
    )
    facts = video_evidence.probe_file(str(out))
    assert facts is not None and facts["created"].startswith("2026-10-01T10:00:00")
    assert facts["has_gps"] is True and "36.8065" not in str(facts)
    assert video_evidence.probe_file(str(tmp_path / "missing.mp4")) is None
