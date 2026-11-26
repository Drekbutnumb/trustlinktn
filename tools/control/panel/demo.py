import json
import re
import subprocess
import time
import urllib.request
from datetime import datetime
from pathlib import Path

from panel import appapi, dataops, journal, relay, stage, system
from panel.config import ROOT, VAR, child_env

SCRIPT = ROOT / "docs" / "demo-script.md"
ITEM = re.compile(r"^(?:(\d+)\.|-)\s+\*\*(?:([A-Z]+\d+)\s+)?(.+?)\*\*")
TICK = re.compile(r"`([^`]+)`")
SCENE_WORD = "SCENE"
PHOTOS = ROOT / "backend" / "app" / "demo" / "photos"
STAFF_KEYS = {"moderator", "moderator2", "admin"}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:48] or "x"


def web_roots() -> set[str]:
    base = ROOT / "frontend" / "src" / "app" / "[locale]"
    roots = set()
    if base.exists():
        for group in base.iterdir():
            if group.is_dir() and group.name.startswith("("):
                roots |= {d.name for d in group.iterdir() if d.is_dir() and not d.name.startswith(("[", "("))}
    return roots


def parse_script(text: str, persona_keys: set[str], roots: set[str] | None = None) -> list[dict]:
    sections, current, item = [], None, None
    for n, line in enumerate(text.splitlines(), 1):
        if line.startswith("## "):
            current = {"id": slug(line[3:]), "title": line[3:].strip(), "line": n, "items": []}
            sections.append(current)
            item = None
            continue
        if current is None:
            continue
        m = ITEM.match(line)
        if m and (m.group(1) is not None or m.group(2)):
            number = m.group(1) if m.group(1) is not None else m.group(2)
            item = {
                "id": f"{current['id']}-{slug(number)}",
                "number": number,
                "title": m.group(3).strip(),
                "line": n,
                "text": line,
                "personas": [],
                "pages": [],
            }
            current["items"].append(item)
        elif item is not None and (line.startswith(("   ", "  -")) or (line.strip() and not line.startswith(("#", "|", "```")))):
            if line.strip():
                item["text"] += "\n" + line
        elif not line.strip():
            continue
        else:
            item = None
    for s in sections:
        for it in s["items"]:
            for tok in TICK.findall(it["text"]):
                if tok in persona_keys and tok not in it["personas"]:
                    it["personas"].append(tok)
                elif (
                    tok.startswith("/")
                    and " " not in tok
                    and not tok.startswith("/api")
                    and tok not in it["pages"]
                    and (roots is None or tok.strip("/").split("/")[0].split("?")[0] in roots)
                ):
                    it["pages"].append(tok)
            if s["id"].startswith("moderator") and not it["personas"]:
                it["personas"].append("moderator")
            it["phone"] = bool(it["number"]) and it["number"].startswith("P")
            it["summary"] = re.sub(r"\s+", " ", it["text"]).strip()[:600]
    return [s for s in sections if s["items"]]


def script() -> dict:
    keys = {p["key"] for p in stage.personas()}
    if not keys:
        from panel.config import PANEL

        keys = set(json.loads((PANEL / "data" / "personas.json").read_text())) if (PANEL / "data" / "personas.json").exists() else set()
    text = SCRIPT.read_text(encoding="utf-8") if SCRIPT.exists() else ""
    return {"sections": parse_script(text, keys, web_roots()), "progress": load_json("demo-progress.json", {}), "notes": notes()}


def load_json(name: str, default):
    p = VAR / name
    if not p.exists():
        return default
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def save_json(name: str, data) -> None:
    VAR.mkdir(parents=True, exist_ok=True)
    (VAR / name).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def set_progress(item_id: str, done: bool) -> dict:
    p = load_json("demo-progress.json", {})
    if done:
        p[item_id] = time.time()
    else:
        p.pop(item_id, None)
    save_json("demo-progress.json", p)
    return {"ok": True, "progress": p}


def notes() -> str:
    p = VAR / "demo-notes.md"
    return p.read_text(encoding="utf-8") if p.exists() else ""


def save_notes(text: str) -> dict:
    VAR.mkdir(parents=True, exist_ok=True)
    (VAR / "demo-notes.md").write_text(text[:200_000], encoding="utf-8")
    return {"ok": True}


