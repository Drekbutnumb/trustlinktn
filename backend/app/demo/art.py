"""Generated demo images: chat screenshots, receipts, product photos (no real data)."""

import io
import math
import random
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# System fonts with accents (é, è...); Pillow's built-in font draws them as boxes.
_FONTS = ("segoeui.ttf", "arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf")


@lru_cache
def _font(size: int):
    for name in _FONTS:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # older Pillow
        return ImageFont.load_default()


def _jpeg(img: Image.Image, quality: int = 90) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def chat_screenshot(
    contact: str, messages: list[tuple[str, str]], time: str = "14:32", variant: int | None = None
) -> bytes:
    """WhatsApp-like chat. messages: [("them"|"me", text), ...]. variant: a seed for the chat's own
    wallpaper (big soft shapes), so two chats never look like the same picture to the reuse check;
    None keeps the plain background of the older demo pictures."""
    w, h = 540, 960
    img = Image.new("RGB", (w, h), (236, 229, 221))
    d = ImageDraw.Draw(img)
    if variant is not None:
        rnd = random.Random(variant * 7919 + 13)
        for _ in range(9):
            r = rnd.randint(60, 220)
            x, y0 = rnd.randint(-40, w), rnd.randint(110, h)
            tone = tuple(rnd.randint(150, 250) for _ in range(3))
            d.ellipse((x - r, y0 - r, x + r, y0 + r), fill=tone)
    d.rectangle((0, 0, w, 36), fill=(7, 94, 84))
    d.text((16, 9), time, fill="white", font=_font(18))
    d.text((w - 90, 9), "4G  87%", fill="white", font=_font(18))
    d.rectangle((0, 36, w, 110), fill=(7, 94, 84))
    d.ellipse((16, 50, 66, 100), fill=(200, 200, 200))
    d.text((80, 58), contact, fill="white", font=_font(24))
    d.text((80, 86), "en ligne", fill=(200, 230, 220), font=_font(16))
    y = 130
    for side, text in messages:
        lines = _wrap(text, 34)
        bh = 18 + 26 * len(lines)
        bw = min(420, 30 + 13 * max(len(line) for line in lines))
        x = 16 if side == "them" else w - bw - 16
        d.rounded_rectangle(
            (x, y, x + bw, y + bh), 12, fill="white" if side == "them" else (220, 248, 198)
        )
        for i, line in enumerate(lines):
            d.text((x + 14, y + 9 + 26 * i), line, fill=(20, 20, 20), font=_font(20))
        y += bh + 14
    return _jpeg(img)


def _wrap(text: str, width: int) -> list[str]:
    words, lines, line = text.split(), [], ""
    for word in words:
        if len(line) + len(word) + 1 > width and line:
            lines.append(line)
            line = word
        else:
            line = f"{line} {word}".strip()
    return [*lines, line] if line else lines or [""]


# Where receipt_photo draws the payer's account line (x, y, w, h): the box a moderator blurs.
RECEIPT_ACCOUNT_BOX = (24, 222, 432, 36)


def receipt_photo(title: str, amount: str, ref: str, account: str | None = None) -> bytes:
    img = Image.new("RGB", (480, 640), (250, 250, 246))
    d = ImageDraw.Draw(img)
    d.text((30, 30), title, fill=(30, 30, 30), font=_font(30))
    d.line((30, 80, 450, 80), fill=(120, 120, 120), width=2)
    d.text((30, 110), f"Référence : {ref}", fill=(30, 30, 30), font=_font(22))
    d.text((30, 150), f"Montant : {amount} DT", fill=(30, 30, 30), font=_font(22))
    d.text((30, 190), "Statut : effectué", fill=(10, 120, 40), font=_font(22))
    if account:
        d.text((30, 230), f"Compte : {account}", fill=(30, 30, 30), font=_font(22))
    return _jpeg(img)


