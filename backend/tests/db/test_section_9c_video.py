"""Section 9c, part H: video evidence (metadata, still frames, face suggestions).

The worker reads an uploaded video with OpenCV: duration / size / frame rate, `video_keyframes`
still frames (first, evenly spaced, last) kept as private files next to the original, and the face
detector's suggestions on each frame (a moderator confirms or rejects each; nothing is applied to
the video). A video OpenCV cannot read keeps working as before and never fails the job.

Hard rules under test: the frames and the faces are staff-only (the owner only sees the duration
and the size), nothing is published or masked without a moderator, and a video is published as-is
only when a moderator publishes it. Test videos are tiny coloured frames; people are invented."""

import io
import os

import cv2
import numpy as np
import pytest
from botocore.exceptions import ClientError
from PIL import Image
from sqlalchemy import func, select

from app.models.claims import Evidence, Redaction
from app.models.system import AuditLog, Setting
from app.services import imaging, video_evidence
from app.services.evidence_processing import process_evidence
from app.services.imaging import Box
from app.storage import create_s3_client
from tests.db.test_claims import claim_body
from tests.db.test_evidence_pipeline import BUYER, SELLER, make_staff, uploaded

pytestmark = pytest.mark.integration

FRAMES, FPS, SIZE = 25, 10.0, (160, 120)


def write_video(path, frames=FRAMES, fps=FPS, size=SIZE) -> bytes:
    """Frame i is blue = i * 8 (so a still frame says which frame it is), green 60."""
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, size)
    assert writer.isOpened()
    for i in range(frames):
        frame = np.zeros((size[1], size[0], 3), np.uint8)
        frame[:, :, 0] = min(255, i * 8)
        frame[:, :, 1] = 60
        writer.write(frame)
    writer.release()
    return path.read_bytes()


@pytest.fixture
def video(tmp_path) -> bytes:
    return write_video(tmp_path / "clip.mp4")


@pytest.fixture
def s3():
    return create_s3_client()