def actor_for(key: str) -> str:
    if key in STAFF_KEYS:
        return "moderator"
    kinds = {p["key"]: p["kind"] for p in stage.personas()}
    return "store" if kinds.get(key) == "store" else "buyer"


def open_url(key: str, page: str | None) -> str:
    actor = actor_for(key)
    port = relay.ACTORS[actor]["port"]
    nxt = page if page and "<" not in page and "{" not in page else stage.FIRST_PAGES[actor]
    if key in STAFF_KEYS and not nxt.startswith("/moderation") and nxt == stage.FIRST_PAGES["buyer"]:
        nxt = stage.FIRST_PAGES["moderator"]
    return f"http://127.0.0.1:{port}/__panel/login?key={key}&next={urllib.request.quote(nxt, safe='/?=&')}&t={relay.TOKEN}"


def scenes_dir() -> Path:
    return VAR / "scenes"


def scenes() -> dict:
    meta = load_json("scenes.json", {"items": [], "current": None})
    meta["items"] = [s for s in meta["items"] if (scenes_dir() / s["file"]).exists()]
    return meta


def take_scene(name: str, note: str) -> dict:
    env = system.read_env()
    clean = name.strip()[:60] or "scène"
    meta = scenes()
    sid = f"{len(meta['items']) + 1:02d}-{slug(clean)}"
    scenes_dir().mkdir(parents=True, exist_ok=True)
    path = scenes_dir() / f"{sid}.dump"
    with path.open("wb") as fh:
        p = subprocess.run(
            [
                "docker",
                "compose",
                "exec",
                "-T",
                "postgres",
                "pg_dump",
                "-U",
                env.get("POSTGRES_USER", "trustlink"),
                "-Fc",
                system.db_name(),
            ],
            cwd=str(ROOT),
            stdout=fh,
            stderr=subprocess.PIPE,
            timeout=600,
            env=child_env(),
            check=False,
        )
    if p.returncode != 0 or path.stat().st_size < 1024:
        path.unlink(missing_ok=True)
        journal.write(f"scene save {clean}", f"exit {p.returncode}", p.stderr.decode(errors="replace")[-300:], ok=False)
        return {"ok": False, "error": "dump_failed"}
    mig = system.psql("SELECT version_num FROM alembic_version")
    meta["items"].append(
        {
            "id": sid,
            "name": clean,
            "note": note.strip()[:300],
            "file": path.name,
            "at": time.time(),
            "migration": mig.out.strip() if mig.ok else None,
        }
    )
    meta["current"] = sid
    save_json("scenes.json", meta)
    journal.write(f"scene save {clean}", "ok", sid)
    return {"ok": True, "id": sid}


def restore_dump(path: Path) -> system.Result:
    env = system.read_env()
    user = env.get("POSTGRES_USER", "trustlink")
    with path.open("rb") as fh:
        p = subprocess.run(
            [
                "docker",
                "compose",
                "exec",
                "-T",
                "postgres",
                "pg_restore",
                "-U",
                user,
                "-d",
                system.db_name(),
                "--clean",
                "--if-exists",
                "--no-owner",
            ],
            cwd=str(ROOT),
            stdin=fh,
            capture_output=True,
            timeout=900,
            env=child_env(),
            check=False,
        )
    flush = system.run(["docker", "compose", "exec", "-T", "redis", "redis-cli", "-n", env.get("REDIS_DB", "0"), "FLUSHDB"], timeout=30)
    out = p.stdout.decode(errors="replace") + p.stderr.decode(errors="replace") + flush.out + flush.err
    return system.Result(p.returncode, out[-800:], "", 0)


def jump(scene_id: str, confirm: str) -> dict:
    if confirm != SCENE_WORD:
        return {"ok": False, "error": "confirm", "word": SCENE_WORD}
    meta = scenes()
    item = next((s for s in meta["items"] if s["id"] == scene_id), None)
    if not item:
        return {"ok": False, "error": "no_scene"}
    before = dataops.take_named("before-scene-jump")
    if not before["ok"]:
        return {"ok": False, "error": "safety_snapshot_failed"}
    r = restore_dump(scenes_dir() / item["file"])
    ok = r.code == 0 or "errors ignored on restore" in r.out
    meta["current"] = scene_id if ok else meta.get("current")
    save_json("scenes.json", meta)
    journal.write(f"scene jump {item['name']}", "ok" if ok else f"exit {r.code}", r.out[-400:], ok=ok)
    return {"ok": ok, "detail": r.out[-400:], "saved_before": before["path"]}


