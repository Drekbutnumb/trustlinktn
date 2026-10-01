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
    "dashboard-desktop": {"orders": {"tab": "orders"}, "packing": {"tab": "orders", "view": "packing"}, "products": {"tab": "products"}, "products-stock": {"tab": "products", "view": "stock"}, "products-releases": {"tab": "products", "view": "releases"}, "product": {"tab": "products", "view": "product"}, "inbox": {"tab": "inbox"}, "analysis": {"tab": "analysis"}, "analysis-sales": {"tab": "analysis", "view": "sales"}, "analysis-photo": {"tab": "analysis", "view": "photo"}, "analysis-carrier": {"tab": "analysis", "view": "carrier"}, "market": {"tab": "market"}, "market-demand": {"tab": "market", "view": "demand"}, "market-watch": {"tab": "market", "view": "watch"}, "market-tags": {"tab": "market", "view": "tags"}, "delivery": {"tab": "delivery"}, "delivery-transit": {"tab": "delivery", "view": "transit"}, "delivery-returns": {"tab": "delivery", "view": "returns"}, "delivery-cash": {"tab": "delivery", "view": "cash"}, "reputation": {"tab": "reputation"}, "reputation-disputes": {"tab": "reputation", "view": "disputes"}, "reputation-reviews": {"tab": "reputation", "view": "reviews"}, "reputation-card": {"tab": "reputation", "view": "card"}, "settings": {"tab": "settings"}, "settings-rules": {"tab": "settings", "view": "rules"}, "settings-alerts": {"tab": "settings", "view": "alerts"}, "settings-replies": {"tab": "settings", "view": "replies"}, "new": {"account": "new"}},
    "orders-desktop": {"list": {"view": "list"}, "placed": {"stage": "placed"}, "confirmed": {"stage": "confirmed"}, "arrived": {"stage": "arrived"}, "received": {"stage": "received"}, "done": {"stage": "done"}, "problem": {"stage": "problem"},
                       "store": {"role": "store", "stage": "placed"}, "store-confirmed": {"role": "store", "stage": "confirmed"}, "store-list": {"role": "store", "view": "list"}},
    "post-desktop": {"question": {"post": "question"}, "store-post": {"post": "store"}, "mine": {"post": "mine"}, "host": {"post": "mine", "role": "host"}, "as-store": {"role": "store"}},
    "home-desktop": {"store": {"role": "store"}, "new": {"account": "new"}, "avous-old": {"avous": "old"}, "again": {"visit": "again"}, "loading": {"load": "loading"}, "market": {"feed": "market"}, "market-grid": {"feed": "market", "market": "grid"}, "market-store": {"feed": "market", "role": "store"}, "community": {"feed": "community"},
                     "community-host": {"feed": "community", "role": "host"}, "community-store": {"feed": "community", "role": "store"}},
    "verify-desktop": {"store": {"role": "store"}},
    "disputes-desktop": {"store": {"role": "store"}, "empty": {"state": "empty"}},
    "claim-desktop": {"empty": {"state": "empty"}, "duplicate": {"state": "duplicate"}, "masking": {"state": "masking"},
                      "ready": {"state": "ready"}, "blocked": {"state": "blocked"}, "sent": {"state": "sent"},
                      "store": {"role": "store"}, "store-ready": {"role": "store", "state": "ready"}},
    "dispute-desktop": {"public": {"viewer": "public"}, "guest": {"viewer": "guest"},
                        "store": {"viewer": "store", "stage": "awaiting"},
                        "filed": {"stage": "filed"}, "filed-store": {"viewer": "store", "stage": "filed"},
                        "evidence": {"stage": "evidence"}, "review": {"viewer": "public", "stage": "review"},
                        "unanswered": {"viewer": "store", "stage": "unanswered"}, "proposal": {"stage": "proposal"},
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


class Handler(SimpleHTTPRequestHandler):
    """Serves the preview folder; the drawings are re-read on every page load."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def do_GET(self):
        if self.path.split("?")[0].endswith((".html", "/")):
            build()  # edit a .dc.html, refresh the page: no restart
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):  # quiet
        pass


if __name__ == "__main__":
    pages = build()
    print("\n".join(pages))
    ThreadingHTTPServer.allow_reuse_address = True
    print("serving http://127.0.0.1:8765/  (Ctrl+C to stop; edit a drawing, then refresh)")
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
