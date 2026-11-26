import ast
import json
import re
import shutil
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

from panel import config, journal, safety, system

PREFIX = "laptop"
TAB = {"label": {"fr": "Portable", "en": "Laptop"}, "order": 98}

CONFIRM_WORD = "NETTOYER"
KEEP_NEWEST = 3
SITE = "http://127.0.0.1:3000"
PERSONAS_FILE = Path("backend") / "app" / "demo" / "personas.py"
PHONE_RE = re.compile(r"(?<![\d+])(?:\+?216[\s.-]?)?(\d{2})([\s.-]?)(\d{3})([\s.-]?)(\d{3})(?!\d)")
LATEST_RE = re.compile(r"(\S+) v(\S+).*\(latest: v?([^)\s]+)\)")


def deletable() -> dict[str, dict]:
    var, root = config.VAR, config.ROOT
    return {
        "logs": {"path": var / "logs", "keep": 0},
        "snapshots": {"path": var / "snapshots", "keep": KEEP_NEWEST, "freeze": True},
        "scenes": {"path": var / "scenes", "keep": KEEP_NEWEST, "freeze": True},
        "rehearsal": {"path": var / "rehearsal", "keep": 0},
        "recordings": {"path": var / "recordings", "keep": 0},
        "tests": {"path": var / "tests", "keep": 0},
        "phone": {"path": var / "phone", "keep": 0},
        "next_cache": {"path": root / "frontend" / ".next" / "cache", "keep": 0},
        "expo": {"path": root / "mobile" / ".expo", "keep": 0},
        "pytest_cache": {"path": root / "backend" / ".pytest_cache", "keep": 0},
        "web_results": {"path": root / "frontend" / "test-results", "keep": 0},
        "mobile_results": {"path": root / "mobile" / "test-results", "keep": 0},
    }


def info_only() -> dict[str, Path]:
    return {"uv_cache": config.HOME / ".cache" / "uv", "pnpm_store": config.HOME / ".local" / "share" / "pnpm"}


def size_of(path: Path) -> int | None:
    if not path.exists():
        return None
    r = system.run(["du", "-sb", str(path)], timeout=60)
    if not r.out.strip():
        return None
    try:
        return int(r.out.split()[0])
    except (ValueError, IndexError):
        return None


def docker_summary() -> list[dict] | None:
    if not system.docker_awake():
        return None
    r = system.run(["docker", "system", "df", "--format", "json"], timeout=30)
    if not r.ok:
        return None
    rows = []
    for ln in r.out.splitlines():
        try:
            row = json.loads(ln)
        except json.JSONDecodeError:
            continue
        rows.append({"type": row.get("Type"), "size": row.get("Size"), "reclaimable": row.get("Reclaimable")})
    return rows


def disk() -> dict:
    rows = []
    for key, t in deletable().items():
        rows.append({"key": key, "path": str(t["path"]), "bytes": size_of(t["path"]), "deletable": True, "keep": t["keep"]})
    for key, p in info_only().items():
        rows.append({"key": key, "path": str(p), "bytes": size_of(p), "deletable": False, "keep": 0})
    return {"rows": rows, "docker": docker_summary(), "free": system.disk_free(config.ROOT)}


def tree_size(path: Path) -> int:
    total = 0
    try:
        if path.is_symlink():
            return 0
        if path.is_file():
            return path.stat().st_size
        for p in path.rglob("*"):
            try:
                if p.is_file() and not p.is_symlink():
                    total += p.stat().st_size
            except OSError:
                continue
    except OSError:
        pass
    return total


def clean_folder(folder: Path, keep: int) -> int:
    if folder.is_symlink() or not folder.is_dir():
        return 0
    entries = sorted(folder.iterdir(), key=lambda p: p.lstat().st_mtime, reverse=True)
    freed = 0
    for entry in entries[keep:]:
        if entry.is_symlink():
            entry.unlink()
        elif entry.is_dir():
            freed += tree_size(entry)
            shutil.rmtree(entry, ignore_errors=True)
        else:
            freed += entry.lstat().st_size
            entry.unlink()
    return freed


def clean(target, confirm) -> dict:
    if confirm != CONFIRM_WORD:
        return {"ok": False, "error": "confirm"}
    table = deletable()
    t = table.get(target) if isinstance(target, str) else None
    if not t:
        return {"ok": False, "error": "bad_target"}
    if t.get("freeze"):
        res = safety.refuse_if_frozen(f"laptop clean {target}")
        if res is not None:
            return res
    freed = clean_folder(t["path"], t["keep"])
    journal.write(f"laptop clean {target}", f"freed {freed} bytes", str(t["path"]))
    return {"ok": True, "freed": freed, "kept": t["keep"]}


