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
            tex.write_text(new, encoding="utf-8", newline=chr(10))


COUNTED = re.compile(re.escape(BS) + r"(sub)?section(\*)?(\[[^\]]*\])?\{")
INPUT = re.compile(re.escape(BS) + r"input\{(chapters/[^}]+)\}")


def walk(tex):
    text = tex.read_text(encoding="utf-8")
    pos = 0
    for m in INPUT.finditer(text):
        for hit in COUNTED.finditer(text, pos, m.start()):
            yield tex, hit
        yield from walk(ROOT / (m.group(1) + ".tex"))
        pos = m.end()
    for hit in COUNTED.finditer(text, pos):
        yield tex, hit


def numbered_site(title_norm):
    m = re.match(r"(\d+)\.(\d+)(?:\.(\d+))? ", title_norm)
    if not m:
        return None
    chapter = ROOT / "chapters" / f"chapter{m.group(1)}.tex"
    if not chapter.exists():
        return None
    want = (int(m.group(2)), int(m.group(3) or 0))
    sec = sub = 0
    for tex, hit in walk(chapter):
        if hit.group(2):
            continue
        if hit.group(1):
            sub += 1
        else:
            sec, sub = sec + 1, 0
        if (sec, sub) == want:
            return tex, hit.start()
    return None


def keep_before(tex, at, kind):
    text = tex.read_text(encoding="utf-8")
    start = text.rfind("\n", 0, at) + 1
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
    tex.write_text(text, encoding="utf-8", newline="\n")
    return f"{tex.name}: {kind} keep -> {value}"


def raise_heading(title_norm, kind):
    if kind != "runin":
        site = numbered_site(title_norm)
        if site:
            return keep_before(site[0], site[1], kind)
    for tex in sorted((ROOT / "chapters").glob("*.tex")):
        text = tex.read_text(encoding="utf-8")
        if kind == "runin":
            for m in RUNIN.finditer(text):
                if norm(m.group(2)) == title_norm or norm(m.group(2)).startswith(title_norm[:40]):
                    now = int(m.group(1) or 7)
                    new = f"{BS}runin[{max(now + 10, 18)}]{{{m.group(2)}}}"
                    tex.write_text(text[: m.start()] + new + text[m.end() :], encoding="utf-8", newline=chr(10))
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
                    tex.write_text(text, encoding="utf-8", newline=chr(10))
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
