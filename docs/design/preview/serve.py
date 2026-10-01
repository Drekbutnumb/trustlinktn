"""Preview the design drawings in a normal browser, without the Design-canvas app.

    uv run --no-project python docs/design/preview/serve.py        # then open http://127.0.0.1:8765/

Copies every ../*.dc.html next to the runtime (support.js) and writes the role variants
(the drawings read role / viewer / stage from the data-props defaults), then serves the folder.
Generated files are ignored by git; edit the drawings in ../, never here.
"""
import re
import shutil
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESIGN = HERE.parent
VARIANTS = {  # file stem -> {suffix: {prop: value}}
    "home-desktop": {"store": {"role": "store"}, "new": {"account": "new"}},
    "verify-desktop": {"store": {"role": "store"}},
    "dispute-desktop": {"public": {"viewer": "public"}, "store": {"viewer": "store", "role": "store", "stage": "awaiting"},
                        "resolved": {"stage": "resolved"}, "decided": {"stage": "decided"}},
}


def with_props(html: str, props: dict) -> str:
    for key, value in props.items():
        html, n = re.subn(r'("%s":\{"editor":"enum","default":")[^"]*(")' % key, r"\g<1>%s\2" % value, html)
        assert n == 1, key
    return html


def build() -> list[str]:
    pages = []
    for src in sorted(DESIGN.glob("*.dc.html")):
        stem = src.name.replace(".dc.html", "")
        html = src.read_text(encoding="utf-8")
        (HERE / f"{stem}.html").write_text(html, encoding="utf-8")
        pages.append(f"{stem}.html")
        for suffix, props in VARIANTS.get(stem, {}).items():
            (HERE / f"{stem}-{suffix}.html").write_text(with_props(html, props), encoding="utf-8")
            pages.append(f"{stem}-{suffix}.html")
    links = "\n".join(f'<li><a href="{p}">{p}</a></li>' for p in pages)
    (HERE / "index.html").write_text(
        "<!doctype html><meta charset=utf-8><title>TrustLinkTN drawings</title>"
        "<body style='font:15px system-ui;padding:24px;background:#0A0C10;color:#F5F7FA'>"
        f"<h1>Drawings</h1><ul>{links}</ul><p>Edit the .dc.html files in docs/design, rerun serve.py.</p>",
        encoding="utf-8",
    )
    return pages


if __name__ == "__main__":
    pages = build()
    print("\n".join(pages))
    ThreadingHTTPServer.allow_reuse_address = True
    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(HERE), **k)  # noqa: E731
    print("serving http://127.0.0.1:8765/  (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", 8765), handler).serve_forever()
