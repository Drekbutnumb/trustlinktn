import hashlib
import io
import uuid

import pytest
from PIL import Image
from sqlalchemy import select

from app.models.claims import Evidence, Redaction
from app.models.system import Setting
from app.services import embeddings, evidence_processing
from app.services.evidence_processing import process_evidence
from app.services.imaging import Box
from app.services.ocr import OcrWord, phone_spans, phones_in_text
from app.services.ocr_masks import MaskRules, label_of, propose
from app.storage import create_s3_client
from tests.db.test_claims import claim_body
from tests.db.test_evidence_pipeline import BUYER, SELLER, make_staff, uploaded

pytestmark = pytest.mark.integration

RULES = MaskRules(
    labels=frozenset({"phone", "email", "handle", "address"}),
    margin=4,
    phone_max_lines=3,
    strong=("rue", "avenue", "boulevard", "impasse", "شارع"),
    weak=("route", "cite", "imm", "bloc", "place"),
    address_labels=("adresse", "address", "عنوان"),
    fillers=("de", "livraison", "client"),
)


def words(*lines: tuple[str, int, int] | tuple[str, int, int, int]) -> list[OcrWord]:
    return [
        OcrWord(f"w{i}", text, Box(x, y, rest[0] if rest else 200, 30, 0.9))
        for i, (text, x, y, *rest) in enumerate(lines)
    ]


def found(lines, width=800, height=600, rules=RULES):
    return [(p.label, p.kind, p.lines) for p in propose(lines, width, height, rules)]


def test_phone_spans_say_where_each_number_stands():
    text = "Tel +216 22 123 456 ou 98.765.432, merci"
    spans = phone_spans(text)
    assert [(p, text[s:e]) for s, e, p in spans] == [
        ("+21622123456", "+216 22 123 456"),
        ("+21698765432", "98.765.432"),
    ]
    twice = "22 123 456 puis 22 123 456"
    assert len(phone_spans(twice)) == 2 and phones_in_text(twice) == ["+21622123456"]
    assert phone_spans("on 2026-09-12 for 85 DT") == [] and phone_spans(None) == []


def test_a_number_in_one_line_gets_its_line_with_a_margin():
    out = propose(words(("Tel +216 22 123 456", 10, 50)), 800, 600, RULES)
    [p] = out
    assert (p.label, p.kind) == ("phone", "phone")
    assert (p.box.x, p.box.y, p.box.w, p.box.h) == (6, 46, 208, 38)


def test_the_box_stays_inside_the_image():
    [p] = propose(words(("98 765 432", 0, 0, 200)), 203, 31, RULES)
    assert (p.box.x, p.box.y) == (0, 0) and p.box.x + p.box.w == 203 and p.box.y + p.box.h == 31
    assert propose(words(("98 765 432", 500, 500)), 100, 100, RULES) == []


def test_a_number_written_over_two_lines_is_one_box():
    lines = words(("Appelez +216 22", 10, 100), ("123 456 svp", 10, 135))
    [p] = propose(lines, 800, 600, RULES)
    assert (p.label, p.lines) == ("phone", (0, 1))
    assert (p.box.x, p.box.y, p.box.w, p.box.h) == (6, 96, 208, 73)


def test_digits_far_apart_or_from_unrelated_lines_are_not_joined():
    far = words(("Total 22 123", 10, 10), ("456 pieces", 10, 400))
    assert found(far) == []
    mixed = words(("ref 12 345", 10, 10), ("22 123 456", 10, 45))
    assert found(mixed) == [("phone", "phone", (1,))]


def test_an_email_a_handle_and_an_address_line():
    lines = words(
        ("contact: shop@example.tn", 10, 10),
        ("Instagram @bella_shop", 10, 50),
        ("12 rue Ibn Khaldoun, Ariana", 10, 90),
        ("Merci beaucoup", 10, 130),
    )
    assert found(lines) == [
        ("email", "other", (0,)),
        ("handle", "name", (1,)),
        ("address", "address", (2,)),
    ]
    assert [label_of("ocr", k) for k in ("other", "name", "address", "phone", "face")] == [
        "email",
        "handle",
        "address",
        "phone",
        None,
    ]
    assert label_of("moderator", "phone") is None and label_of("face_detector", "face") is None


def test_what_looks_like_one_but_is_not():
    lines = words(
        ("3 x @12.5 DT", 10, 10),
        ("Je suis en route", 10, 50),
        ("rue", 10, 90),
        ("Commande du 12/09/2026 total 85 DT", 10, 130),
    )
    assert found(lines) == []


def test_an_address_label_marks_its_text_or_the_next_line():
    same = words(("Adresse : Cité Ennasr 2, Ariana", 10, 10))
    assert found(same) == [("address", "address", (0,))]
    nextline = words(("Adresse de livraison :", 10, 10), ("Imm B bloc C app 4", 10, 45))
    assert found(nextline) == [("address", "address", (1,))]
    arabic = words(("شارع الحبيب بورقيبة 12", 10, 10))
    assert found(arabic) == [("address", "address", (0,))]
    assert found(words(("sur place demain", 10, 10), ("place 12", 10, 50))) == [
        ("address", "address", (1,))
    ]


