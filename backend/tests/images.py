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
