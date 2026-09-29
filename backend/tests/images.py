"""Test image factory (no real photos needed)."""

import io
import random

from PIL import ExifTags, Image, ImageDraw


def make_image(seed: int = 1, size=(320, 240), exif: bool = False, fmt: str = "JPEG") -> bytes:
    rnd = random.Random(seed)
    img = Image.new("RGB", size, (rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255)))
    draw = ImageDraw.Draw(img)
    for _ in range(25):
        x, y = rnd.randint(0, size[0]), rnd.randint(0, size[1])
        color = (rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255))
        draw.rectangle((x, y, x + rnd.randint(10, 90), y + rnd.randint(10, 90)), fill=color)
    buf = io.BytesIO()
    if exif:
        e = Image.Exif()
        e[0x010F] = "TestMake"  # Make
        e[0x0131] = "Snapseed"  # Software (edited)
        e[0x0132] = "2026:09:01 10:00:00"  # DateTime
        e[ExifTags.IFD.GPSInfo] = {1: "N", 2: (36.0, 48.0, 0.0), 3: "E", 4: (10.0, 11.0, 0.0)}
        img.save(buf, format=fmt, exif=e)
    else:
        img.save(buf, format=fmt)
    return buf.getvalue()


# Visually distinct test images (AI similarity between them 0.5-0.78; a crop of the
# same image stays ~0.98). Returned as JPEG bytes.
def _jpeg(img) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def circles(crop: bool = False) -> bytes:
    img = Image.new("RGB", (320, 320), (20, 90, 200))
    draw = ImageDraw.Draw(img)
    for r in range(150, 0, -25):
        draw.ellipse((160 - r, 160 - r, 160 + r, 160 + r), fill=(255, 200 - r, r))
    if crop:
        img = img.crop((30, 30, 300, 300)).resize((320, 320))
    return _jpeg(img)


def checker() -> bytes:
    img = Image.new("RGB", (320, 320), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    for i in range(8):
        for j in range(8):
            if (i + j) % 2:
                draw.rectangle((i * 40, j * 40, i * 40 + 40, j * 40 + 40), fill=(0, 0, 0))
    return _jpeg(img)


def text_banner() -> bytes:
    img = Image.new("RGB", (320, 320), (250, 250, 240))
    draw = ImageDraw.Draw(img)
    for k in range(8):
        draw.text((10, 20 + k * 35), "SOLDES -50% CHAUSSURES NIKE 42", fill=(0, 0, 0))
    return _jpeg(img)