def run_updates() -> dict:
    out = {}
    uv = system.run(["uv", "tree", "--outdated", "--depth", "1", "--frozen"], cwd=config.ROOT / "backend", timeout=120)
    items = []
    for ln in uv.out.splitlines():
        m = LATEST_RE.search(ln)
        if m:
            items.append({"name": m.group(1), "current": m.group(2), "latest": m.group(3)})
    out["backend"] = {"ok": uv.ok, "offline": not uv.ok and uv.code != 127, "missing": uv.code == 127, "items": items}
    for key in ("frontend", "mobile"):
        r = system.run(["pnpm", "outdated", "--format", "json"], cwd=config.ROOT / key, timeout=120)
        items, parsed = [], False
        try:
            data = json.loads(r.out) if r.out.strip() else {}
            parsed = isinstance(data, dict)
            for name, row in (data if parsed else {}).items():
                items.append({"name": name, "current": row.get("current"), "latest": row.get("latest")})
        except json.JSONDecodeError:
            pass
        out[key] = {"ok": parsed and r.code in (0, 1), "offline": not parsed and r.code != 127, "missing": r.code == 127, "items": items}
    return out


class _Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = 0
        self.parts: list[str] = []
        self.links: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self.skip += 1
        if tag == "a":
            href = dict(attrs).get("href")
            if href:
                self.links.append(href)

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self.skip:
            self.skip -= 1

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def parse_page(html: str) -> tuple[str, list[str]]:
    p = _Text()
    p.feed(html)
    return " ".join(" ".join(p.parts).split()), p.links


def demo_phones() -> set[str]:
    path = config.ROOT / PERSONAS_FILE
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (OSError, SyntaxError):
        return set()
    out = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "Persona" and len(node.args) > 1:
            arg = node.args[1]
            if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
                digits = re.sub(r"\D", "", arg.value)
                out.add(digits[-8:])
    return out


def scan_text(text: str, known: set[str]) -> list[dict]:
    pieces, pos, found = [], 0, []
    out_len = 0
    for m in PHONE_RE.finditer(text):
        before = text[pos : m.start()]
        mask = f"{m.group(1)} ••• •••"
        pieces.append(before)
        out_len += len(before)
        found.append((out_len, len(mask), m.group(1) + m.group(3) + m.group(5) in known))
        pieces.append(mask)
        out_len += len(mask)
        pos = m.end()
    pieces.append(text[pos:])
    masked = "".join(pieces)
    return [{"excerpt": masked[max(0, at - 30) : at + ln + 30], "demo_number": demo} for at, ln, demo in found]


def same_origin_links(links: list[str], base: str) -> list[str]:
    origin = urllib.parse.urlsplit(base)
    out = []
    for href in links:
        u = urllib.parse.urlsplit(urllib.parse.urljoin(base + "/", href))
        if (u.scheme, u.netloc) != (origin.scheme, origin.netloc):
            continue
        if re.match(r"^/(disputes|stores)/[^/]+/?$", u.path) and u.path not in out:
            out.append(u.path)
    return out


def fetch_page(url: str) -> tuple[int, str] | None:
    req = urllib.request.Request(url, headers={"User-Agent": "trustlink-panel"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, resp.read(2_000_000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except (urllib.error.URLError, OSError, ValueError):
        return None


def leaks(fetch=fetch_page, base: str = SITE) -> dict:
    known = demo_phones()
    queue = ["/", "/disputes", "/stores"]
    seen, pages, extra = set(), [], 0
    while queue:
        path = queue.pop(0)
        if path in seen:
            continue
        seen.add(path)
        got = fetch(base + path)
        if got is None:
            if path == "/":
                return {"ok": False, "error": "site_down", "pages": []}
            pages.append({"page": path, "status": None, "matches": 0, "findings": []})
            continue
        status, html = got
        text, links = parse_page(html)
        findings = scan_text(text, known)
        pages.append({"page": path, "status": status, "matches": len(findings), "findings": findings[:5]})
        for link in same_origin_links(links, base):
            if link not in seen and link not in queue and extra < 10:
                queue.append(link)
                extra += 1
    total = sum(p["matches"] for p in pages)
    journal.write("laptop leaks", f"{total} matches on {len(pages)} pages", ok=total == 0)
    return {"ok": True, "pages": pages, "total": total}


def hotspot() -> dict:
    r = system.run(["nmcli", "device"], timeout=10)
    return {
        "guide": {
            "fr": [
                "Pas de Wi-Fi dans la salle : créez un réseau avec votre téléphone (partage de connexion) ou avec le portable.",
                "Avec le portable : trouvez la carte Wi-Fi avec `nmcli device` (ligne de type wifi).",
                "Puis `nmcli device wifi hotspot ifname <carte wifi> ssid TrustLinkTN password <mot de passe>` : vous choisissez et tapez le mot de passe vous-même.",
                "Connectez le téléphone à ce réseau, puis lancez `scripts/demo.sh phone-check`.",
            ],
            "en": [
                "No Wi-Fi in the room: create a network with your phone (hotspot) or with the laptop.",
                "With the laptop: find the Wi-Fi device with `nmcli device` (the wifi line).",
                "Then `nmcli device wifi hotspot ifname <wifi device> ssid TrustLinkTN password <password>`: you choose and type the password yourself.",
                "Connect the phone to that network, then run `scripts/demo.sh phone-check`.",
            ],
        },
        "devices": r.out if r.ok else "",
        "available": r.ok,
    }


def get(monitor, path: str, q: dict):
    if path == "/api/laptop/disk":
        return disk()
    if path == "/api/laptop/updates":
        return run_updates()
    if path == "/api/laptop/leaks":
        return leaks()
    if path == "/api/laptop/hotspot":
        return hotspot()
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/laptop/clean":
        return clean(body.get("target"), body.get("confirm"))
    return None
