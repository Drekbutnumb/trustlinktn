import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEXTWIDTH = 453.54
TEXTHEIGHT = 700.0
PX_TO_PT = 72 / 300
MIN_PT = 7.6


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    return struct.unpack(">II", head[16:24])


def smallest_font(puml):
    sizes = [11]
    text = puml.read_text(encoding="utf-8")
    if re.search(r"^\s*class\s|^\s*(abstract|enum|interface)\s", text, re.M):
        sizes.append(10)
    for m in re.finditer(r"FontSize\s+(\d+(?:\.\d+)?)", text):
        sizes.append(float(m.group(1)))
    for m in re.finditer(r"<size:(\d+)>", text):
        sizes.append(float(m.group(1)))
    return min(sizes)


def length(value, tw=TEXTWIDTH, th=TEXTHEIGHT):
    m = re.fullmatch(r"\s*([\d.]*)\s*\\(textwidth|linewidth|textheight)\s*", value)
    if m:
        k = float(m.group(1) or 1)
        return k * (th if m.group(2) == "textheight" else tw)
    m = re.fullmatch(r"\s*([\d.]+)\s*(cm|mm|pt)\s*", value)
    if m:
        return float(m.group(1)) * {"cm": 28.4528, "mm": 2.84528, "pt": 1}[m.group(2)]
    return None


def main():
    files = sys.argv[1:] or sorted(str(p) for p in (ROOT / "chapters").glob("*.tex"))
    out = ROOT / "uml" / "out"
    src = ROOT / "uml" / "src"
    bad = 0
    for name in files:
        tex = Path(name)
        if not tex.is_absolute():
            tex = ROOT / tex
        body = tex.read_text(encoding="utf-8")
        sideways = [(s.start(), s.end()) for s in re.finditer(r"\\begin\{sidewaysfigure\}.*?\\end\{sidewaysfigure\}", body, re.S)]
        for m in re.finditer(r"\\includegraphics\[([^\]]*)\]\{([^}]+)\}", body):
            rot = any(a <= m.start() < b for a, b in sideways)
            tw, th = (TEXTHEIGHT, TEXTWIDTH) if rot else (TEXTWIDTH, TEXTHEIGHT)
            stem = Path(m.group(2)).stem
            png = out / f"{stem}.png"
            puml = src / f"{stem}.puml"
            if not png.exists() or not puml.exists():
                continue
            w_px, h_px = png_size(png)
            nat_w, nat_h = w_px * PX_TO_PT, h_px * PX_TO_PT
            opts = dict(
                (k.strip(), v) for k, v in (o.split("=", 1) for o in m.group(1).split(",") if "=" in o)
            )
            scales = []
            if "width" in opts and length(opts["width"], tw, th):
                scales.append(length(opts["width"], tw, th) / nat_w)
            if "height" in opts and length(opts["height"], tw, th):
                scales.append(length(opts["height"], tw, th) / nat_h)
            if "scale" in opts:
                scales.append(float(opts["scale"]))
            s = min(scales) if scales else 1.0
            font = smallest_font(puml) * s
            printed_h = nat_h * s
            flags = []
            if font < MIN_PT:
                flags.append(f"FONT {font:.2f}pt < {MIN_PT}")
            if printed_h > th - 40:
                flags.append(f"TOO TALL {printed_h:.0f}pt")
            if nat_w * s > tw + 1:
                flags.append("WIDER THAN TEXT")
            bad += bool(flags)
            status = "; ".join(flags) if flags else "ok"
            print(f"{tex.name:16} {stem + (' (sideways)' if rot else ''):34} {w_px}x{h_px}px font {font:.2f}pt height {printed_h:.0f}pt  {status}")
    print(f"{bad} problem figure(s)")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
