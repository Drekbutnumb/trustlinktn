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
    "dashboard-desktop": {
        "orders": {"tab": "orders"},
        "packing": {"tab": "orders", "view": "packing"},
        "products": {"tab": "products"},
        "products-stock": {"tab": "products", "view": "stock"},
        "products-releases": {"tab": "products", "view": "releases"},
        "product": {"tab": "products", "view": "product"},
        "product-electronics": {"tab": "products", "view": "product", "cat": "electronics"},
        "product-furniture": {"tab": "products", "view": "product", "cat": "furniture"},
        "product-beauty": {"tab": "products", "view": "product", "cat": "beauty"},
        "inbox": {"tab": "inbox"},
        "analysis": {"tab": "analysis"},
        "analysis-sales": {"tab": "analysis", "view": "sales"},
        "analysis-photo": {"tab": "analysis", "view": "photo"},
        "analysis-carrier": {"tab": "analysis", "view": "carrier"},
        "analysis-reach": {"tab": "analysis", "view": "reach"},
        "market": {"tab": "market"},
        "market-demand": {"tab": "market", "view": "demand"},
        "market-watch": {"tab": "market", "view": "watch"},
        "market-tags": {"tab": "market", "view": "tags"},
        "delivery": {"tab": "delivery"},
        "delivery-zones": {"tab": "delivery", "view": "zones"},
        "delivery-transit": {"tab": "delivery", "view": "transit"},
        "delivery-returns": {"tab": "delivery", "view": "returns"},
        "delivery-cash": {"tab": "delivery", "view": "cash"},
        "reputation": {"tab": "reputation"},
        "reputation-disputes": {"tab": "reputation", "view": "disputes"},
        "reputation-reviews": {"tab": "reputation", "view": "reviews"},
        "reputation-card": {"tab": "reputation", "view": "card"},
        "settings": {"tab": "settings"},
        "settings-rules": {"tab": "settings", "view": "rules"},
        "settings-alerts": {"tab": "settings", "view": "alerts"},
        "settings-replies": {"tab": "settings", "view": "replies"},
        "new": {"account": "new"},
    },
    "order-desktop": {
        "delivery": {"step": "2"},
        "data": {"step": "3"},
        "confirm": {"step": "4"},
        "done": {"step": "done"},
        "new": {"buyer": "new", "step": "2"},
        "waiting": {"buyer": "waiting", "step": "4"},
        "light": {"mode": "light", "step": "2"},
        "light-done": {"mode": "light", "step": "done"},
    },
    "orders-desktop": {
        "list": {"view": "list"},
        "placed": {"stage": "placed"},
        "confirmed": {"stage": "confirmed"},
        "arrived": {"stage": "arrived"},
        "received": {"stage": "received"},
        "done": {"stage": "done"},
        "problem": {"stage": "problem"},
        "store": {"role": "store", "stage": "placed"},
        "store-confirmed": {"role": "store", "stage": "confirmed"},
        "store-list": {"role": "store", "view": "list"},
    },
    "store-desktop": {
        "products": {"tab": "products"},
        "products-time": {"tab": "products", "products": "time"},
        "products-list": {"tab": "products", "products": "list"},
        "products-look": {"tab": "products", "products": "look"},
        "posts": {"tab": "posts"},
        "buyers": {"tab": "buyers"},
        "disputes": {"tab": "disputes"},
        "infos": {"tab": "infos"},
        "journal": {"layout": "journal"},
        "catalogue": {"layout": "catalogue"},
        "video": {"cover": "video"},
        "slide": {"cover": "slide"},
        "tag": {"view": "tag"},
        "light": {"mode": "light"},
        "native": {"store": "jasmin"},
        "native-tag": {"store": "jasmin", "view": "tag"},
        "native-disputes": {"store": "jasmin", "tab": "disputes"},
        "native-infos": {"store": "jasmin", "tab": "infos"},
        "native-light": {"store": "jasmin", "mode": "light"},
        "owner": {"role": "store"},
        "owner-edit": {"role": "store", "view": "edit"},
        "owner-display": {"role": "store", "view": "display"},
        "owner-buyer": {"role": "store", "view": "buyer"},
        "owner-posts": {"role": "store", "tab": "posts"},
        "owner-products": {"role": "store", "tab": "products"},
        "owner-buyers": {"role": "store", "tab": "buyers"},
        "owner-infos-edit": {"role": "store", "tab": "infos", "view": "edit"},
        "owner-light": {"role": "store", "mode": "light", "view": "edit"},
    },
    "profile-desktop": {
        "reviews": {"tab": "reviews"},
        "comms": {"tab": "comms"},
        "edit": {"edit": "on"},
        "eye-public": {"eye": "public"},
        "eye-public-share": {"eye": "public", "share": "on"},
        "eye-store": {"eye": "store"},
        "light": {"mode": "light"},
        "public": {"as": "visitor"},
        "public-light": {"as": "visitor", "mode": "light"},
        "store": {"role": "store"},
        "store-locked": {"role": "store", "order": "no"},
        "store-light": {"role": "store", "mode": "light"},
    },
    "settings-desktop": {
        "privacy": {"sec": "privacy"},
        "notif": {"sec": "notif"},
        "delivery": {"sec": "delivery"},
        "security": {"sec": "security"},
        "tickets": {"sec": "tickets"},
        "help": {"sec": "help"},
        "light": {"mode": "light"},
        "notif-light": {"sec": "notif", "mode": "light"},
        "store": {"role": "store"},
        "store-shop": {"role": "store", "sec": "shop"},
        "store-privacy": {"role": "store", "sec": "privacy"},
        "store-notif": {"role": "store", "sec": "notif"},
        "store-selling": {"role": "store", "sec": "selling"},
        "store-security": {"role": "store", "sec": "security"},
        "tickets-store": {"role": "store", "sec": "tickets"},
        "store-light": {"role": "store", "sec": "shop", "mode": "light"},
        "ticket": {"ticket": "on"},
        "ticket-light": {"ticket": "on", "mode": "light"},
        "ticket-store": {"ticket": "on", "role": "store"},
        "ticket-store-light": {"ticket": "on", "role": "store", "mode": "light"},
    },
    "saved-desktop": {
        "time": {"view": "time"},
        "prod": {"tab": "prod"},
        "search": {"tab": "search"},
        "shop": {"tab": "shop"},
        "light": {"mode": "light"},
        "store": {"role": "store"},
        "store-watch": {"role": "store", "tab": "watch"},
        "store-watch-light": {"role": "store", "tab": "watch", "mode": "light"},
    },
    "signup-desktop": {
        "store": {"who": "store", "step": "form"},
        "store-here": {"who": "store", "step": "form", "shop": "here"},
        "store-done": {"who": "store", "step": "done"},
        "store-here-done": {"who": "store", "step": "done", "shop": "here"},
    },
    "start-desktop": {
        "window": {"stage": "window"},
        "notfound": {"stage": "notfound"},
        "review": {"stage": "review"},
        "refused": {"stage": "refused"},
        "setup": {"stage": "setup"},
        "ready": {"stage": "ready"},
        "open": {"stage": "open"},
        "light": {"mode": "light"},
        "setup-light": {"stage": "setup", "mode": "light"},
        "native": {"kind": "here"},
        "native-window": {"kind": "here", "stage": "window"},
        "native-setup": {"kind": "here", "stage": "setup"},
        "native-ready": {"kind": "here", "stage": "ready"},
        "native-window-light": {"kind": "here", "stage": "window", "mode": "light"},
    },
    "messages-desktop": {
        "question": {"conv": "c2"},
        "translate": {"conv": "c3"},
        "closed": {"conv": "c4"},
        "unread": {"filter": "unread"},
        "empty": {"account": "new"},
        "light": {"mode": "light"},
        "question-light": {"conv": "c2", "mode": "light"},
        "store": {"role": "store"},
        "store-confirmed": {"role": "store", "conv": "s2"},
        "store-question": {"role": "store", "conv": "s3"},
        "store-todo": {"role": "store", "filter": "todo"},
        "store-light": {"role": "store", "mode": "light"},
    },
    "post-desktop": {
        "question": {"post": "question"},
        "store-post": {"post": "store"},
        "mine": {"post": "mine"},
        "host": {"post": "mine", "role": "host"},
        "as-store": {"role": "store"},
    },
    "home-desktop": {
        "store": {"role": "store"},
        "new": {"account": "new"},
        "avous-old": {"avous": "old"},
        "again": {"visit": "again"},
        "loading": {"load": "loading"},
        "market": {"feed": "market"},
        "market-grid": {"feed": "market", "market": "grid"},
        "market-store": {"feed": "market", "role": "store"},
        "community": {"feed": "community"},
        "community-host": {"feed": "community", "role": "host"},
        "community-store": {"feed": "community", "role": "store"},
    },
    "verify-desktop": {"store": {"role": "store"}},
    "disputes-desktop": {"store": {"role": "store"}, "empty": {"state": "empty"}},
    "claim-desktop": {
        "empty": {"state": "empty"},
        "duplicate": {"state": "duplicate"},
        "masking": {"state": "masking"},
        "ready": {"state": "ready"},
        "blocked": {"state": "blocked"},
        "sent": {"state": "sent"},
        "store": {"role": "store"},
        "store-ready": {"role": "store", "state": "ready"},
    },
    "dispute-desktop": {
        "public": {"viewer": "public"},
        "guest": {"viewer": "guest"},
        "store": {"viewer": "store", "stage": "awaiting"},
        "filed": {"stage": "filed"},
        "filed-store": {"viewer": "store", "stage": "filed"},
        "evidence": {"stage": "evidence"},
        "review": {"viewer": "public", "stage": "review"},
        "unanswered": {"viewer": "store", "stage": "unanswered"},
        "proposal": {"stage": "proposal"},
        "resolved": {"stage": "resolved"},
        "decided": {"stage": "decided"},
    },
}


def with_props(html: str, props: dict) -> str:
    for key, value in props.items():
        html, n = re.subn(
            r'("%s":\{"editor":"enum","default":")[^"]*(")' % key, r"\g<1>%s\2" % value, html
        )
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
