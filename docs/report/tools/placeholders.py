"""Makes a grey placeholder PNG for every \\includegraphics target that does not exist yet (screenshots still
to capture, logos still to fetch), so the report builds at any time. A placeholder is replaced by the real file
later; real files are never overwritten. Run: uv run python docs/report/tools/placeholders.py"""

import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SEARCH = [ROOT / "figures", ROOT / "uml" / "out"]
MARK = ROOT / "figures" / ".placeholders"  # the list of files that are placeholders


def targets() -> set[str]:
    names: set[str] = set()
    for tex in [*ROOT.glob("chapters/*.tex"), *ROOT.glob("frontmatter/*.tex")]:
        text = re.sub(r"(?<!\\)%.*", "", tex.read_text(encoding="utf-8"))
        names.update(re.findall(r"\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}", text))
    return names


def exists(name: str) -> bool:
    for base in SEARCH:
        for ext in ("", ".png", ".jpg", ".jpeg", ".pdf"):
            if (base / f"{name}{ext}").exists():
                return True
    return False


def main() -> None:
    made = []
    for name in sorted(targets()):
        if exists(name) or name.startswith("uml/"):
            continue
        out = ROOT / "figures" / f"{name}.png"
        if name.count("/") == 0:  # a UML name without its diagram yet
            out = ROOT / "uml" / "out" / f"{name}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        logo = name.startswith("logos/")
        w, h = (600, 600) if logo else (1440, 900)
        im = Image.new("RGB", (w, h), (236, 236, 236))
        d = ImageDraw.Draw(im)
        d.rectangle([4, 4, w - 5, h - 5], outline=(150, 150, 150), width=4)
        try:
            font = ImageFont.truetype("arial.ttf", 34 if not logo else 30)
        except OSError:
            font = ImageFont.load_default()
        d.text((w // 2, h // 2), f"to capture:\n{name}", fill=(110, 110, 110), font=font, anchor="mm", align="center")
        im.save(out)
        made.append(str(out.relative_to(ROOT)))
    MARK.parent.mkdir(parents=True, exist_ok=True)
    previous = set(MARK.read_text().split()) if MARK.exists() else set()
    MARK.write_text("\n".join(sorted(previous | set(made))) + "\n")
    print(f"{len(made)} placeholders made")
    for m in made:
        print("  ", m)


if __name__ == "__main__":
    main()
