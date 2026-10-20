import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "figures" / "screens"
OUT = ROOT / "figures" / "composed"

PAGE_W_CM = 16.0
MAX_H_CM = 18.5
READABLE_CM = 11.0
TOLERANCE = 0.2
CANVAS_W = 2200
GAP = 56
PAD = 34
WHITE = (255, 255, 255)


def rounded(img, radius):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=radius, fill=255
    )
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.paste(img.convert("RGB"), (0, 0), mask)
    return out


def desktop_panel(img, dark):
    radius = max(12, img.width // 100)
    body = rounded(img, radius)
    ImageDraw.Draw(body).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1],
        radius=radius,
        outline=(60, 66, 78, 255) if dark else (212, 212, 207, 255),
        width=max(2, img.width // 1000),
    )
    return body


def phone_panel(img):
    w, h = img.size
    bezel = max(16, w // 24)
    outer = Image.new("RGBA", (w + 2 * bezel, h + 2 * bezel), (0, 0, 0, 0))
    ImageDraw.Draw(outer).rounded_rectangle(
        [0, 0, outer.width - 1, outer.height - 1], radius=int(w * 0.13), fill=(22, 24, 29, 255)
    )
    outer.alpha_composite(rounded(img, int(w * 0.1)), (bezel, bezel))
    return outer


def with_shadow(panel, strength=0.18):
    blur = max(14, panel.width // 80)
    drop = max(8, panel.width // 180)
    margin = 3 * blur
    out = Image.new("RGBA", (panel.width + 2 * margin, panel.height + 2 * margin), (0, 0, 0, 0))
    tint = Image.new("RGBA", panel.size, (18, 21, 27, 255))
    tint.putalpha(panel.split()[3].point(lambda a: int(a * strength)))
    out.alpha_composite(tint, (margin, margin + drop))
    out = out.filter(ImageFilter.GaussianBlur(blur))
    out.alpha_composite(panel, (margin, margin))
    return out, margin


def fit_height(img, height):
    return img.resize((max(1, round(img.width * height / img.height)), height), Image.LANCZOS)


def row_height(rows):
    heights = []
    for r in rows:
        aspect = sum(p.width / p.height for p in r)
        heights.append((CANVAS_W - 2 * PAD - GAP * (len(r) - 1)) / aspect)
    h = min(heights)
    return h, h * len(rows) + GAP * (len(rows) - 1) + 2 * PAD


def printed(rows, desktop):
    h, total = row_height(rows)
    shrink = min(1.0, (MAX_H_CM / PAGE_W_CM) / (total / CANVAS_W))
    desktop_cm = h * desktop.width / desktop.height / CANVAS_W * shrink * PAGE_W_CM
    height_cm = total / CANVAS_W * shrink * PAGE_W_CM
    return min(desktop_cm, READABLE_CM), height_cm


def choose(options, desktop):
    measured = [(kind, rows, *printed(rows, desktop)) for kind, rows in options]
    best_width = max(m[2] for m in measured)
    close = [m for m in measured if m[2] >= best_width * (1 - TOLERANCE)]
    kind, rows, _, _ = min(close, key=lambda m: m[3])
    return kind, rows


def render(name, kind, rows):
    h, total = row_height(rows)
    h = int(h)
    canvas = Image.new("RGBA", (CANVAS_W, int(total) + 2 * PAD), WHITE + (255,))
    y = PAD
    for r in rows:
        scaled = [fit_height(p, h) for p in r]
        width = sum(p.width for p in scaled) + GAP * (len(scaled) - 1)
        x = (CANVAS_W - width) // 2
        for p in scaled:
            shadowed, margin = with_shadow(p)
            canvas.alpha_composite(shadowed, (x - margin, y - margin))
            x += p.width + GAP
        y += h + GAP
    final = canvas.convert("RGB")
    box = Image.eval(final, lambda v: 255 - v).getbbox()
    if box:
        final = final.crop(
            (
                max(0, box[0] - PAD),
                max(0, box[1] - PAD),
                min(final.width, box[2] + PAD),
                min(final.height, box[3] + PAD),
            )
        )
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.jpg"
    final.save(path, "JPEG", quality=85, subsampling=2, optimize=True)
    cm_h = final.height / final.width * PAGE_W_CM
    return {
        "name": name,
        "kind": kind,
        "px": list(final.size),
        "height_cm_at_textwidth": round(cm_h, 1),
    }


def load(file):
    p = SHOTS / file
    return Image.open(p).convert("RGB") if p.exists() else None


def compose(name):
    d_l, d_d = load(f"{name}.png"), load(f"{name}-dark.png")
    if d_l is None or d_d is None:
        return {"name": name, "skipped": "light or dark website shot missing"}
    p_l, p_d = load(f"{name}-app.png"), load(f"{name}-app-dark.png")
    D_l, D_d = desktop_panel(d_l, False), desktop_panel(d_d, True)
    portrait = D_l.width / D_l.height < 0.8
    if p_l is not None and p_d is not None:
        P_l, P_d = phone_panel(p_l), phone_panel(p_d)
        if portrait:
            return render(name, "line", [[D_l, P_l, D_d, P_d]])
        return render(name, "rows", [[D_l, P_l], [D_d, P_d]])
    if portrait:
        return render(name, "line", [[D_l, D_d]])
    kind, rows = choose([("rows", [[D_l], [D_d]]), ("line", [[D_l, D_d]])], D_l)
    return render(name, kind, rows)


def compose_phones(out_name, names):
    light = [load(f"{n}.png") for n in names]
    dark = [load(f"{n}-dark.png") for n in names]
    if any(i is None for i in light + dark):
        return {"name": out_name, "skipped": "a phone shot is missing"}
    return render(
        out_name, "phones", [[phone_panel(i) for i in light], [phone_panel(i) for i in dark]]
    )


def main():
    names = sys.argv[1:] or sorted(
        {
            p.stem
            for p in SHOTS.glob("*.png")
            if not p.stem.endswith(("-dark", "-app")) and not p.stem.startswith("c5-app-")
        }
    )
    results = [compose(n) for n in names]
    results.append(
        compose_phones("c5-app-trio", ["c5-app-market", "c5-app-proofs", "c5-app-ar-orders"])
    )
    results.append(
        compose_phones("c5-app-offline", ["c5-app-offline-order", "c5-app-offline-failure"])
    )
    print(json.dumps(results, indent=1))


if __name__ == "__main__":
    main()
