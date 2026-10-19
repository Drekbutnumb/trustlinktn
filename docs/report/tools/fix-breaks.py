import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BS = chr(92)
RUNIN = re.compile(re.escape(BS + "runin") + r"(?:\[(\d+)\])?\{((?:[^{}]|\{[^{}]*\})*)\}")
SECTION = re.compile(re.escape(BS) + r"(sub)?section\*?\{([^}]*)\}")
KEEP = BS + "keepwithnext"


def norm(text):
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(re.escape(BS) + r"[a-zA-Z]+\{([^{}]*)\}", r"\1", text)
    text = text.replace("~", " ").replace(BS, "")
    text = text.replace("–", "-").replace("—", "-").replace("--", "-")
    return re.sub(r"\s+", " ", text).strip().lower()


def default_textual():
    for tex in (ROOT / "chapters").glob("chapter*.tex"):
        text = tex.read_text(encoding="utf-8")
        new = text.replace(BS + "runin{Textual Description", BS + "runin[14]{Textual Description")
        if new != text:
            tex.write_text(new, encoding="utf-8")


def raise_heading(title_norm, kind):
    for tex in sorted((ROOT / "chapters").glob("*.tex")):
        text = tex.read_text(encoding="utf-8")
        if kind == "runin":
            for m in RUNIN.finditer(text):
                if norm(m.group(2)) == title_norm or norm(m.group(2)).startswith(title_norm[:40]):
                    now = int(m.group(1) or 7)
                    new = f"{BS}runin[{max(now + 10, 18)}]{{{m.group(2)}}}"
                    tex.write_text(text[: m.start()] + new + text[m.end() :], encoding="utf-8")
                    return f"{tex.name}: runin [{now} -> {max(now + 10, 18)}]"
        else:
            for m in SECTION.finditer(text):
                if norm(m.group(2)) and title_norm.endswith(norm(m.group(2))):
                    start = text.rfind("\n", 0, m.start()) + 1
                    prev_line_start = text.rfind("\n", 0, start - 1) + 1
                    prev = text[prev_line_start:start]
                    km = re.match(re.escape(KEEP) + r"\{(\d+)\}", prev.strip())
                    now = int(km.group(1)) if km else 10
                    value = now + 10
                    line = f"{KEEP}{{{value}}}\n"
                    if km:
                        text = text[:prev_line_start] + line + text[start:]
                    else:
                        text = text[:start] + line + text[start:]
                    tex.write_text(text, encoding="utf-8")
                    return f"{tex.name}: {kind} keep -> {value}"
    return None


def main():
    if "--defaults" in sys.argv:
        default_textual()
        return 0
    report = Path(sys.argv[1]).read_text(encoding="utf-8")
    changed = 0
    for m in re.finditer(r"^page \d+: (section|subsection|runin|table caption) '(.*)' has", report, re.M):
        kind, title = m.group(1), m.group(2)
        if kind == "table caption":
            print("table caption to fix by hand:", title)
            continue
        done = raise_heading(norm(title), kind)
        print(done or f"not found: {kind} {title}")
        changed += bool(done)
    return 0 if changed else 1


if __name__ == "__main__":
    sys.exit(main())
