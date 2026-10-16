"""Generated demo images: chat screenshots, receipts, product photos (no real data), and pictures
made from the demo's real photos (app/demo/photos): a copier's re-upload, a buyer's own shot of the
same item, an order packed for the courier."""

import io
import math
import random
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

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


def edited(data: bytes, software: str) -> bytes:
    """The same picture saved again by a photo editor (EXIF Software): a sign, not a proof."""
    img = Image.open(io.BytesIO(data))
    exif = Image.Exif()
    exif[0x0131] = software  # Software
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=90, exif=exif)
    return buf.getvalue()


def payment_screenshot(
    app: str, amount: str, ref: str, payee: str, when: str, colour=(0, 112, 192)
) -> bytes:
    """A phone screenshot of a payment app's confirmation (its own size and look: never close to
    receipt_photo's paper receipts for the reuse check): the app's band, a tick, the amount in
    large, the payee, the reference and when."""
    w, h = 576, 1024
    img = Image.new("RGB", (w, h), (244, 246, 249))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, w, 44), fill=tuple(max(0, c - 40) for c in colour))
    d.text((18, 11), when.split()[-1] if " " in when else "", fill="white", font=_font(18))
    d.text((w - 96, 11), "4G  64%", fill="white", font=_font(18))
    d.rectangle((0, 44, w, 250), fill=colour)
    d.text((28, 70), app, fill="white", font=_font(34))
    d.ellipse((w // 2 - 54, 170, w // 2 + 54, 278), fill="white", outline=colour, width=6)
    d.line((w // 2 - 26, 226, w // 2 - 6, 248, w // 2 + 30, 204), fill=colour, width=10)
    d.text((w // 2 - 120, 300), "Paiement envoyé", fill=(30, 30, 30), font=_font(32))
    d.text((w // 2 - 110, 360), f"{amount} DT", fill=(15, 15, 15), font=_font(46))
    d.rounded_rectangle((28, 460, w - 28, 760), 18, fill="white", outline=(222, 226, 232))
    rows = [("Bénéficiaire", payee), ("Référence", ref), ("Date", when), ("Statut", "Effectué")]
    for i, (key, value) in enumerate(rows):
        y = 486 + 68 * i
        d.text((52, y), key, fill=(110, 116, 126), font=_font(20))
        d.text((52, y + 26), value, fill=(25, 25, 25), font=_font(24))
    d.rounded_rectangle((28, 800, w - 28, 870), 35, fill=colour)
    d.text((w // 2 - 70, 820), "Partager", fill="white", font=_font(26))
    return _jpeg(img)


PHOTOS_DIR = Path(__file__).parent / "photos"


def real_photo(key: str) -> bytes | None:
    """A real photo of the demo (app/demo/photos/<key>.jpg: Wikimedia Commons / Flickr pictures
    under open licences, authors and sources in photos/credits.json), None when there is none."""
    path = PHOTOS_DIR / f"{key}.jpg"
    return path.read_bytes() if path.exists() else None


# ---------- pictures made from the real photos ----------


def copied(data: bytes, width: int = 600, quality: int = 70) -> bytes:
    """What a copier posts of a store's photo: a sliver cut off the edges (half a percent: more
    moves the perceptual hash past the match distance), resized and recompressed. Another file,
    visually the same photo (the reverse-image check finds it)."""
    img = Image.open(io.BytesIO(data)).convert("RGB")
    dx, dy = round(img.width * 0.005), round(img.height * 0.005)
    img = img.crop((dx, dy, img.width - dx, img.height - dy))
    img = img.resize((width, round(width * img.height / img.width)))
    return _jpeg(img, quality=quality)


def own_shot(
    data: bytes,
    *,
    crop: float = 0.08,
    mirror: bool = False,
    turn: float = 0.0,
    light: float = 1.0,
    warmth: int = 0,
    quality: int = 84,
) -> bytes:
    """Another photo of the same item (a buyer's, or the store's next shot): framed tighter
    (`crop` of each side), maybe mirrored, turned a little (`turn` degrees), lighter or darker
    (`light`), warmer (`warmth`: red up, blue down). Never the same file."""
    img = Image.open(io.BytesIO(data)).convert("RGB")
    if mirror:
        img = ImageOps.mirror(img)
    if turn:
        img = img.rotate(turn, resample=Image.Resampling.BICUBIC, fillcolor=(236, 234, 230))
    dx, dy = round(img.width * crop), round(img.height * crop)
    img = img.crop((dx, dy, img.width - dx, img.height - dy))
    if light != 1.0:
        img = ImageEnhance.Brightness(img).enhance(light)
    if warmth:
        r, g, b = img.split()
        r = r.point(lambda v: min(255, v + warmth))
        b = b.point(lambda v: max(0, v - warmth))
        img = Image.merge("RGB", (r, g, b))
    return _jpeg(img, quality=quality)


def _cut_out(item: Image.Image, lightest: int = 185, grey: int = 22) -> Image.Image:
    """The item of a photo shot on a white background, the background (and its soft grey shadow)
    made transparent with a soft edge: a pixel is background when it is light (every channel at
    least `lightest`) and colourless (its channels within `grey` of each other)."""
    rgb = item.convert("RGB")
    low = ImageOps.grayscale(rgb).point(lambda v: 0)  # all black, the size of the photo
    r, g, b = rgb.split()
    darkest = ImageChops.darker(ImageChops.darker(r, g), b)
    brightest = ImageChops.lighter(ImageChops.lighter(r, g), b)
    light = darkest.point(lambda v: 255 if v >= lightest else 0)
    colourless = ImageChops.subtract(brightest, darkest).point(lambda v: 255 if v <= grey else 0)
    background = Image.composite(light, low, colourless)
    mask = ImageOps.invert(background).filter(ImageFilter.MinFilter(3))
    out = rgb.convert("RGBA")
    out.putalpha(mask.filter(ImageFilter.GaussianBlur(1.2)))
    return out


def _kraft(size: tuple[int, int], tone: tuple[int, int, int], seed: int) -> Image.Image:
    """Kraft paper, cardboard or a table top: a tone with grain and short fibres."""
    w, h = size
    grain = Image.effect_noise(size, 22).convert("RGB")
    base = Image.blend(Image.new("RGB", size, tone), grain, 0.08)
    d = ImageDraw.Draw(base)
    rnd = random.Random(seed)
    for _ in range(w * h // 900):
        x, y = rnd.randrange(w), rnd.randrange(h)
        shade = rnd.randint(-28, 18)
        colour = tuple(max(0, min(255, c + shade)) for c in tone)
        d.line((x, y, x + rnd.randint(-9, 9), y + rnd.randint(-3, 3)), fill=colour, width=1)
    return base.filter(ImageFilter.GaussianBlur(0.4))


def packed_parcel(item: bytes, label: list[str], seed: int = 7) -> bytes:
    """An order packed for the courier, photographed from above: the item (a real photo shot on a
    white background, cut out) in an open kraft box on tissue paper, clear tape on the top flap,
    the shipping label (`label`: its lines, the first one larger) on the front flap."""
    w, h = 900, 900
    rnd = random.Random(seed)
    photo = _kraft((w, h), (205, 193, 175), seed)  # the table
    flap = _kraft((w, h), (192, 150, 104), seed + 1)
    inside = _kraft((w, h), (150, 110, 70), seed + 2)
    box = (175, 195, 725, 705)  # the inside of the box
    flaps = [
        [(box[0], box[1]), (box[2], box[1]), (box[2] - 40, 55), (box[0] + 40, 55)],
        [(box[0], box[3]), (box[2], box[3]), (box[2] - 25, 860), (box[0] + 25, 860)],
        [(box[0], box[1]), (box[0], box[3]), (40, box[3] - 30), (60, box[1] + 30)],
        [(box[2], box[1]), (box[2], box[3]), (860, box[3] - 30), (840, box[1] + 30)],
    ]
    for i, poly in enumerate(flaps):
        mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mask).polygon(poly, fill=255)
        photo.paste(ImageEnhance.Brightness(flap).enhance((1.04, 0.92, 0.97, 0.88)[i]), None, mask)
        ImageDraw.Draw(photo).line([*poly, poly[0]], fill=(150, 112, 74), width=2)
    hole = Image.new("L", (w, h), 0)
    ImageDraw.Draw(hole).rectangle(box, fill=255)
    photo.paste(inside, None, hole)
    d = ImageDraw.Draw(photo, "RGBA")
    for k in range(18):  # the walls' shadow
        d.rectangle(
            (box[0] + k, box[1] + k, box[2] - k // 3, box[3] - k // 3), outline=(60, 40, 20, 14)
        )
    # tissue paper lining the box: one pale sheet, its edge uneven, soft folds across it
    tissue = Image.new("RGB", (w, h), (243, 237, 226))
    td = ImageDraw.Draw(tissue)
    for _ in range(16):
        x0, y0 = rnd.randint(box[0], box[2]), box[1]
        x1, y1 = rnd.randint(box[0] - 120, box[2] + 120), box[3]
        td.line((x0, y0, x1, y1), fill=(222, 214, 200), width=rnd.randint(3, 7))
        td.line((x0 + 6, y0, x1 + 6, y1), fill=(252, 250, 244), width=rnd.randint(2, 4))
    tissue = tissue.filter(ImageFilter.GaussianBlur(4))
    edge = []
    for t in range(24):  # the sheet's outline, a little uneven, inside the walls
        a = 2 * math.pi * t / 24
        rx, ry = (box[2] - box[0]) / 2 - 22, (box[3] - box[1]) / 2 - 22
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        k = 1.25 + rnd.uniform(-0.06, 0.04)  # a rounded square, clipped by the walls
        px = cx + max(-rx, min(rx, rx * k * math.cos(a)))
        py = cy + max(-ry, min(ry, ry * k * math.sin(a)))
        edge.append((px, py))
    sheet = Image.new("L", (w, h), 0)
    ImageDraw.Draw(sheet).polygon(edge, fill=235)
    photo.paste(tissue, None, sheet.filter(ImageFilter.GaussianBlur(1.5)))
    # the item and its shadow
    thing = _cut_out(Image.open(io.BytesIO(item)))
    side = min(box[2] - box[0], box[3] - box[1]) - 60
    thing.thumbnail((side, side))
    thing = thing.rotate(-6, resample=Image.Resampling.BICUBIC, expand=True)
    x, y = (box[0] + box[2] - thing.width) // 2, (box[1] + box[3] - thing.height) // 2
    shadow = Image.new("RGBA", thing.size, (40, 26, 12, 0))
    shadow.putalpha(thing.getchannel("A").point(lambda v: v * 110 // 255))
    shadow = shadow.filter(ImageFilter.GaussianBlur(12))
    photo.paste(shadow, (x + 16, y + 20), shadow)
    photo.paste(thing, (x, y), thing)
    d = ImageDraw.Draw(photo, "RGBA")
    d.polygon([(330, 40), (570, 40), (575, 205), (325, 205)], fill=(235, 220, 190, 70))  # tape
    # the shipping label, turned a little
    lw, lh = 340, 150
    tag = Image.new("RGBA", (lw, lh), (252, 252, 248, 255))
    ld = ImageDraw.Draw(tag)
    ld.rectangle((0, 0, lw - 1, lh - 1), outline=(190, 190, 185), width=2)
    for i, line in enumerate(label[:4]):
        ld.text((14, 12 + 32 * i), line, fill=(25, 25, 25), font=_font(22 if i == 0 else 18))
    for k in range(40):  # the barcode
        ld.rectangle(
            (lw - 104 + k * 2, 16, lw - 104 + k * 2 + rnd.choice((0, 1)), 66), fill=(20, 20, 20)
        )
    tag = tag.rotate(3, resample=Image.Resampling.BICUBIC, expand=True)
    photo.paste(tag, (box[0] + 100, 726), tag)
    # a phone photo: soft, the light from the top left
    glow = Image.radial_gradient("L").resize((w * 2, h * 2)).crop((300, 300, 300 + w, 300 + h))
    darker = ImageEnhance.Brightness(photo).enhance(0.8)
    photo = Image.composite(photo, darker, ImageOps.invert(glow))
    return _jpeg(photo.filter(ImageFilter.GaussianBlur(0.5)), quality=86)


def labelled_parcel(photo: bytes, label: list[str]) -> bytes:
    """A real photo of a parcel being taped (photos/colis.jpg) with the order's shipping label
    stuck on the box's front (`label`: its lines, the first one larger): white paper, a thin
    shadow, dark print, slightly turned like a sticker put on by hand."""
    img = Image.open(io.BytesIO(photo)).convert("RGB")
    w, h = img.size
    # the front face of the box spans about x 17-57 % and y 40-85 % of this photo
    lw, lh = int(w * 0.25), int(h * 0.245)
    sticker = Image.new("RGBA", (lw, lh), (0, 0, 0, 0))
    d = ImageDraw.Draw(sticker)
    d.rounded_rectangle(
        (0, 0, lw - 1, lh - 1), 6, fill=(247, 246, 242, 255), outline=(214, 212, 205)
    )
    y = 12
    for i, line in enumerate(label[:4]):
        f = _font(22 if i == 0 else 16)
        d.text((14, y), line, fill=(28, 28, 30), font=f)
        y += 30 if i == 0 else 23
    d.rectangle((14, lh - 26, lw - 14, lh - 14), fill=(28, 28, 30))  # the barcode strip
    for x in range(16, lw - 16, 7):
        d.line((x, lh - 26, x, lh - 14), fill=(247, 246, 242), width=2)
    sticker = sticker.rotate(-2.5, resample=Image.BICUBIC, expand=True)
    shadow = Image.new("RGBA", sticker.size, (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 70), (0, 0, *sticker.size), sticker.split()[3])
    at = (int(w * 0.24), int(h * 0.5))
    img.paste(shadow.filter(ImageFilter.GaussianBlur(3)), (at[0] + 3, at[1] + 4), shadow)
    img.paste(sticker, at, sticker)
    return _jpeg(img, quality=88)


def studio_bottle(
    label: list[str], liquid: tuple[int, int, int] = (176, 158, 52), seed: int = 3
) -> bytes:
    """A product shot of a glass bottle (for a product the demo has no real photo of): a studio
    background, the bottle with its liquid, lit from the left, a cork, a kraft label (`label`:
    its lines, the first one larger)."""
    w, h = 900, 900
    rnd = random.Random(seed)
    back = Image.linear_gradient("L").resize((w, h)).point(lambda v: 236 - v // 9)
    photo = Image.merge("RGB", (back, back.point(lambda v: v - 3), back.point(lambda v: v - 9)))
    shadow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(shadow).ellipse((250, 770, 650, 830), fill=90)
    photo.paste((70, 60, 50), None, shadow.filter(ImageFilter.GaussianBlur(14)))
    # the bottle's shape, its liquid lit from the left (one colour per column)
    shape = Image.new("L", (w, h), 0)
    sd = ImageDraw.Draw(shape)
    sd.rounded_rectangle((310, 300, 590, 800), 70, fill=255)
    sd.polygon([(410, 250), (490, 250), (590, 380), (310, 380)], fill=255)  # the shoulder
    sd.rounded_rectangle((410, 120, 490, 320), 18, fill=255)  # the neck
    lit = Image.new("RGB", (w, h))
    ld = ImageDraw.Draw(lit)
    for x in range(300, 600):
        k = (x - 310) / 280
        f = 1.22 - 0.62 * k
        ld.line((x, 0, x, h), fill=tuple(min(255, int(c * f)) for c in liquid))
    photo.paste(lit, None, shape.filter(ImageFilter.GaussianBlur(1)))
    gloss = Image.new("L", (w, h), 0)
    ImageDraw.Draw(gloss).rounded_rectangle((340, 340, 362, 770), 11, fill=150)
    photo.paste((255, 255, 245), None, gloss.filter(ImageFilter.GaussianBlur(5)))
    ImageDraw.Draw(photo).rounded_rectangle((402, 70, 498, 132), 8, fill=(170, 128, 82))  # cork
    tag = Image.new("RGB", (240, 200), (214, 186, 140))
    t = ImageDraw.Draw(tag)
    for _ in range(300):
        t.point((rnd.randrange(240), rnd.randrange(200)), fill=(196, 166, 120))
    t.rectangle((6, 6, 233, 193), outline=(120, 90, 50), width=2)
    for i, line in enumerate(label[:4]):
        size = 26 if i == 0 else 18
        width = t.textlength(line, font=_font(size))
        t.text(((240 - width) / 2, 22 + 40 * i), line, fill=(60, 40, 20), font=_font(size))
    photo.paste(tag, (330, 470))
    return _jpeg(photo.filter(ImageFilter.GaussianBlur(0.6)), quality=88)
