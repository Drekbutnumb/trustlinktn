from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets"
RED = (231, 0, 19, 255)
LIGHT = (245, 247, 250, 255)
BG = (10, 12, 16, 255)
SS = 4


def mark(size: int, share: float, *, bg=None, neutral=LIGHT, red=RED) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), bg or (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    unit = big * share / 34
    off = (big - 34 * unit) / 2
    stroke = max(1, round(2.6 * unit))

    def ring(x: float, color) -> None:
        box = [off + x * unit, off + 9 * unit, off + (x + 18) * unit, off + 25 * unit]
        d.rounded_rectangle(box, radius=8 * unit, outline=color, width=stroke)

    ring(2, red)
    ring(14, neutral)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    mark(1024, 0.62, bg=BG).save(ASSETS / "icon.png")
    mark(1024, 0.5).save(ASSETS / "android-icon-foreground.png")
    Image.new("RGBA", (1024, 1024), BG).save(ASSETS / "android-icon-background.png")
    mark(1024, 0.5, neutral=(255, 255, 255, 255), red=(255, 255, 255, 255)).save(
        ASSETS / "android-icon-monochrome.png"
    )
    mark(512, 0.9).save(ASSETS / "splash-icon.png")
    mark(48, 0.86, bg=BG).save(ASSETS / "favicon.png")
    print("icons written to", ASSETS)


if __name__ == "__main__":
    main()
