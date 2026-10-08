# Arabic letters are data here (shaping table, invented screenshots).
# ruff: noqa: RUF001
"""OCR benchmark: RapidOCR (today's engine) against PaddleOCR on a folder of screenshots.

Run from backend/:

    uv run python scripts/ocr_benchmark.py draw          # (re)draw the demo set
    uv run python scripts/ocr_benchmark.py run           # both engines on benchmarks/ocr/
    uv run python scripts/ocr_benchmark.py run --markdown out.md --json out.json

`draw` renders screenshots with the demo seed's drawing functions (app/demo/art.py: chat,
receipt, tracking and profile screenshots) into benchmarks/ocr/drawn/, with the exact text
drawn saved next to each image (same name, .txt). The texts are invented and mix what
Tunisian screenshots mix: Derja in Arabizi, Derja and Arabic in Arabic script, French, and
phone numbers written in many ways; a few images are "reposted" (smaller, recompressed).
Arabic is shaped and ordered right to left here (`visual`), because the demo's Pillow has
no text-layout engine (raqm).

`run` reads every image under the folder (subfolders too: put real screenshots in
benchmarks/ocr/real/, with a .txt of their text next to them when you know it) with each
engine and reports, per image and in total: time, characters found, Arabic / Latin /
digits found, phone numbers found (the project's rules, ocr.phones_in_text) and, when an
expected .txt sits next to the image, how much of it was read right:

- acc: 1 - (edit distance / length) between the expected text and what was read, both in
  reading order (top to bottom, left to right), spaces ignored, lowercase, Arabic
  presentation forms and Arabic-Indic digits folded (NFKC, 0-9).
- ar / lat / dig: the same on the Arabic letters only, the Latin letters only, the digits
  only (did the engine read that script at all).
- words: share of the expected words found as words (spaces matter here).
- phones: expected numbers found / expected, and numbers read that are not in the image.

Engines: "rapid", "paddle" (settings OCR_PADDLE_DET_MODEL / OCR_PADDLE_REC_MODEL), or
"paddle:<rec model>[:<det model>]" for another PaddleOCR model. An engine that isn't
installed is skipped with the reason. Nothing is stored: results go to the console and to
the --markdown / --json files you name.
"""

import argparse
import contextlib
import json
import re
import sys
import time
import unicodedata
from collections import defaultdict
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from PIL import Image, ImageDraw, ImageOps  # noqa: E402

from app.demo import art  # noqa: E402
from app.services.ocr import OcrWord, RapidOcr, phones_in_text  # noqa: E402

FOLDER = BACKEND / "benchmarks" / "ocr"
DRAWN = FOLDER / "drawn"
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}

# ---------- Arabic for Pillow without raqm: shaping + right-to-left order ----------

