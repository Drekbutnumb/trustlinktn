"""Compact outline of every drawing: variants, props, block comments, section labels, headings, buttons, and the
logic's comments. Lines shared by 5+ drawings (the common shell) are dropped. Output: outlines/<name>.md."""

import collections
import html
import pathlib
import re

DES = pathlib.Path(__file__).resolve().parents[1]  # docs/design, on any PC
OUT = pathlib.Path(__file__).with_name("outlines")  # gitignored
OUT.mkdir(exist_ok=True)
serve = (DES / "preview/serve.py").read_text(encoding="utf-8")

files = sorted(p for p in DES.glob("*-desktop.dc.html") if not p.name.startswith("landing"))
TAG = re.compile(r"<[^>]+>")


def clean(t):
    t = html.unescape(TAG.sub(" ", t))
    return re.sub(r"\s+", " ", t).strip()


def extract(s):
    tpl_end = s.find('<script type="text/x-dc"')
    tpl, js = s[:tpl_end], s[tpl_end:]
    body = tpl[tpl.find("<body") :] if "<body" in tpl else tpl
    items = []
    for m in re.finditer(
        r"<!--(.*?)-->|<h[12][^>]*>(.*?)</h[12]>|class=\"dp-k\"[^>]*>([^<{]{3,80})<|<button[^>]*>(.*?)</button>|<a [^>]*class=\"[^\"]*(?:tl-link|hm-go|sp-tool)[^\"]*\"[^>]*>(.*?)</a>",
        body,
        re.S,
    ):
        c, h, k, b, a = m.groups()
        if c is not None:
            t = clean(c)
            if t and len(t) < 400:
                items.append("# " + t)
        elif h is not None:
            t = clean(h)
            if t and "{{" not in t:
                items.append("H " + t)
        elif k is not None:
            items.append("K " + clean(k))
        else:
            t = clean(b if b is not None else a)
            if t and len(t) < 70 and not re.fullmatch(r"[\W\d{}.]*", t):
                items.append("B " + t)
    for m in re.finditer(r"^\s*// (.{6,240})$", js, re.M):
        items.append("// " + m.group(1).strip())
    props = re.search(r"data-props='([^']*)'", s)
    return items, props.group(1) if props else ""


data = {}
count = collections.Counter()
for p in files:
    items, props = extract(p.read_text(encoding="utf-8"))
    seen = []
    for x in items:
        if x not in seen:
            seen.append(x)
    data[p.name] = (seen, props)
    count.update(set(seen))

for name, (items, props) in data.items():
    stem = name.replace(".dc.html", "")
    var = re.search(r'    "%s": (\{.*?\}\}),\n' % re.escape(stem), serve, re.S)
    keep = [x for x in items if count[x] < 5 or x.startswith("K ")]
    btns = sorted({x[2:] for x in keep if x.startswith("B ")})
    lines = [
        "# " + stem,
        "",
        "props: " + props[:900],
        "",
        "variants: " + (var.group(1)[:1500] if var else "-"),
        "",
        "## blocks, labels, headings (in order)",
    ]
    lines += [x for x in keep if not x.startswith("B ") and not x.startswith("// ")]
    lines += ["", "## buttons and links", "; ".join(btns), "", "## logic notes"]
    lines += [x[3:] for x in keep if x.startswith("// ")]
    (OUT / (stem + ".md")).write_text("\n".join(lines), encoding="utf-8")
    print(f"{stem:22} items {len(keep):4}  chars {sum(len(l) for l in lines):6}")
