import types
import uuid
from datetime import date

from app.services.ai.checks import _dates_by_file, _kind_matches, _Material
from tests.db.test_claims import BUYER, jpeg, upload

INCIDENT = date(2026, 11, 19)
CHAT_LINES = ("shildaa_fashion_store", "Business chat", "JUL18,2023", "Fama hedhi xs !")
CHAT = "\n".join((*CHAT_LINES, "Taille S", "Disponible", "Nheb nakhoha"))


def ev(kind, **kw):
    base = {
        "id": uuid.uuid4(),
        "kind_code": kind,
        "mime": "image/png",
        "processing_status": "done",
        "exif": None,
        "ocr_text": None,
        "extracted_fields": None,
        "width": 1170,
        "height": 2532,
        "sha256": uuid.uuid4().bytes,
    }
    return types.SimpleNamespace(**{**base, **kw})


def material(*evidence):
    claim = types.SimpleNamespace(incident_date=INCIDENT)
    return _Material(claim, [], list(evidence))


async def test_a_screenshot_in_the_item_photo_slot_fails_the_kind_check(session):
    chat = ev("chat_screenshot", ocr_text=CHAT)
    photo = ev("item_photo", ocr_text=CHAT)
    c = await _kind_matches(session, material(chat, photo))
    assert c.passed is False and c.detail_code == "kind_mismatch"
    assert c.evidence_ids == [str(photo.id)]
    assert c.detail_params == {"screenshots": 1, "twice": 0}


async def test_the_same_file_twice_fails_the_kind_check(session):
    same = uuid.uuid4().bytes
    chat = ev("chat_screenshot", ocr_text=CHAT, sha256=same)
    copy = ev("item_photo", ocr_text="", sha256=same, exif={"exif": {"Make": "x"}})
    c = await _kind_matches(session, material(chat, copy))
    assert c.passed is False
    assert c.detail_params == {"screenshots": 0, "twice": 1}
    assert set(c.evidence_ids) == {str(chat.id), str(copy.id)}


async def test_a_real_photo_passes_and_no_photo_means_not_run(session):
    photo = ev("item_photo", ocr_text="ZARA", exif={"exif": {"Make": "Samsung"}})
    assert (await _kind_matches(session, material(photo))).passed is True
    assert (await _kind_matches(session, material(ev("chat_screenshot")))).passed is None


async def test_dates_by_file_tells_the_moderator_each_files_date_without_weight(session):
    chat = ev("chat_screenshot", ocr_text=CHAT)
    photo = ev("item_photo", exif={"exif": {"DateTimeOriginal": "2026:11:20 10:00:00"}})
    c = await _dates_by_file(session, material(chat, photo))
    assert c.passed is False and c.detail_code == "file_dates_far"
    assert c.evidence_ids == [str(chat.id)]
    files = {f["evidence_id"]: f for f in c.data["files"]}
    assert files[str(chat.id)]["read"] == "2023-07-18"
    assert files[str(chat.id)]["read_gap_days"] == (date(2023, 7, 18) - INCIDENT).days
    assert files[str(photo.id)]["taken"] == "2026-11-20"
    assert files[str(photo.id)]["taken_gap_days"] == 1


async def test_a_photo_taken_before_the_incident_is_pointed_out(session):
    photo = ev("item_photo", exif={"exif": {"DateTimeOriginal": "2026:09:01 10:00:00"}})
    c = await _dates_by_file(session, material(photo))
    assert c.passed is False and c.evidence_ids == [str(photo.id)]
    near = ev("item_photo", exif={"exif": {"DateTimeOriginal": "2026:11:18 10:00:00"}})
    assert (await _dates_by_file(session, material(near))).passed is True
    assert (await _dates_by_file(session, material(ev("item_photo")))).passed is None


async def test_complete_names_your_own_earlier_copy_of_the_same_file(api, signup):
    headers, _ = await signup(BUYER)
    data = jpeg(b"the same chat screenshot" * 6)
    first = await upload(api, headers, data=data)
    assert first.status_code == 200 and first.json()["same_as_id"] is None
    second = await upload(api, headers, kind="item_photo", data=data)
    assert second.status_code == 200
    assert second.json()["same_as_id"] == first.json()["id"]
    other = await upload(api, headers, data=jpeg(b"another picture" * 6))
    assert other.json()["same_as_id"] is None