# Letter -> presentation forms (isolated, final, initial, medial); two forms = joins only
# to the letter before it.
_FORMS: dict[str, tuple[int, ...]] = {
    "ء": (0xFE80,),
    "آ": (0xFE81, 0xFE82),
    "أ": (0xFE83, 0xFE84),
    "ؤ": (0xFE85, 0xFE86),
    "إ": (0xFE87, 0xFE88),
    "ئ": (0xFE89, 0xFE8A, 0xFE8B, 0xFE8C),
    "ا": (0xFE8D, 0xFE8E),
    "ب": (0xFE8F, 0xFE90, 0xFE91, 0xFE92),
    "ة": (0xFE93, 0xFE94),
    "ت": (0xFE95, 0xFE96, 0xFE97, 0xFE98),
    "ث": (0xFE99, 0xFE9A, 0xFE9B, 0xFE9C),
    "ج": (0xFE9D, 0xFE9E, 0xFE9F, 0xFEA0),
    "ح": (0xFEA1, 0xFEA2, 0xFEA3, 0xFEA4),
    "خ": (0xFEA5, 0xFEA6, 0xFEA7, 0xFEA8),
    "د": (0xFEA9, 0xFEAA),
    "ذ": (0xFEAB, 0xFEAC),
    "ر": (0xFEAD, 0xFEAE),
    "ز": (0xFEAF, 0xFEB0),
    "س": (0xFEB1, 0xFEB2, 0xFEB3, 0xFEB4),
    "ش": (0xFEB5, 0xFEB6, 0xFEB7, 0xFEB8),
    "ص": (0xFEB9, 0xFEBA, 0xFEBB, 0xFEBC),
    "ض": (0xFEBD, 0xFEBE, 0xFEBF, 0xFEC0),
    "ط": (0xFEC1, 0xFEC2, 0xFEC3, 0xFEC4),
    "ظ": (0xFEC5, 0xFEC6, 0xFEC7, 0xFEC8),
    "ع": (0xFEC9, 0xFECA, 0xFECB, 0xFECC),
    "غ": (0xFECD, 0xFECE, 0xFECF, 0xFED0),
    "ف": (0xFED1, 0xFED2, 0xFED3, 0xFED4),
    "ق": (0xFED5, 0xFED6, 0xFED7, 0xFED8),
    "ك": (0xFED9, 0xFEDA, 0xFEDB, 0xFEDC),
    "ل": (0xFEDD, 0xFEDE, 0xFEDF, 0xFEE0),
    "م": (0xFEE1, 0xFEE2, 0xFEE3, 0xFEE4),
    "ن": (0xFEE5, 0xFEE6, 0xFEE7, 0xFEE8),
    "ه": (0xFEE9, 0xFEEA, 0xFEEB, 0xFEEC),
    "و": (0xFEED, 0xFEEE),
    "ى": (0xFEEF, 0xFEF0),
    "ي": (0xFEF1, 0xFEF2, 0xFEF3, 0xFEF4),
}
_LAM_ALEF = {
    "آ": (0xFEF5, 0xFEF6),
    "أ": (0xFEF7, 0xFEF8),
    "إ": (0xFEF9, 0xFEFA),
    "ا": (0xFEFB, 0xFEFC),
}
_MIRROR = str.maketrans("()[]{}<>«»", ")(][}{><»«")


def _joins_next(ch: str) -> bool:
    return len(_FORMS.get(ch, ())) == 4


def _shape(text: str) -> str:
    """Logical Arabic -> contextual presentation forms (still in logical order)."""
    out, i = [], 0
    while i < len(text):
        ch = text[i]
        before = _joins_next(text[i - 1]) if i else False
        if ch == "ل" and i + 1 < len(text) and text[i + 1] in _LAM_ALEF:
            out.append(chr(_LAM_ALEF[text[i + 1]][1 if before else 0]))
            i += 2
            continue
        forms = _FORMS.get(ch)
        if forms is None:
            out.append(ch)
        elif len(forms) == 1:
            out.append(chr(forms[0]))
        else:
            after = _joins_next(ch) and i + 1 < len(text) and text[i + 1] in _FORMS
            # isolated 0, final 1 (joined before), initial 2 (joined after), medial 3 (both)
            out.append(chr(forms[(1 if before else 0) + (2 if after else 0)]))
        i += 1
    return "".join(out)


def _is_arabic(ch: str) -> bool:
    """Arabic block or Arabic presentation forms (A and B)."""
    return 0x0600 <= ord(ch) <= 0x06FF or 0xFB50 <= ord(ch) <= 0xFEFC


def _bidi_class(ch: str) -> str:
    """Unicode bidi class, for the characters of the drawn set."""
    code = ord(ch)
    if "0" <= ch <= "9" or 0x06F0 <= code <= 0x06F9:
        return "EN"
    if 0x0660 <= code <= 0x0669:
        return "AN"
    if code == 0x060C:  # Arabic comma
        return "CS"
    if _is_arabic(ch):
        return "AL"
    if ch.isalpha():
        return "L"
    if ch in "+-":
        return "ES"
    if ch in ",.:/ ":
        return "CS"
    if ch in "%°$€#":
        return "ET"
    return "WS" if ch.isspace() else "ON"