def delete_scene(scene_id: str) -> dict:
    meta = scenes()
    item = next((s for s in meta["items"] if s["id"] == scene_id), None)
    if not item:
        return {"ok": False, "error": "no_scene"}
    (scenes_dir() / item["file"]).unlink(missing_ok=True)
    meta["items"] = [s for s in meta["items"] if s["id"] != scene_id]
    if meta.get("current") == scene_id:
        meta["current"] = None
    save_json("scenes.json", meta)
    journal.write(f"scene delete {item['name']}", "ok")
    return {"ok": True}


def waiting_claims() -> list[dict]:
    r = system.psql(
        "SELECT c.id, coalesce(c.case_number, ''), c.title, c.status, coalesce(to_char(c.response_deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI'), '') "
        "FROM claims c WHERE c.status = 'awaiting_response' ORDER BY c.response_deadline NULLS LAST LIMIT 50"
    )
    out = []
    for line in r.out.splitlines():
        parts = line.split("|")
        if len(parts) == 5:
            out.append({"id": parts[0], "case": parts[1], "title": parts[2], "status": parts[3], "deadline": parts[4]})
    return out


def skip_wait(claim_id: str, when: str) -> dict:
    if not re.fullmatch(r"[0-9a-f-]{36}", claim_id) or when not in ("passed", "soon"):
        return {"ok": False, "error": "bad_input"}
    try:
        res = appapi.call("POST", f"/api/v1/dev/claims/{claim_id}/expire-deadline", {"when": when})
    except appapi.ApiError as e:
        journal.write(f"skip wait {claim_id[:8]} {when}", f"HTTP {e.status}", e.body, ok=False)
        return {"ok": False, "error": f"HTTP {e.status}", "detail": e.body}
    except OSError as e:
        return {"ok": False, "error": repr(e)}
    journal.write(f"skip wait {claim_id[:8]} {when}", res.get("status", "ok"), json.dumps(res))
    return {"ok": True, **res}


def store_links() -> list[str]:
    r = system.psql("SELECT url FROM profiles ORDER BY url LIMIT 200")
    return [ln.strip() for ln in r.out.splitlines() if ln.strip()]


def photos() -> list[str]:
    return sorted(p.name for p in PHOTOS.glob("*.jpg"))


def new_claim(buyer: str, target: str, title: str, text: str, photo: str) -> dict:
    path = PHOTOS / Path(photo).name
    if not path.exists() or path.suffix != ".jpg":
        return {"ok": False, "error": "photo"}
    if not target.strip() or not title.strip() or not text.strip():
        return {"ok": False, "error": "missing"}
    try:
        ref = appapi.call("GET", "/api/v1/reference")
        kinds = [k.get("code") for k in ref.get("evidence_kinds", [])]
        kind = "screenshot" if "screenshot" in kinds else (kinds[0] if kinds else "photo")
        data = path.read_bytes()
        up = appapi.as_persona(buyer, "POST", "/api/v1/evidence/uploads", {"kind": kind, "mime": "image/jpeg", "size_bytes": len(data)})
        req = urllib.request.Request(up["upload_url"], data=data, method=up.get("method") or "PUT", headers=up.get("headers") or {})
        with urllib.request.urlopen(req, timeout=60) as r:
            r.read()
        eid = up["evidence"]["id"]
        appapi.as_persona(buyer, "POST", f"/api/v1/evidence/{eid}/complete", {})
        body = {
            "title": title.strip()[:120],
            "target": {"type": "phone" if re.fullmatch(r"[\d\s+]{8,}", target.strip()) else "profile", "value": target.strip()},
            "incident_date": datetime.now().astimezone().date().isoformat(),
            "text": text.strip(),
            "evidence_ids": [eid],
        }
        claim = appapi.as_persona(buyer, "POST", "/api/v1/claims", body)
    except appapi.ApiError as e:
        journal.write(f"new story claim by {buyer}", f"HTTP {e.status}", e.body, ok=False)
        return {"ok": False, "error": f"HTTP {e.status}", "detail": e.body}
    except (OSError, KeyError, ValueError) as e:
        journal.write(f"new story claim by {buyer}", "error", repr(e), ok=False)
        return {"ok": False, "error": repr(e)[:200]}
    journal.write(f"new story claim by {buyer}", "ok", str(claim.get("id")))
    return {"ok": True, "claim_id": claim.get("id"), "status": claim.get("status")}


