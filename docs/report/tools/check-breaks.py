import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BS = chr(92)
TOP_CONTENT = 780
BOTTOM_CONTENT = 60
SECTION_SIZE = 17.2
SUBSECTION_SIZE = 14.3


def norm(text):
    text = unicodedata.normalize("NFKC", text)
    text = text.replace("–", "-").replace("—", "-").replace("--", "-")
    return re.sub(r"\s+", " ", text).strip().lower()


def runin_titles():
    titles = set()
    pattern = re.compile(re.escape(BS + "runin") + r"(?:\[\d+\])?\{((?:[^{}]|\{[^{}]*\})*)\}")
    for tex in (ROOT / "chapters").glob("*.tex"):
        for m in pattern.finditer(tex.read_text(encoding="utf-8")):
            t = m.group(1)
            t = re.sub(re.escape(BS) + r"[a-zA-Z]+\{([^{}]*)\}", r"\1", t)
            t = t.replace("~", " ").replace(BS, "")
            titles.add(norm(t))
    return titles


def kind_of(line, runins):
    text = norm(line["text"])
    if abs(line["size"] - SECTION_SIZE) < 0.4:
        return "section"
    if abs(line["size"] - SUBSECTION_SIZE) < 0.4:
        return "subsection"
    if text in runins:
        return "runin"
    if re.match(r"^table \d+\.\d+:", text):
        return "table caption"
    return None


def main():
    text_file = Path(sys.argv[1])
    pages = json.loads(text_file.read_text(encoding="utf-8"))
    runins = runin_titles()
    problems = []
    for page in pages:
        lines = [l for l in page["lines"] if BOTTOM_CONTENT < l["y"] < TOP_CONTENT]
        lines.sort(key=lambda l: -l["y"])
        for i, line in enumerate(lines):
            kind = kind_of(line, runins)
            if kind is None:
                continue
            below = [l for l in lines[i + 1 :] if kind_of(l, runins) in (None, "table caption")]
            need = 3 if kind == "table caption" else 2
            if len(below) < need and page["n"] < len(pages):
                problems.append((page["n"], kind, line["text"].strip(), len(below)))
    out = [f"page {n}: {kind} '{text[:70]}' has {count} line(s) of its own content below it" for n, kind, text, count in problems]
    out.append(f"{len(problems)} stranded heading(s)")
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text("\n".join(out) + "\n", encoding="utf-8")
    sys.stdout.buffer.write(("\n".join(out) + "\n").encode("utf-8", "replace"))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