def visual(text: str) -> str:
    """One line of logical text -> the characters a phone draws, left to right: Arabic
    shaped (joined letters) and ordered by the Unicode bidi algorithm (UAX #9, rules P2-P3,
    W2-W7, N1-N2, I1-I2, L1-L2, L4; one paragraph, no explicit embeddings). As on a phone,
    space-separated digit groups after Arabic words come out in reversed group order
    ("على 22 123 456" is drawn "456 123 22 ىلع"): a reader reads them right to left."""
    shaped = _shape(text)
    n = len(shaped)
    types = [_bidi_class(c) for c in shaped]
    level = 1 if next((t for t in types if t in ("L", "AL")), "L") == "AL" else 0
    edge = "R" if level else "L"  # sos / eos
    last = edge
    for i, t in enumerate(types):  # W2: a number after Arabic letters is an Arabic number
        if t in ("L", "AL"):
            last = t
        elif t == "EN" and last == "AL":
            types[i] = "AN"
    types = ["R" if t == "AL" else t for t in types]  # W3
    for i in range(1, n - 1):  # W4: one separator inside a number
        a, t, b = types[i - 1], types[i], types[i + 1]
        if (t == "ES" and a == b == "EN") or (t == "CS" and a == b and a in ("EN", "AN")):
            types[i] = a
    for _ in range(n):  # W5: terminators (%) next to a European number
        touched = [
            i
            for i, t in enumerate(types)
            if t == "ET" and "EN" in (types[i - 1] if i else "", types[i + 1] if i + 1 < n else "")
        ]
        if not touched:
            break
        for i in touched:
            types[i] = "EN"
    types = ["ON" if t in ("ES", "CS", "ET") else t for t in types]  # W6
    last = edge
    for i, t in enumerate(types):  # W7: a number after Latin letters is Latin
        if t in ("L", "R"):
            last = t
        elif t == "EN" and last == "L":
            types[i] = "L"
    i = 0
    while i < n:  # N1-N2: spaces and punctuation take the direction around them
        if types[i] not in ("WS", "ON"):
            i += 1
            continue
        j = i
        while j < n and types[j] in ("WS", "ON"):
            j += 1
        before = types[i - 1] if i else edge
        after = types[j] if j < n else edge
        before, after = ("R" if t in ("EN", "AN") else t for t in (before, after))
        types[i:j] = [before if before == after else edge] * (j - i)
        i = j
    if level:  # I1-I2
        levels = [1 if t == "R" else 2 for t in types]
    else:
        levels = [0 if t == "L" else 1 if t == "R" else 2 for t in types]
    k = n - 1
    while k >= 0 and shaped[k].isspace():  # L1: trailing spaces at the paragraph level
        levels[k] = level
        k -= 1
    order = list(range(n))
    for lv in range(max(levels, default=0), 0, -1):  # L2
        i = 0
        while i < n:
            if levels[order[i]] < lv:
                i += 1
                continue
            j = i
            while j < n and levels[order[j]] >= lv:
                j += 1
            order[i:j] = order[i:j][::-1]
            i = j
    return "".join(  # L4: mirrored brackets in right-to-left runs
        shaped[k].translate(_MIRROR) if levels[k] % 2 else shaped[k] for k in order
    )


# ---------- the drawn set ----------


@dataclass
class _Capture:
    """What art.py draws: every ImageDraw.text call (position, text, font size)."""

    items: list[tuple[float, float, float, str]] = field(default_factory=list)
    logical: dict[str, str] = field(default_factory=dict)  # visual Arabic -> logical

    def ar(self, text: str) -> str:
        """Arabic (or mixed) text to hand to art.py: drawn right, read back as written."""
        shown = visual(text)
        self.logical[shown] = text
        return shown

    def unvisual(self, drawn: str) -> str:
        """A drawn string back to what was written (an Arabic part inside it too)."""
        for shown, text in sorted(self.logical.items(), key=lambda kv: -len(kv[0])):
            drawn = drawn.replace(shown, text)
        if any(0xFB50 <= ord(c) <= 0xFEFC for c in drawn):  # presentation forms left
            # art.py wrapped an Arabic text over two lines: keep the expected text exact.
            raise ValueError(f"Arabic text wrapped by art.py, make it shorter: {drawn!r}")
        return drawn

    @contextlib.contextmanager
    def recording(self) -> Iterator[None]:
        original = ImageDraw.ImageDraw.text

        def text(draw, xy, text, *args, **kwargs):
            font = kwargs.get("font")
            size = float(getattr(font, "size", 12))
            self.items.append((float(xy[0]), float(xy[1]), size, str(text)))
            return original(draw, xy, text, *args, **kwargs)

        ImageDraw.ImageDraw.text = text
        try:
            yield
        finally:
            ImageDraw.ImageDraw.text = original

    def expected(self) -> list[str]:
        lines = [(x, y, h, self.unvisual(t)) for x, y, h, t in self.items if t.strip()]
        return [t for _, _, _, t in reading_order(lines)]