def blue_of(jpeg: bytes) -> int:
    img = Image.open(io.BytesIO(jpeg)).convert("RGB")
    return img.getpixel((img.width // 2, img.height // 2))[2]


def one_face_per_frame(monkeypatch):
    """The detector suggests one face on every frame (a real face is not drawn in tests)."""
    seen: list[tuple[int, int]] = []

    def fake(img):
        seen.append(img.size)
        return [Box(10, 20, 30, 40, 0.9)]

    monkeypatch.setattr(imaging, "detect_faces", fake)
    return seen


# ---------- reading a file (no database) ----------


def test_duration_label():
    label = video_evidence.duration_label
    assert (label(42.4), label(0), label(59.6), label(3725), label(None)) == (
        "0:42",
        "0:00",
        "1:00",
        "1:02:05",
        None,
    )


def test_the_file_is_read_for_its_metadata_and_still_frames(tmp_path, video):
    path = tmp_path / "clip.mp4"
    scan = video_evidence.scan_file(str(path), 6, 1280, 600.0, False)
    assert scan is not None
    assert (scan.frame_count, scan.fps, scan.duration_seconds) == (FRAMES, FPS, 2.5)
    assert (scan.width, scan.height, scan.truncated) == (*SIZE, False)
    frames = [k.frame for k in scan.keyframes]
    # the first, the last and evenly spaced ones between
    assert len(frames) == 6 and frames[0] == 0 and frames[-1] == FRAMES - 1
    assert frames == sorted(set(frames)) and frames[1] == 5
    assert [k.index for k in scan.keyframes] == list(range(6))
    for kf in scan.keyframes:
        assert kf.time_seconds == round(kf.frame / FPS, 3)
        assert (kf.width, kf.height) == SIZE and kf.faces == []
        assert abs(blue_of(kf.jpeg) - kf.frame * 8) < 20  # the frame it says it is


def test_a_short_video_gives_fewer_frames_and_a_one_frame_video_gives_one(tmp_path):
    write_video(tmp_path / "three.mp4", frames=3)
    scan = video_evidence.scan_file(str(tmp_path / "three.mp4"), 6, 1280, 600.0, False)
    assert [k.frame for k in scan.keyframes] == [0, 1, 2]
    write_video(tmp_path / "one.mp4", frames=1)
    scan = video_evidence.scan_file(str(tmp_path / "one.mp4"), 6, 1280, 600.0, False)
    assert [k.frame for k in scan.keyframes] == [0]
    scan = video_evidence.scan_file(str(tmp_path / "three.mp4"), 1, 1280, 600.0, False)
    assert [k.frame for k in scan.keyframes] == [0]


def test_large_frames_are_scaled_and_faces_are_in_the_stored_pixels(tmp_path, video, monkeypatch):
    seen = one_face_per_frame(monkeypatch)
    scan = video_evidence.scan_file(str(tmp_path / "clip.mp4"), 6, 80, 600.0, True)
    assert (scan.width, scan.height) == SIZE  # the video's own size
    assert {(k.width, k.height) for k in scan.keyframes} == {(80, 60)}  # the stored frames'
    assert set(seen) == {(80, 60)} and all(len(k.faces) == 1 for k in scan.keyframes)
    for kf in scan.keyframes:
        assert Image.open(io.BytesIO(kf.jpeg)).size == (80, 60)


def test_a_file_that_is_not_a_video_is_not_readable(tmp_path):
    junk = tmp_path / "junk.mp4"
    junk.write_bytes(b"\x00\x00\x00\x18ftypmp42" + os.urandom(4000))
    assert video_evidence.scan_file(str(junk), 6, 1280, 600.0, False) is None
    (tmp_path / "empty.mp4").write_bytes(b"")
    assert video_evidence.scan_file(str(tmp_path / "empty.mp4"), 6, 1280, 600.0, False) is None


def test_a_file_with_no_frame_count_is_counted_by_reading(tmp_path, video, monkeypatch):
    real = video_evidence._props
    monkeypatch.setattr(video_evidence, "_props", lambda cap: {**real(cap), "frame_count": 0})
    path = str(tmp_path / "clip.mp4")
    scan = video_evidence.scan_file(path, 6, 1280, 600.0, False)
    assert scan.frame_count == FRAMES and scan.truncated is False
    assert len(scan.keyframes) == 6 and scan.keyframes[0].frame == 0
    assert scan.keyframes[-1].frame == FRAMES - 1
    assert abs(blue_of(scan.keyframes[2].jpeg) - scan.keyframes[2].frame * 8) < 20
    # the scan stops after video_max_seconds_scanned: 1 s at 10 fps = the first 10 frames
    cut = video_evidence.scan_file(path, 6, 1280, 1.0, False)
    assert cut.frame_count == 10 and cut.truncated is True
    assert cut.keyframes[-1].frame == 9 and cut.duration_seconds == 1.0


def test_junk_header_values_count_as_unknown():
    class Cap:
        def __init__(self, fps):
            self.values = {
                cv2.CAP_PROP_FPS: fps,
                cv2.CAP_PROP_FRAME_COUNT: -1.0,
                cv2.CAP_PROP_FRAME_WIDTH: 640.0,
                cv2.CAP_PROP_FRAME_HEIGHT: float("inf"),
                cv2.CAP_PROP_FOURCC: 0.0,
            }

        def get(self, prop):
            return self.values[prop]

    props = video_evidence._props(Cap(float("nan")))
    assert (props["fps"], props["frame_count"], props["height"]) == (0.0, 0, 0)
    assert video_evidence._codec(0) is None and video_evidence._codec(877677894) == "FMP4"
    # a header claiming a billion frames a second
    assert video_evidence._props(Cap(1e9))["fps"] == 0.0


# ---------- the pipeline ----------


async def filed(api, signup, video_bytes, mime="video/mp4"):
    """A buyer's claim against SELLER with two screenshots and the video as the unboxing proof."""
    buyer, _ = await signup(BUYER)
    shots = [await uploaded(api, buyer, kind=k) for k in ("listing_screenshot", "chat_screenshot")]
    clip = await uploaded(api, buyer, data=video_bytes, kind="unboxing_video", mime=mime)
    body = claim_body([str(i) for i in (*shots, clip)], target={"type": "phone", "value": SELLER})
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text
    return buyer, clip, r.json()["id"], shots


async def process_all(session, s3, bucket, *ids):
    for ev_id in ids:
        await process_evidence(session, s3, bucket, ev_id)
    await session.commit()


async def evidence_in_thread(api, headers, claim_id, ev_id):
    r = await api.get(f"/api/v1/claims/{claim_id}", headers=headers)
    assert r.status_code == 200, r.text
    found = [e for entry in r.json()["entries"] for e in entry["evidence"] if e["id"] == str(ev_id)]
    assert len(found) == 1
    return found[0]


async def test_the_pipeline_keeps_the_facts_and_the_frames(
    api, signup, session, s3, test_bucket, video
):
    buyer, clip, claim_id, shots = await filed(api, signup, video)
    # before the worker ran: nothing about the video yet
    assert (await evidence_in_thread(api, buyer, claim_id, clip))["video"] is None
    await process_all(session, s3, test_bucket, clip, *shots)

    ev = await session.get(Evidence, clip)
    assert ev.processing_status == "done"
    facts = ev.extracted_fields["video"]
    assert facts["version"] == "video@v1" and "video_unreadable" not in facts
    assert (facts["duration_seconds"], facts["fps"], facts["frame_count"]) == (2.5, FPS, FRAMES)
    assert (facts["width"], facts["height"], facts["codec"]) == (*SIZE, "FMP4")
    assert facts["truncated"] is False and len(facts["keyframes"]) == 6
    # private files next to the original: never the published copy, never below the original's key
    assert ev.redacted_key is None and ev.storage_key == f"evidence/{ev.id}"
    for kf in facts["keyframes"]:
        assert kf["key"] == f"frames/{ev.id}/{kf['index']}.jpg"
        stored = s3.get_object(Bucket=test_bucket, Key=kf["key"])["Body"].read()
        assert abs(blue_of(stored) - kf["frame"] * 8) < 20
        assert s3.head_object(Bucket=test_bucket, Key=kf["key"])["ContentType"] == "image/jpeg"
    # the video has no image pixels: the blur editor's size and metadata stay empty
    assert (ev.width, ev.height, ev.phash) == (None, None, None)
    # the file's own metadata: ffprobe's facts when the machine has it (never coordinates)
    assert ev.exif is None or (ev.exif["source"] == "ffprobe" and "has_gps" in ev.exif)
    assert await session.scalar(select(func.count()).where(Redaction.evidence_id == clip)) == 0

    # the owner sees the duration and the size, no frame and no face
    mine = await evidence_in_thread(api, buyer, claim_id, clip)
    assert mine["video"] == {
        "duration_seconds": 2.5,
        "duration_label": "0:03",
        "width": SIZE[0],
        "height": SIZE[1],
        "fps": FPS,
        "frame_count": FRAMES,
        "unreadable": False,
    }
    assert "keyframes" not in mine and "faces" not in str(mine)
    # an image has no video facts
    assert (await evidence_in_thread(api, buyer, claim_id, shots[0]))["video"] is None


async def test_a_moderator_sees_the_frames_with_their_time(
    api, signup, session, s3, test_bucket, video
):
    buyer, clip, _, shots = await filed(api, signup, video)
    await process_all(session, s3, test_bucket, clip, *shots)
    mod = await make_staff(signup, session)

    review = (await api.get(f"/api/v1/moderation/evidence/{clip}", headers=mod)).json()
    assert review["processing_status"] == "done"
    assert (review["width"], review["height"]) == (None, None)
    assert review["metadata"] is None or review["metadata"]["source"] == "ffprobe"
    assert review["evidence"]["video"]["duration_label"] == "0:03"
    frames = review["keyframes"]
    assert [k["index"] for k in frames] == list(range(6))
    assert frames[0]["time_seconds"] == 0.0 and frames[-1]["time_seconds"] == 2.4
    assert frames[0]["time_label"] == "0:00"
    assert all((k["width"], k["height"]) == SIZE and k["faces"] == [] for k in frames)
    assert all(f"frames/{clip}/{k['index']}.jpg" in k["url"] for k in frames)
    # the audited link of the original is the same access: one audit row per review
    viewed = select(func.count()).where(AuditLog.action == "evidence.view_original")
    assert await session.scalar(viewed) == 1
    # an image's review has no frames
    assert (await api.get(f"/api/v1/moderation/evidence/{shots[0]}", headers=mod)).json()[
        "keyframes"
    ] == []
    # the owner can never read the review (staff only)
    assert (await api.get(f"/api/v1/moderation/evidence/{clip}", headers=buyer)).status_code == 403


async def test_faces_are_suggestions_a_moderator_decides(
    api, signup, session, s3, test_bucket, video, monkeypatch
):
    one_face_per_frame(monkeypatch)
    buyer, clip, _, shots = await filed(api, signup, video)
    await process_all(session, s3, test_bucket, clip, *shots)
    mod = await make_staff(signup, session)
    base = f"/api/v1/moderation/evidence/{clip}"

    review = (await api.get(base, headers=mod)).json()
    faces = [(k["index"], f) for k in review["keyframes"] for f in k["faces"]]
    assert len(faces) == 6
    assert all(f["status"] == "suggested" and (f["x"], f["y"]) == (10, 20) for _, f in faces)
    listed = (await api.get("/api/v1/moderation/evidence/to-review", headers=mod)).json()
    assert {t["evidence"]["id"]: t["suggested_boxes"] for t in listed}[str(clip)] == 6

    # nothing is applied without a moderator: no box in the redactions, nothing published
    ev = await session.get(Evidence, clip)
    assert ev.redacted_key is None
    assert await session.scalar(select(func.count()).where(Redaction.evidence_id == clip)) == 0

    (i0, f0), (i1, f1) = faces[0], faces[1]
    url = f"{base}/keyframes/{{}}/faces/{{}}/decision"
    r = await api.post(url.format(i0, f0["id"]), json={"status": "confirmed"}, headers=mod)
    assert r.status_code == 200 and r.json()["status"] == "confirmed"
    r = await api.post(url.format(i1, f1["id"]), json={"status": "rejected"}, headers=mod)
    assert r.json()["status"] == "rejected" and r.json()["id"] == f1["id"]
    again = (await api.get(base, headers=mod)).json()["keyframes"]
    states = [f["status"] for k in again for f in k["faces"]]
    assert states.count("confirmed") == 1 and states.count("rejected") == 1
    assert states.count("suggested") == 4
    listed = (await api.get("/api/v1/moderation/evidence/to-review", headers=mod)).json()
    assert {t["evidence"]["id"]: t["suggested_boxes"] for t in listed}[str(clip)] == 4
    decided = await session.scalar(
        select(func.count()).where(AuditLog.action == "video.face.decide")
    )
    assert decided == 2
    fields = (await session.get(Evidence, clip, populate_existing=True)).extracted_fields
    assert fields["video"]["keyframes"][0]["faces"][0]["reviewed_by"] is not None

    # wrong ids and wrong people
    assert (
        await api.post(url.format(99, f0["id"]), json={"status": "confirmed"}, headers=mod)
    ).status_code == 404
    other = "00000000-0000-4000-8000-000000000000"
    assert (
        await api.post(url.format(i0, other), json={"status": "confirmed"}, headers=mod)
    ).status_code == 404
    bad = await api.post(url.format(i0, f0["id"]), json={"status": "suggested"}, headers=mod)
    assert bad.status_code == 422
    owner = await api.post(url.format(i0, f0["id"]), json={"status": "rejected"}, headers=buyer)
    assert owner.status_code == 403
    image = f"/api/v1/moderation/evidence/{shots[0]}/keyframes/0/faces/{f0['id']}/decision"
    assert (await api.post(image, json={"status": "rejected"}, headers=mod)).status_code == 404
    reported_mod = await make_staff(signup, session, phone=SELLER)  # owns the reported number
    r = await api.post(url.format(i0, f0["id"]), json={"status": "rejected"}, headers=reported_mod)
    assert r.status_code == 403 and r.json()["error"]["code"] == "conflict_of_interest"

    # the video is published as-is by a moderator; the decisions do not change the file
    assert (await api.post(f"{base}/publish", headers=mod)).status_code == 200
    ev = await session.get(Evidence, clip, populate_existing=True)
    original = s3.get_object(Bucket=test_bucket, Key=ev.storage_key)["Body"].read()
    published = s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read()
    assert published == original == video


async def test_reprocessing_keeps_what_a_moderator_decided(
    api, signup, session, s3, test_bucket, video, monkeypatch
):
    one_face_per_frame(monkeypatch)
    _, clip, _, shots = await filed(api, signup, video)
    await process_all(session, s3, test_bucket, clip, *shots)
    mod = await make_staff(signup, session)
    first = (await api.get(f"/api/v1/moderation/evidence/{clip}", headers=mod)).json()
    kept = first["keyframes"][2]["faces"][0]
    r = await api.post(
        f"/api/v1/moderation/evidence/{clip}/keyframes/2/faces/{kept['id']}/decision",
        json={"status": "confirmed"},
        headers=mod,
    )
    assert r.status_code == 200

    # the admin's "reprocess" puts the evidence back to pending and the job runs again
    ev = await session.get(Evidence, clip, populate_existing=True)
    ev.processing_status = "pending"
    await session.commit()
    assert await process_evidence(session, s3, test_bucket, clip) == "done"
    await session.commit()

    second = (await api.get(f"/api/v1/moderation/evidence/{clip}", headers=mod)).json()
    assert [len(k["faces"]) for k in second["keyframes"]] == [1] * 6  # no duplicates
    assert second["keyframes"][2]["faces"][0]["id"] == kept["id"]  # the decided face stays
    assert second["keyframes"][2]["faces"][0]["status"] == "confirmed"
    others = [k["faces"][0] for i, k in enumerate(second["keyframes"]) if i != 2]
    old_ids = {k["faces"][0]["id"] for i, k in enumerate(first["keyframes"]) if i != 2}
    assert all(f["status"] == "suggested" for f in others)
    assert not old_ids & {f["id"] for f in others}  # the undecided ones were replaced


async def test_fewer_frames_on_a_new_run_delete_the_old_ones(
    api, signup, session, s3, test_bucket, video
):
    _, clip, _, shots = await filed(api, signup, video)
    await process_all(session, s3, test_bucket, clip, *shots)
    last = f"frames/{clip}/5.jpg"
    assert s3.head_object(Bucket=test_bucket, Key=last)

    session.add(Setting(key="video_keyframes", value=2))
    ev = await session.get(Evidence, clip, populate_existing=True)
    ev.processing_status = "pending"
    await session.commit()
    assert await process_evidence(session, s3, test_bucket, clip) == "done"
    await session.commit()
    ev = await session.get(Evidence, clip, populate_existing=True)
    assert [k["frame"] for k in ev.extracted_fields["video"]["keyframes"]] == [0, FRAMES - 1]
    assert s3.head_object(Bucket=test_bucket, Key=f"frames/{clip}/1.jpg")
    with pytest.raises(ClientError):
        s3.head_object(Bucket=test_bucket, Key=last)


async def test_an_unreadable_video_keeps_working_as_before(api, signup, session, s3, test_bucket):
    junk = b"\x00\x00\x00\x18ftypmp42" + os.urandom(4000)
    buyer, clip, claim_id, shots = await filed(api, signup, junk)
    await process_all(session, s3, test_bucket, clip, *shots)

    ev = await session.get(Evidence, clip)
    assert ev.processing_status == "skipped"  # as before: nothing was read, no failure
    assert ev.extracted_fields["video"] == {"version": "video@v1", "video_unreadable": True}
    mine = await evidence_in_thread(api, buyer, claim_id, clip)
    assert mine["video"]["unreadable"] is True and mine["video"]["duration_seconds"] is None
    mod = await make_staff(signup, session)
    review = (await api.get(f"/api/v1/moderation/evidence/{clip}", headers=mod)).json()
    assert review["keyframes"] == [] and review["evidence"]["video"]["unreadable"] is True
    # published as-is once a moderator looked at it
    assert (
        await api.post(f"/api/v1/moderation/evidence/{clip}/publish", headers=mod)
    ).status_code == 200
    ev = await session.get(Evidence, clip, populate_existing=True)
    assert s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read() == junk


async def test_a_failure_while_reading_never_fails_the_job(
    api, signup, session, s3, test_bucket, video, monkeypatch
):
    def broken(*args):
        raise RuntimeError("the decoder crashed")

    monkeypatch.setattr(video_evidence, "scan_file", broken)
    buyer, clip, claim_id, _ = await filed(api, signup, video)
    assert await process_evidence(session, s3, test_bucket, clip) == "skipped"
    await session.commit()
    ev = await session.get(Evidence, clip)
    assert ev.processing_status == "skipped"
    assert ev.extracted_fields["video"]["video_unreadable"] is True
    assert (await evidence_in_thread(api, buyer, claim_id, clip))["video"]["unreadable"] is True


async def test_a_quicktime_video_is_read_too(api, signup, session, s3, test_bucket, tmp_path):
    clip_bytes = write_video(tmp_path / "phone.mp4", frames=12)
    _, clip, _, _ = await filed(api, signup, clip_bytes, mime="video/quicktime")
    assert await process_evidence(session, s3, test_bucket, clip) == "done"
    await session.commit()
    ev = await session.get(Evidence, clip)
    assert ev.extracted_fields["video"]["frame_count"] == 12
    assert len(ev.extracted_fields["video"]["keyframes"]) == 6