def wall(since: float) -> list[dict]:
    keys = {}
    for p in stage.personas():
        if p.get("user_id"):
            keys[p["user_id"]] = p["label"]
    out = []
    try:
        msgs = appapi.call("GET", "/api/v1/dev/inbox?limit=100")
    except (appapi.ApiError, OSError):
        msgs = []
    labels = {p["key"]: p["label"] for p in stage.personas()}
    for m in msgs:
        try:
            at = time.mktime(time.strptime(m["at"][:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
        except (ValueError, KeyError):
            at = time.time()
        if at <= since:
            continue
        out.append(
            {
                "at": at,
                "channel": m.get("channel"),
                "to": labels.get(m.get("persona") or "", "autre adresse" if m.get("channel") == "email" else "autre numéro"),
                "text": m.get("text", "")[:500],
            }
        )
    r = system.psql(
        "SELECT extract(epoch from n.created_at), n.user_id::text, n.kind, coalesce(n.payload->>'title', n.payload->>'text', '') FROM notifications n "
        f"WHERE n.created_at > to_timestamp({since:.3f}) ORDER BY n.created_at DESC LIMIT 100"
    )
    for line in r.out.splitlines():
        parts = line.split("|", 3)
        if len(parts) == 4:
            out.append(
                {
                    "at": float(parts[0]),
                    "channel": "app",
                    "to": keys.get(parts[1], "autre compte"),
                    "text": f"{parts[2]} {parts[3]}".strip()[:500],
                }
            )
    out.sort(key=lambda x: -x["at"])
    return out[:150]


def qr_svg(url: str) -> str | None:
    py = ROOT / "backend" / ".venv" / "bin" / "python"
    if not py.exists():
        return None
    code = (
        "import sys,io,qrcode,qrcode.image.svg as s;"
        "img=qrcode.make(sys.argv[1],image_factory=s.SvgPathImage,box_size=12,border=2);"
        "b=io.BytesIO();img.save(b);sys.stdout.write(b.getvalue().decode())"
    )
    r = system.run([str(py), "-I", "-c", code, url], timeout=20)
    return r.out if r.ok and r.out.lstrip().startswith("<") else None


def phone_url() -> str:
    ip = system.lan_ip() or "127.0.0.1"
    return f"http://{ip}:3000/"


def recordings_dir() -> Path:
    return VAR / "recordings"


def plan_b() -> dict:
    vids = []
    for base in (recordings_dir(), ROOT / "docs" / "presentation", ROOT / "docs" / "defence"):
        if base.exists():
            for f in sorted(base.rglob("*")):
                if f.suffix.lower() in (".webm", ".mp4") and f.is_file():
                    vids.append({"path": str(f), "name": f.name, "size": f.stat().st_size, "url": file_url(f)})
    shots = []
    for base in (ROOT / "docs" / "presentation" / "assets" / "shots", ROOT / "docs" / "design" / "screenshots"):
        if base.exists():
            shots += [{"name": f.name, "url": file_url(f)} for f in sorted(base.glob("*.png"))[:60]]
    pres = ROOT / "docs" / "presentation" / "TrustLinkTN-presentation.html"
    return {"videos": vids, "shots": shots, "presentation": "/presentation/TrustLinkTN-presentation.html" if pres.exists() else None}


def file_url(f: Path) -> str | None:
    try:
        rel = f.resolve().relative_to(rehearsal_dir().resolve())
        return f"/files/rehearsal/{rel}"
    except ValueError:
        pass
    try:
        rel = f.resolve().relative_to(recordings_dir().resolve())
        return f"/files/recordings/{rel}"
    except ValueError:
        pass
    try:
        rel = f.resolve().relative_to((ROOT / "docs").resolve())
        return f"/files/docs/{rel}"
    except ValueError:
        return None


ALLOWED_FILES = {".png", ".jpg", ".jpeg", ".webm", ".mp4", ".svg", ".pdf"}


def resolve_file(path: str) -> Path | None:
    if path.startswith("/files/recordings/"):
        base, rel = recordings_dir(), path.removeprefix("/files/recordings/")
    elif path.startswith("/files/rehearsal/"):
        base, rel = rehearsal_dir(), path.removeprefix("/files/rehearsal/")
    elif path.startswith("/files/docs/"):
        base, rel = ROOT / "docs", path.removeprefix("/files/docs/")
    elif path.startswith("/presentation/"):
        base, rel = ROOT / "docs" / "presentation", path.removeprefix("/presentation/")
    else:
        return None
    target = (base / urllib.request.unquote(rel)).resolve()
    if not str(target).startswith(str(base.resolve()) + "/") or not target.is_file():
        return None
    if not path.startswith("/presentation/") and target.suffix.lower() not in ALLOWED_FILES:
        return None
    return target


def save_recording(stream, length: int) -> dict:
    recordings_dir().mkdir(parents=True, exist_ok=True)
    name = f"planb-{time.strftime('%Y%m%d-%H%M%S')}.webm"
    path = recordings_dir() / name
    left = length
    with path.open("wb") as f:
        while left > 0:
            chunk = stream.read(min(left, 1 << 20))
            if not chunk:
                break
            f.write(chunk)
            left -= len(chunk)
    journal.write("plan B recording", name, f"{path.stat().st_size // 1024} KB")
    return {"ok": True, "name": name, "size": path.stat().st_size}


REHEARSAL = {"running": False}


def rehearsal_steps() -> list[dict]:
    steps, seen = [], set()
    for s in script()["sections"]:
        for it in s["items"]:
            if it["phone"] or not it["personas"]:
                continue
            key = it["personas"][0]
            pages = [p for p in it["pages"] if "<" not in p and "{" not in p] or [None]
            for page in pages[:3]:
                url = open_url(key, page)
                if url in seen:
                    continue
                seen.add(url)
                steps.append(
                    {
                        "id": f"{it['id']}-{len(steps) + 1}",
                        "label": f"{s['title']} · {it['number']} {it['title']} ({key}{', ' + page if page else ''})",
                        "url": url,
                        "expect": None,
                    }
                )
    return steps


def rehearsal_dir() -> Path:
    return VAR / "rehearsal"


def run_rehearsal() -> dict:
    if REHEARSAL["running"]:
        return {"ok": False, "error": "busy"}
    steps = rehearsal_steps()
    if not steps:
        return {"ok": False, "error": "no_steps"}
    REHEARSAL["running"] = True
    rehearsal_dir().mkdir(parents=True, exist_ok=True)

    def work() -> None:
        try:
            shots = rehearsal_dir() / "shots"
            for old in shots.glob("*.png"):
                old.unlink()
            spec = rehearsal_dir() / "input.json"
            spec.write_text(json.dumps({"steps": steps, "screenshotDir": str(shots), "timeoutMs": 45000, "idleMs": 4000}), encoding="utf-8")
            from panel.config import PANEL

            r = system.run(
                ["node", str(PANEL / "rehearsal" / "rehearse.mjs"), str(spec)],
                timeout=60 * 60,
                env=child_env({"FRONTEND_DIR": str(ROOT / "frontend")}),
            )
            spec.unlink(missing_ok=True)
            if r.code == 0:
                data = json.loads(r.out)
                for res in data["results"]:
                    res["screenshot"] = f"/files/rehearsal/shots/{Path(res['screenshot']).name}"
                    res.pop("finalUrl", None)
            else:
                data = {"ok": False, "error": r.err[-400:] or f"exit {r.code}", "results": []}
            data["at"] = time.time()
            (rehearsal_dir() / "last.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            bad = [x for x in data.get("results", []) if not x["ok"]]
            journal.write("dress rehearsal", f"{len(data.get('results', [])) - len(bad)} ok, {len(bad)} broken", ok=not bad and r.code == 0)
        finally:
            REHEARSAL["running"] = False

    import threading

    threading.Thread(target=work, daemon=True).start()
    return {"ok": True, "steps": len(steps)}


def last_rehearsal() -> dict:
    p = rehearsal_dir() / "last.json"
    data = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    data["running"] = REHEARSAL["running"]
    return data