def _drawn_set(c: _Capture) -> list[tuple[str, Callable[[], bytes]]]:
    """(file stem, drawing) for every image. Invented stores, people and numbers;
    ColisExpress is the demo's fictional delivery company."""
    chat = art.chat_screenshot
    return [
        (
            "chat-arabizi-01",
            lambda: chat(
                "Boutique Lina",
                [
                    ("them", "Aslema, el robe mazelt mawjouda ?"),
                    ("me", "Ey mawjouda, 89 DT"),
                    ("them", "Behi, ab3athli 3al 22 123 456"),
                    ("me", "Ok, livraison ghodwa inchallah"),
                ],
            ),
        ),
        (
            "chat-arabizi-02",
            lambda: chat(
                "Dar Yasmine",
                [
                    ("them", "3aslema, 9adeh el prix mta3 el sac ?"),
                    ("me", "65 DT w el livraison 8 DT"),
                    ("them", "Nkhalles ki yousel ?"),
                    ("me", "Ey, el khlas 3and el livraison"),
                    ("them", "Behi, hedha num: 0021650123789"),
                ],
                time="21:05",
            ),
        ),
        (
            "chat-arabizi-03",
            lambda: chat(
                "Nour Bijoux",
                [
                    ("them", "Win wsolt el commande ?"),
                    ("me", "Fel tri9, tousel lyoum"),
                    ("them", "Ok, 3aytouli 3al 21 654 987"),
                    ("me", "Ya3tik essa7a"),
                ],
            ),
        ),
        (
            "chat-french-01",
            lambda: chat(
                "Chic Store",
                [
                    ("them", "Bonjour, la commande est prête ?"),
                    ("me", "Oui, envoi demain matin. Total 120 DT"),
                    ("them", "Mon numéro : +216 98 765 432"),
                    ("me", "Merci, à demain !"),
                ],
                time="09:47",
            ),
        ),
        (
            "chat-french-02",
            lambda: chat(
                "Sami",
                [
                    ("them", "Commande n° 4471 du 12/09/2026"),
                    ("me", "Expédiée par ColisExpress"),
                    ("them", "Toujours rien reçu"),
                    ("me", "Appelez le livreur au 97 111 222"),
                ],
            ),
        ),
        (
            "chat-french-03",
            lambda: chat(
                "Maison Hela",
                [
                    ("them", "Le canapé coûte 1 250 DT, livraison offerte."),
                    ("me", "Vous livrez à Sousse ?"),
                    ("them", "Oui. Mon fixe : 73.456.789"),
                ],
                time="18:20",
            ),
        ),
        (
            "chat-arabic-01",
            lambda: chat(
                c.ar("متجر الياسمين"),
                [
                    ("them", c.ar("السلام، الكسوة مازالت موجودة؟")),
                    ("me", c.ar("إيه موجودة، السوم 75 دينار")),
                    ("them", c.ar("ابعثلي على 55 443 322")),
                    ("me", c.ar("باهي، التوصيل غدوة")),
                ],
            ),
        ),
        (
            "chat-arabic-02",
            lambda: chat(
                c.ar("سنية"),
                [
                    ("them", c.ar("وصلني الكولي اليوم")),
                    ("me", c.ar("الحمد لله، يعطيك الصحة")),
                    ("them", c.ar("نومرو الليفرور ٢٢ ٣٣٤ ٥٥٦")),
                ],
                time="16:02",
            ),
        ),
        (
            "chat-arabic-03",
            lambda: chat(
                c.ar("محل الأناقة"),
                [
                    ("them", c.ar("قداش سوم الصباط؟")),
                    ("me", c.ar("120 د.ت والتوصيل 7 د.ت")),
                    ("them", c.ar("نخلص كي يوصل؟")),
                    ("me", c.ar("إيه، كلمني على 29 876 543")),
                ],
            ),
        ),
        (
            "chat-mixed-01",
            lambda: chat(
                "Rania",
                [
                    ("them", c.ar("Salam, نحب نكمندي robe noire")),
                    ("me", c.ar("Taille M ولا L ؟")),
                    ("them", "M. Numrou: 29 876 543"),
                    ("me", c.ar("تمام، livraison 7 DT")),
                ],
            ),
        ),
        (
            "chat-mixed-02",
            lambda: chat(
                "Bazar Sfax",
                [
                    ("them", c.ar("Bonsoir, el commande وصلت ؟")),
                    ("me", "Mazelet, ColisExpress 9alouli ghodwa"),
                    ("them", "Tel mte3i 93 456 789"),
                    ("me", c.ar("باهي، نكلمك غدوة")),
                ],
                time="22:41",
            ),
        ),
        (
            "chat-mixed-03",
            lambda: chat(
                c.ar("ليلى"),
                [
                    ("them", c.ar("الكوموند رقم 7731")),
                    ("me", "Envoyée hier, suivi CE-554210-TN"),
                    ("them", c.ar("مرسي، الليفرور كلمني")),
                    ("me", "+216 22 333 444"),
                ],
            ),
        ),
        (
            "receipt-01",
            lambda: art.receipt_photo(
                "Reçu de virement", "149,500", "VIR-0912-118", "Lina B. - 22 123 456"
            ),
        ),
        ("receipt-02", lambda: art.receipt_photo(c.ar("وصل خلاص"), "75", "PAY-55821")),
        ("receipt-03", lambda: art.receipt_photo("Reçu de paiement mobile", "230", "MP-90417")),
        (
            "tracking-01",
            lambda: art.tracking_screenshot(
                "ColisExpress", "CE-778812-TN", "En cours de livraison"
            ),
        ),
        (
            "tracking-02",
            lambda: art.tracking_screenshot("ColisExpress", "CE-220019-TN", c.ar("تم التسليم")),
        ),
        (
            "tracking-03",
            lambda: art.tracking_screenshot(
                "ColisExpress", "CE-330145-TN", "Retour à l'expéditeur"
            ),
        ),
        (
            "profile-01",
            lambda: art.profile_screenshot(
                "boutique.lina.tn",
                "Boutique Lina",
                "Robes et sacs | Livraison 24 gouvernorats | WhatsApp 22 123 456",
            ),
        ),
        (
            "profile-02",
            lambda: art.profile_screenshot(
                "dar.yasmine", c.ar("دار ياسمين"), c.ar("للطلب واتساب 98 765 432")
            ),
        ),
        (
            "profile-03",
            lambda: art.profile_screenshot(
                "chic.store.sfax",
                "Chic Store Sfax",
                "Prêt-à-porter femme. Commande en DM ou au +216 50 123 789",
            ),
        ),
        (
            "profile-04",
            lambda: art.profile_screenshot(
                "nour.bijoux",
                "Nour Bijoux",
                "Bijoux faits main, 7ottou commande 3al 29 876 543",
            ),
        ),
    ]