def profile_screenshot(handle: str, name: str, bio: str) -> bytes:
    """Instagram-like profile header (ownership proof: the code is in the bio)."""
    w, h = 540, 960
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    d.text((16, 9), "14:32", fill=(20, 20, 20), font=_font(18))
    d.text((w - 90, 9), "4G  87%", fill=(20, 20, 20), font=_font(18))
    d.text((24, 52), handle, fill=(20, 20, 20), font=_font(26))
    d.line((0, 96, w, 96), fill=(225, 225, 225), width=1)
    d.ellipse((24, 120, 144, 240), fill=(230, 120, 160), outline=(200, 60, 120), width=4)
    for i, (count, label) in enumerate([("12", "posts"), ("1 204", "abonnés"), ("87", "suivis")]):
        x = 190 + i * 115
        d.text((x, 150), count, fill=(20, 20, 20), font=_font(26))
        d.text((x, 186), label, fill=(90, 90, 90), font=_font(18))
    d.text((24, 262), name, fill=(20, 20, 20), font=_font(22))
    for i, line in enumerate(_wrap(bio, 40)):
        d.text((24, 296 + 28 * i), line, fill=(20, 20, 20), font=_font(22))
    d.rounded_rectangle((24, 400, w - 24, 444), 8, fill=(239, 239, 239))
    d.text((w // 2 - 70, 410), "Modifier le profil", fill=(20, 20, 20), font=_font(18))
    for k in range(9):  # post grid
        x, y = (k % 3) * (w // 3), 470 + (k // 3) * (w // 3)
        d.rectangle((x + 1, y + 1, x + w // 3 - 1, y + w // 3 - 1), fill=(200 - 12 * k, 180, 190))
    return _jpeg(img)


def tracking_screenshot(company: str, tracking: str, status: str) -> bytes:
    img = Image.new("RGB", (540, 700), "white")
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 540, 90), fill=(200, 30, 40))
    d.text((24, 28), company, fill="white", font=_font(32))
    d.text((24, 130), f"Suivi : {tracking}", fill=(20, 20, 20), font=_font(24))
    d.text((24, 180), f"Statut : {status}", fill=(20, 20, 20), font=_font(24))
    return _jpeg(img)


def product_photo(seed: int, label: str, copy: bool = False) -> bytes:
    """Distinct 'product shots'. copy=True: what a copier posts (slightly cropped and
    recompressed), for the stolen-photo demo."""
    rnd = random.Random(seed)
    palettes = [
        ((240, 200, 60), (30, 30, 120)),
        ((20, 140, 90), (250, 240, 230)),
        ((200, 40, 60), (20, 20, 20)),
        ((90, 60, 200), (250, 190, 40)),
        ((250, 250, 250), (230, 90, 20)),
        ((30, 30, 30), (60, 200, 230)),
    ]
    bg, fg = palettes[seed % len(palettes)]
    img = Image.new("RGB", (640, 640), bg)
    d = ImageDraw.Draw(img)
    kind = seed % 6
    if kind == 0:  # concentric circles
        for r in range(280, 0, -40):
            d.ellipse((320 - r, 300 - r, 320 + r, 300 + r), fill=fg if r % 80 else bg)
    elif kind == 1:  # checkerboard
        for a in range(8):
            for b in range(8):
                if (a + b) % 2:
                    d.rectangle((a * 80, b * 80, a * 80 + 80, b * 80 + 80), fill=fg)
    elif kind == 2:  # vertical waves
        for x in range(0, 640, 4):
            y = int(300 + 120 * math.sin(x / 40))
            d.line((x, y, x, 640), fill=fg, width=4)
    elif kind == 3:  # triangles
        for k in range(6):
            x = rnd.randint(40, 520)
            d.polygon([(x, 480), (x + 120, 480), (x + 60, 120 + 40 * k)], fill=fg)
    elif kind == 4:  # dots grid
        for a in range(10):
            for b in range(8):
                d.ellipse((30 + a * 60, 30 + b * 60, 60 + a * 60, 60 + b * 60), fill=fg)
    else:  # diagonal bands
        for k in range(-640, 640, 90):
            d.polygon([(k, 0), (k + 45, 0), (k + 685, 640), (k + 640, 640)], fill=fg)
    d.rectangle((40, 540, 600, 610), fill=(255, 255, 255))
    d.text((60, 552), label, fill=(0, 0, 0), font=_font(40))
    if copy:
        img = img.crop((12, 12, 628, 628)).resize((600, 600))
        return _jpeg(img, quality=70)
    return _jpeg(img)


def item_photo(seed: int, label: str) -> bytes:
    """A varied 'photo of the item received' (random shapes and colours from the seed, a label
    band): every seed gives a picture of its own for the reuse check, unlike product_photo's six
    patterns (which the planned 'file seen before' demos rely on)."""
    rnd = random.Random(seed * 104729 + 7)
    img = Image.new("RGB", (640, 640), tuple(rnd.randint(30, 230) for _ in range(3)))
    d = ImageDraw.Draw(img)
    for _ in range(14):
        kind = rnd.randint(0, 2)
        x0, y0 = rnd.randint(-80, 600), rnd.randint(-80, 520)
        x1, y1 = x0 + rnd.randint(60, 360), y0 + rnd.randint(60, 360)
        fill = tuple(rnd.randint(0, 255) for _ in range(3))
        if kind == 0:
            d.rectangle((x0, y0, x1, y1), fill=fill)
        elif kind == 1:
            d.ellipse((x0, y0, x1, y1), fill=fill)
        else:
            d.polygon([(x0, y1), (x1, y1), ((x0 + x1) // 2, y0)], fill=fill)
    d.rectangle((40, 540, 600, 610), fill=(255, 255, 255))
    d.text((60, 552), label, fill=(0, 0, 0), font=_font(40))
    return _jpeg(img)


def reposted(data: bytes, width: int = 540, quality: int = 72) -> bytes:
    """The same photo re-uploaded by another page (resized + recompressed): another
    file, visually the same photo (perceptual hash match)."""
    img = Image.open(io.BytesIO(data)).convert("RGB")
    img = img.resize((width, round(width * img.height / img.width)))
    return _jpeg(img, quality=quality)


PHOTOS_DIR = Path(__file__).parent / "photos"


def real_photo(key: str) -> bytes | None:
    """A real photo of the demo (app/demo/photos/<key>.jpg: Wikimedia Commons / Flickr pictures
    under open licences, authors and sources in photos/credits.json), None when there is none."""
    path = PHOTOS_DIR / f"{key}.jpg"
    return path.read_bytes() if path.exists() else None
