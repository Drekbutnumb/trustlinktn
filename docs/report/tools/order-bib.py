import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def expand(path, seen):
    text = path.read_text(encoding="utf-8")

    def sub(m):
        name = m.group(1)
        if name.startswith("chapters/bib-"):
            return ""
        p = ROOT / (name if name.endswith(".tex") else name + ".tex")
        if p in seen or not p.exists():
            return ""
        seen.add(p)
        return expand(p, seen)

    return re.sub(r"\\input\{([^}]+)\}", sub, text)


def items(path):
    text = path.read_text(encoding="utf-8")
    parts = re.split(r"(?=\\bibitem\{)", text)
    out = {}
    for part in parts:
        m = re.match(r"\\bibitem\{([^}]+)\}", part)
        if m:
            out[m.group(1)] = part.strip()
    return out


def main():
    doc = expand(ROOT / "main.tex", set())
    order = []
    for m in re.finditer(r"\\cite\{([^}]+)\}", doc):
        for key in m.group(1).split(","):
            key = key.strip()
            if key not in order:
                order.append(key)
    rank = {k: i for i, k in enumerate(order)}
    known = set()
    status = 0
    for n in range(1, 6):
        main_file = ROOT / "chapters" / f"bib-c{n}.tex"
        extra = ROOT / "chapters" / f"bib-c{n}-extra.tex"
        entries = items(main_file)
        if extra.exists():
            entries.update(items(extra))
        known.update(entries)
        uncited = [k for k in entries if k not in rank]
        keys = sorted(entries, key=lambda k: (rank.get(k, 10**9), k))
        main_file.write_text("\n\n".join(entries[k] for k in keys) + "\n", encoding="utf-8", newline="\n")
        if extra.exists():
            extra.unlink()
        print(f"bib-c{n}: {len(keys)} items" + (f", uncited: {', '.join(uncited)}" if uncited else ""))
    missing = [k for k in order if k not in known]
    if missing:
        print("cited but not defined: " + ", ".join(missing))
        status = 1
    sys.exit(status)


if __name__ == "__main__":
    main()