# Re-uploaded copies (smaller, recompressed): what a screenshot looks like after a few shares.
_REPOSTED = ("chat-arabizi-01", "chat-arabic-01", "chat-mixed-01", "receipt-01", "profile-02")


def draw(folder: Path = DRAWN) -> list[Path]:
    """Draw the set into `folder` (image + expected .txt). Same output every run."""
    folder.mkdir(parents=True, exist_ok=True)
    written = []
    capture = _Capture()
    for stem, make in _drawn_set(capture):
        capture.items.clear()
        with capture.recording():
            data = make()
        expected = "\n".join(capture.expected()) + "\n"
        copies = [(stem, data)]
        if stem in _REPOSTED:
            copies.append((f"{stem}-reposted", art.reposted(data, width=360, quality=55)))
        for name, image in copies:
            (folder / f"{name}.jpg").write_bytes(image)
            (folder / f"{name}.txt").write_text(expected, encoding="utf-8")
            written.append(folder / f"{name}.jpg")
    return written


# ---------- reading order and measures ----------

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "0123456789" * 2)


def reading_order(
    items: list[tuple[float, float, float, str]],
) -> list[tuple[float, float, float, str]]:
    """(x, y, height, text) top to bottom; items whose tops are within half a line of the
    row's first item make one row, read left to right."""
    rows: list[list[tuple[float, float, float, str]]] = []
    for item in sorted(items, key=lambda i: (i[1], i[0])):
        if rows and item[1] - rows[-1][0][1] <= max(8.0, 0.5 * rows[-1][0][2]):
            rows[-1].append(item)
        else:
            rows.append([item])
    return [item for row in rows for item in sorted(row, key=lambda i: i[0])]


def words_text(words: list[OcrWord]) -> str:
    items = [(w.box.x, w.box.y, w.box.h, w.text) for w in words]
    return "\n".join(t for _, _, _, t in reading_order(items))