def test_two_labels_on_the_same_words_give_one_box():
    lines = words(("Tel 22 123 456 shop@example.tn", 10, 10))
    assert found(lines) == [("phone", "phone", (0,))]


def test_a_label_can_be_left_out_by_the_settings():
    lines = words(("Tel 22 123 456", 10, 10), ("shop@example.tn", 10, 50))
    only_email = MaskRules(
        labels=frozenset({"email"}),
        margin=2,
        phone_max_lines=3,
        strong=(),
        weak=(),
        address_labels=(),
    )
    out = propose(lines, 800, 600, only_email)
    assert [(p.label, p.box.x) for p in out] == [("email", 8)]


LINES = [
    "Tel +216 98 765 432",
    "shop@example.tn",
    "@bella_shop",
    "12 rue Ibn Khaldoun, Ariana",
    "Merci",
]


class FakeOcr:
    name = "fake"

    def read(self, img) -> list[OcrWord]:
        return [
            OcrWord(f"w{i}", line, Box(10, 10 + 40 * i, 200, 30, 0.9))
            for i, line in enumerate(LINES)
        ]


@pytest.fixture(autouse=True)
def fake_engines(monkeypatch):
    monkeypatch.setattr(evidence_processing, "get_ocr_engine", lambda: FakeOcr())
    monkeypatch.setattr(embeddings, "embed", lambda img: None)


@pytest.fixture
def s3():
    return create_s3_client()


async def filed(api, signup, session, s3, test_bucket):
    buyer, _ = await signup(BUYER)
    ids = [
        await uploaded(api, buyer, kind=k)
        for k in ("listing_screenshot", "chat_screenshot", "item_photo")
    ]
    r = await api.post(
        "/api/v1/claims",
        json=claim_body([str(i) for i in ids], target={"type": "phone", "value": SELLER}),
        headers=buyer,
    )
    assert r.status_code == 201, r.text
    for ev_id in ids:
        assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    return ids[1]


async def ocr_boxes(session, ev_id: uuid.UUID) -> list[Redaction]:
    return list(
        await session.scalars(
            select(Redaction)
            .where(Redaction.evidence_id == ev_id, Redaction.source == "ocr")
            .order_by(Redaction.y)
        )
    )


async def test_processing_suggests_boxes_and_a_moderator_decides_each(
    api, signup, session, s3, test_bucket
):
    ev_id = await filed(api, signup, session, s3, test_bucket)
    boxes = await ocr_boxes(session, ev_id)
    assert [(b.kind, b.status, b.y) for b in boxes] == [
        ("phone", "suggested", 6),
        ("other", "suggested", 46),
        ("name", "suggested", 86),
        ("address", "suggested", 126),
    ]
    assert all(b.reviewed_by is None for b in boxes)
    ev = await session.get(Evidence, ev_id, populate_existing=True)
    assert ev.redacted_key is None

    mod = await make_staff(signup, session)
    base = f"/api/v1/moderation/evidence/{ev_id}"
    review = (await api.get(base, headers=mod)).json()
    mine = [r for r in review["redactions"] if r["source"] == "ocr"]
    assert [(r["label"], r["status"]) for r in mine] == [
        ("phone", "suggested"),
        ("email", "suggested"),
        ("handle", "suggested"),
        ("address", "suggested"),
    ]
    assert all(r["label"] is None for r in review["redactions"] if r["source"] != "ocr")

    r = await api.post(f"{base}/publish", headers=mod)
    assert r.json()["error"]["code"] == "unreviewed_redactions"

    decisions = {
        "phone": "confirmed",
        "email": "rejected",
        "handle": "rejected",
        "address": "confirmed",
    }
    for row in mine:
        r = await api.post(
            f"/api/v1/moderation/redactions/{row['id']}/decision",
            json={"status": decisions[row["label"]]},
            headers=mod,
        )
        assert r.status_code == 200 and r.json()["label"] == row["label"]
    after = (await api.get(base, headers=mod)).json()
    for row in after["redactions"]:
        if row["status"] == "suggested":
            await api.post(
                f"/api/v1/moderation/redactions/{row['id']}/decision",
                json={"status": "rejected"},
                headers=mod,
            )
    assert (await api.post(f"{base}/publish", headers=mod)).status_code == 200

    ev = await session.get(Evidence, ev_id, populate_existing=True)
    out = Image.open(
        io.BytesIO(s3.get_object(Bucket=test_bucket, Key=ev.redacted_key)["Body"].read())
    )
    rgb = out.convert("RGB")
    assert max(rgb.getpixel((100, 25))) < 20
    assert max(rgb.getpixel((100, 145))) < 20
    original = s3.get_object(Bucket=test_bucket, Key=ev.storage_key)["Body"].read()
    assert hashlib.sha256(original).digest() == ev.sha256


async def test_a_label_taken_out_of_the_settings_is_not_proposed(
    api, signup, session, s3, test_bucket
):
    session.add(Setting(key="redaction_ocr_labels", value=["email"]))
    await session.commit()
    ev_id = await filed(api, signup, session, s3, test_bucket)
    assert [(b.kind, b.status) for b in await ocr_boxes(session, ev_id)] == [("other", "suggested")]
