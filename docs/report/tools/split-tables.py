import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SP = 65536
PAPER = 841.89
MARGIN = 72.27 * 2.5 / 2.54
TEXT = 700.0


def main():
    aux = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "main.aux"
    marks = {}
    for m in re.finditer(r"\\ltpos\{(\d+)\}\{([se])\}\{(\d+)\}\{(-?\d+)\}\{([^}]*)\}", aux.read_text(encoding="utf-8")):
        n, kind, page, y, num = int(m.group(1)), m.group(2), int(m.group(3)), int(m.group(4)) / SP, m.group(5)
        marks.setdefault(n, {})[kind] = (page, y, num)
    split = []
    for n, mk in sorted(marks.items()):
        if "s" not in mk or "e" not in mk:
            continue
        (ps, ys, num), (pe, ye, _) = mk["s"], mk["e"]
        if ps == pe:
            continue
        height = (ys - MARGIN) + (PAPER - MARGIN - ye) + (pe - ps - 1) * TEXT
        reason = "longer than a page" if height >= TEXT else "fits a page"
        split.append(f"table {num or n}: pages {ps}-{pe}, about {height:.0f} pt ({reason})")
    for line in split:
        print(line)
    long_only = all("longer than a page" in s for s in split)
    print(f"{len(split)} split table(s)" + ("" if long_only else ", some fit a page"))
    return 0 if long_only else 1


if __name__ == "__main__":
    sys.exit(main())