def normalize(text: str) -> str:
    """Compared form: NFKC (Arabic presentation forms -> letters), 0-9 digits, lowercase."""
    return unicodedata.normalize("NFKC", text).translate(_DIGITS).casefold()


def script_of(ch: str) -> str | None:
    if ch.isdigit():
        return "digits"
    if not ch.isalpha():
        return None
    if _is_arabic(ch):
        return "arabic"
    return "latin" if unicodedata.name(ch, "").startswith("LATIN") else None


def counts(text: str) -> dict[str, int]:
    """Characters read (no spaces) and how many are Arabic letters, Latin letters, digits."""
    clean = normalize(text)
    found = {"chars": sum(1 for c in clean if not c.isspace()), "arabic": 0, "latin": 0}
    found["digits"] = 0
    for c in clean:
        if (kind := script_of(c)) is not None:
            found[kind] += 1
    return found


def distance(a: str, b: str) -> int:
    """Levenshtein edit distance (insert, delete, replace = 1)."""
    if len(a) < len(b):
        a, b = b, a
    previous = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        current = [i]
        for j, cb in enumerate(b, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (ca != cb)))
        previous = current
    return previous[-1]


def projections(text: str) -> dict[str, str]:
    """The text compared four ways: everything but spaces, Arabic only, Latin only, digits."""
    clean = normalize(text)
    out = {"all": "".join(c for c in clean if not c.isspace())}
    for kind in ("arabic", "latin", "digits"):
        out[kind] = "".join(c for c in clean if script_of(c) == kind)
    return out


def word_hits(expected: str, found: str) -> tuple[int, int]:
    """(expected words found as words, expected words): spaces matter."""
    pool: dict[str, int] = defaultdict(int)
    for w in re.findall(r"\w+", normalize(found)):
        pool[w] += 1
    hits = total = 0
    for w in re.findall(r"\w+", normalize(expected)):
        total += 1
        if pool[w] > 0:
            pool[w] -= 1
            hits += 1
    return hits, total


@dataclass
class Score:
    """One engine on one image. Edit distances and lengths are kept so totals are the sum
    over all characters, not a mean of per-image ratios."""

    image: str
    engine: str
    seconds: float
    found: dict[str, int]
    phones_found: list[str]
    phones_expected: list[str] | None = None
    errors: dict[str, int] = field(default_factory=dict)  # projection -> edit distance
    lengths: dict[str, int] = field(default_factory=dict)  # projection -> expected length
    words: tuple[int, int] = (0, 0)

    def accuracy(self, kind: str) -> float | None:
        n = self.lengths.get(kind, 0)
        return None if not n else max(0.0, 1 - self.errors[kind] / n)

    @property
    def phone_hits(self) -> int:
        expected = set(self.phones_expected or [])
        return sum(1 for p in set(self.phones_found) if p in expected)

    @property
    def phone_extra(self) -> int:
        expected = set(self.phones_expected or [])
        return sum(1 for p in set(self.phones_found) if p not in expected)


def score(image: str, engine: str, seconds: float, read: str, expected: str | None) -> Score:
    s = Score(image, engine, seconds, counts(read), phones_in_text(read))
    if expected is not None:
        s.phones_expected = phones_in_text(expected)
        want, got = projections(expected), projections(read)
        for kind, text in want.items():
            s.lengths[kind] = len(text)
            s.errors[kind] = min(distance(text, got[kind]), len(text))
        s.words = word_hits(expected, read)
    return s


# ---------- engines ----------


def make_engine(spec: str) -> tuple[object | None, str]:
    """(engine, why it is skipped)."""
    if spec == "rapid":
        try:
            import rapidocr_onnxruntime  # noqa: F401
        except ImportError:
            return None, "rapidocr-onnxruntime is not installed"
        return RapidOcr(), ""
    if spec == "paddle" or spec.startswith("paddle:"):
        from app.core.config import get_settings
        from app.services import ocr_paddle

        if not ocr_paddle.available():
            return None, "paddleocr is not installed (uv sync --extra ocr-paddle)"
        settings = get_settings()
        _, rec, det = [*spec.split(":"), None, None][:3]
        return ocr_paddle.PaddleOcr(
            det_model=det or settings.ocr_paddle_det_model,
            rec_model=rec or settings.ocr_paddle_rec_model,
            det_max_side=settings.ocr_paddle_det_max_side,
            mkldnn=settings.ocr_paddle_mkldnn,
        ), ""
    return None, f"unknown engine {spec!r}"


def images_in(folder: Path) -> list[Path]:
    return sorted(
        p for p in folder.rglob("*") if p.suffix.lower() in IMAGE_SUFFIXES and p.is_file()
    )


def open_image(path: Path) -> Image.Image:
    """As the evidence pipeline sees a file: EXIF orientation applied, RGB."""
    with Image.open(path) as img:
        return ImageOps.exif_transpose(img).convert("RGB")


def run(folder: Path, specs: list[str], repeat: int = 1) -> tuple[list[Score], dict]:
    paths = images_in(folder)
    if not paths:
        raise SystemExit(f"no images in {folder} (draw the demo set: ocr_benchmark.py draw)")
    scores: list[Score] = []
    info: dict[str, dict] = {}
    for spec in specs:
        engine, why = make_engine(spec)
        if engine is None:
            info[spec] = {"skipped": why}
            print(f"{spec}: skipped ({why})", file=sys.stderr)
            continue
        start = time.perf_counter()
        engine.read(Image.new("RGB", (64, 32), "white"))  # import + model load
        load = time.perf_counter() - start
        engine.read(open_image(paths[0]))  # first real run (buffers, oneDNN kernels)
        info[spec] = {"engine": engine.name, "load_seconds": round(load, 2)}
        if spec.startswith("paddle"):
            info[spec]["models"] = [engine.det_model, engine.rec_model]
        for path in paths:
            img = open_image(path)
            expected_file = path.with_suffix(".txt")
            expected = expected_file.read_text(encoding="utf-8") if expected_file.exists() else None
            start = time.perf_counter()
            for _ in range(repeat):
                words = engine.read(img)
            seconds = (time.perf_counter() - start) / repeat
            name = path.relative_to(folder).as_posix()
            scores.append(score(name, spec, seconds, words_text(words), expected))
    return scores, info


# ---------- report ----------

_KINDS = ("all", "arabic", "latin", "digits")


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{100 * value:.0f}%"


def _total(scores: list[Score]) -> dict:
    known = [s for s in scores if s.phones_expected is not None]  # images with a .txt
    t = {
        "images": len(scores),
        "with_expected": len(known),
        "seconds": sum(s.seconds for s in scores),
        "found": {k: sum(s.found[k] for s in scores) for k in ("chars", *_KINDS[1:])},
        "phones_found": sum(len(set(s.phones_found)) for s in scores),
        "phones_expected": sum(len(set(s.phones_expected or [])) for s in known),
        "phone_hits": sum(s.phone_hits for s in known),
        "phone_extra": sum(s.phone_extra for s in known),
        "words": [sum(s.words[0] for s in known), sum(s.words[1] for s in known)],
    }
    for kind in _KINDS:
        n = sum(s.lengths.get(kind, 0) for s in known)
        err = sum(s.errors.get(kind, 0) for s in known)
        t[f"acc_{kind}"] = None if not n else max(0.0, 1 - err / n)
    return t


def group_of(image: str) -> str:
    """drawn/chat-arabic-01-reposted.jpg -> chat-arabic; real/x.png (any other folder) -> real."""
    folder, _, name = image.rpartition("/")
    if folder and folder != "drawn":
        return folder.split("/")[0]
    return re.sub(r"-\d+(-reposted)?$", "", Path(name).stem)


def totals(scores: list[Score]) -> dict:
    engines = list(dict.fromkeys(s.engine for s in scores))
    out: dict = {"engines": {}, "groups": {}, "reposted": {}}
    for e in engines:
        mine = [s for s in scores if s.engine == e]
        out["engines"][e] = _total(mine)
        groups = list(dict.fromkeys(group_of(s.image) for s in mine))
        out["groups"][e] = {g: _total([s for s in mine if group_of(s.image) == g]) for g in groups}
        out["reposted"][e] = {
            "clean": _total([s for s in mine if "-reposted" not in s.image]),
            "reposted": _total([s for s in mine if "-reposted" in s.image]),
        }
    return out


def _row(cells: list[str]) -> str:
    return "| " + " | ".join(cells) + " |"


def _total_cells(t: dict) -> list[str]:
    f = t["found"]
    hits, total = t["words"]
    phones = "-"
    if t["with_expected"]:
        extra = f" +{t['phone_extra']}" if t["phone_extra"] else ""
        phones = f"{t['phone_hits']}/{t['phones_expected']}{extra}"
    return [
        f"{1000 * t['seconds'] / max(1, t['images']):.0f}",
        str(f["chars"]),
        str(f["arabic"]),
        str(f["latin"]),
        str(f["digits"]),
        str(t["phones_found"]),
        phones,
        *[_pct(t[f"acc_{k}"]) for k in _KINDS],
        _pct(hits / total if total else None),
    ]


HEAD = [
    "ms/image",
    "chars",
    "arabic",
    "latin",
    "digits",
    "phones read",
    "phones right",
    "acc",
    "ar",
    "lat",
    "dig",
    "words",
]


def _table(first: list[str], rows: list[list[str]]) -> list[str]:
    head = [*first, *HEAD]
    return [_row(head), _row(["---"] * len(head)), *(_row(r) for r in rows)]


def markdown(scores: list[Score], info: dict) -> str:
    t = totals(scores)
    lines = ["### Engines", ""]
    for spec, data in info.items():
        if "skipped" in data:
            lines.append(f"- `{spec}`: skipped ({data['skipped']})")
        else:
            models = f", models {' + '.join(data['models'])}" if "models" in data else ""
            lines.append(f"- `{spec}`: load {data['load_seconds']} s (import + models){models}")
    lines += ["", "### Totals", ""]
    lines += _table(["engine"], [[f"`{e}`", *_total_cells(d)] for e, d in t["engines"].items()])
    lines += ["", "### By kind of screenshot", ""]
    groups = list(dict.fromkeys(g for e in t["groups"] for g in t["groups"][e]))
    rows = [
        [g, f"`{e}`", *_total_cells(t["groups"][e][g])]
        for g in groups
        for e in t["groups"]
        if g in t["groups"][e]
    ]
    lines += _table(["kind", "engine"], rows)
    lines += ["", "### Clean against reposted (smaller, recompressed copies)", ""]
    rows = [
        [part, f"`{e}`", *_total_cells(d)]
        for e, parts in t["reposted"].items()
        for part, d in parts.items()
        if d["images"]
    ]
    lines += _table(["copy", "engine"], rows)
    lines += ["", "### Per image", ""]
    rows = [[s.image, f"`{s.engine}`", *_total_cells(_total([s]))] for s in scores]
    lines += _table(["image", "engine"], rows)
    return "\n".join(lines) + "\n"


def as_json(scores: list[Score], info: dict) -> dict:
    return {
        "engines": info,
        "totals": totals(scores),
        "images": [
            {
                "image": s.image,
                "engine": s.engine,
                "seconds": round(s.seconds, 4),
                "found": s.found,
                "phones_found": s.phones_found,
                "phones_expected": s.phones_expected,
                **{f"acc_{k}": s.accuracy(k) for k in _KINDS},
                "words": list(s.words),
            }
            for s in scores
        ],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    d = sub.add_parser("draw", help="draw the demo screenshots + their expected text")
    d.add_argument("--out", type=Path, default=DRAWN)
    r = sub.add_parser("run", help="read a folder with each engine and report")
    r.add_argument("--folder", type=Path, default=FOLDER)
    r.add_argument(
        "--engines", default="rapid,paddle", help="comma list: rapid, paddle, paddle:<rec>[:<det>]"
    )
    r.add_argument("--repeat", type=int, default=1, help="reads per image (time = mean)")
    r.add_argument("--markdown", type=Path, help="write the tables here")
    r.add_argument("--json", type=Path, help="write every number here")
    args = parser.parse_args(argv)
    with contextlib.suppress(AttributeError, ValueError):
        sys.stdout.reconfigure(encoding="utf-8")  # Arabic on a Windows console

    if args.command == "draw":
        written = draw(args.out)
        print(f"{len(written)} images drawn in {args.out}")
        return 0
    if args.folder == FOLDER and not images_in(DRAWN):
        draw()
    engines = [e.strip() for e in args.engines.split(",") if e.strip()]
    scores, info = run(args.folder, engines, args.repeat)
    report = markdown(scores, info)
    print(report)
    if args.markdown:
        args.markdown.write_text(report, encoding="utf-8")
    if args.json:
        data = json.dumps(as_json(scores, info), ensure_ascii=False, indent=1)
        args.json.write_text(data, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
