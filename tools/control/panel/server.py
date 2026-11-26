import json
import mimetypes
import os
import re
import signal
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from panel import console, demo, journal, safety, stage, support
from panel.config import BY_KEY, HOST, PORT, PRESETS, STATIC, VAR
from panel.monitor import Monitor
from panel.relay import ACTORS, start_relays
from panel.ribbon import Ribbon

ALLOWED_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
PIECE_ACTION = re.compile(r"^/api/piece/([a-z]+)/(start|stop|restart)$")
LOG_PATH = re.compile(r"^/api/logs/([a-z]+)$")
SETTINGS = {
    "alerts": (True, False),
    "website_mode": ("prod", "dev"),
    "api_reload": (True, False),
    "expo_offline": (True, False),
    "emulator_headless": (True, False),
}


class Handler(BaseHTTPRequestHandler):
    monitor: Monitor
    server_version = "TrustLinkPanel/1"

    def log_message(self, format, *args):
        return

    def _host_ok(self) -> bool:
        return self.headers.get("Host", "") in ALLOWED_HOSTS

    def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, data, code: int = 200) -> None:
        self._send(code, json.dumps(data, ensure_ascii=False, default=str).encode(), "application/json; charset=utf-8")

    def do_GET(self):
        if not self._host_ok():
            return self._json({"error": "host"}, 403)
        url = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(url.query)
        if url.path == "/api/state":
            return self._json(self.monitor.snapshot())
        if url.path == "/api/stage":
            return self._json(self.stage_state())
        if url.path == "/api/stage/remote":
            after = int(q.get("after", ["0"])[0] or 0)
            return self._json({"seq": REMOTE["seq"], "items": [i for i in REMOTE["items"] if i["seq"] > after]})
        if url.path == "/api/stage/events":
            since = float(q.get("since", ["0"])[0] or 0)
            data = stage.load()
            return self._json(self.ribbon.events(since, stage.roles_by_user(data["cast"]), data.get("only_cast", True)))
        if url.path == "/api/journal":
            return self._json(journal.tail(300))
        m = LOG_PATH.match(url.path)
        if m and m.group(1) in BY_KEY:
            offset = int(q.get("offset", ["-1"])[0])
            return self._json(self.monitor.log_tail(m.group(1), offset))
        if url.path == "/api/console/ws":
            return console.serve(self, q.get("id", [""])[0], q.get("t", [""])[0], PORT)
        if url.path == "/api/console":
            if not safety.allowed("/api/console", self.headers.get("X-Panel-Token")):
                return self._json({"error": "locked"}, 423)
            return self._json({"token": console.TOKEN, "sessions": console.listing()})
        res = support.get(self.monitor, url.path, q)
        if res is not None:
            return self._json(res)
        if url.path.startswith("/api/"):
            return self._json({"error": "not_found"}, 404)
        return self._static(url.path)

    def _file(self, path: str) -> bool:
        target = demo.resolve_file(path)
        if target is None:
            return False
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            ctype += "; charset=utf-8"
        self._send(200, target.read_bytes(), ctype)
        return True

    def _static(self, path: str) -> None:
        if path.startswith(("/files/", "/presentation/")) and self._file(path):
            return
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        target = (STATIC / rel).resolve()
        if not str(target).startswith(str(STATIC.resolve())) or not target.is_file():
            target = STATIC / "index.html"
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if target.suffix == ".woff2":
            ctype = "font/woff2"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        frames = " ".join(f"http://127.0.0.1:{a['port']}" for a in ACTORS.values())
        csp = f"default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src {frames}; frame-ancestors 'none'"
        self._send(200, Path(target).read_bytes(), ctype, {"Content-Security-Policy": csp})

    def do_POST(self):
        if not self._host_ok() or self.headers.get("X-Panel") != "1":
            return self._json({"error": "forbidden"}, 403)
        if not safety.allowed(urllib.parse.urlparse(self.path).path, self.headers.get("X-Panel-Token")):
            return self._json({"error": "locked"}, 423)
        length = int(self.headers.get("Content-Length") or 0)
        body = {}
        if length and self.headers.get("Content-Type", "").startswith("application/json"):
            try:
                body = json.loads(self.rfile.read(min(length, 25_000_000)) or b"{}")
            except json.JSONDecodeError:
                return self._json({"error": "bad_json"}, 400)
        path = urllib.parse.urlparse(self.path).path
        m = PIECE_ACTION.match(path)
        if m and m.group(1) in BY_KEY:
            return self._json(self.monitor.action(m.group(1), m.group(2)))
        if path.startswith("/api/run/"):
            preset = path.rsplit("/", 1)[1]
            if preset not in PRESETS:
                return self._json({"error": "preset"}, 404)
            return self._json(self.monitor.run_preset(preset))
        if path == "/api/stop-all":
            return self._json(self.monitor.stop_all())
        if path == "/api/console/new":
            cmd = body.get("command")
            return self._json(console.create(str(body.get("title") or ""), cmd if isinstance(cmd, str) else None))
        if path == "/api/console/close":
            return self._json(console.close(str(body.get("id") or "")))
        if path == "/api/demo/recording":
            if self.headers.get("Content-Type") != "video/webm":
                return self._json({"error": "type"}, 415)
            return self._json(demo.save_recording(self.rfile, int(self.headers.get("Content-Length") or 0)))
        if path == "/api/fix":
            action, arg = str(body.get("action", "")), body.get("arg")
            res = support.fix(self.monitor, action, arg, body)
            return self._json(res if res is not None else self.monitor.fix(action, arg))
        res = support.post(self.monitor, path, body)
        if res is not None:
            return self._json(res)
        if path.startswith("/api/stage/"):
            return self._json(self.stage_post(path.removeprefix("/api/stage/"), body))
        if path == "/api/settings":
            changed = {}
            for k, v in body.items():
                if k in SETTINGS and v in SETTINGS[k]:
                    self.monitor.settings.data[k] = v
                    changed[k] = v
            self.monitor.settings.save()
            if changed:
                journal.write("settings", json.dumps(changed))
            return self._json({"ok": True, "settings": self.monitor.settings.data})
        return self._json({"error": "not_found"}, 404)


REMOTE: dict = {"seq": 0, "items": []}


def _stage_state(self) -> dict:
    data = stage.load()
    return {
        **data,
        "personas": stage.personas(),
        "urls": stage.actor_urls(data["cast"]),
        "actors": {k: v["name"] for k, v in ACTORS.items()},
        "monitors": stage.monitors(),
        "devices": stage.system.adb_devices(),
        "serial": stage.phone_serial(data.get("phone", "auto")),
    }


def _stage_post(self, action: str, body: dict) -> dict:
    data = stage.load()
    if action == "cast":
        cast = body.get("cast") or {}
        keys = {p["key"] for p in stage.personas()}
        for role in ("buyer", "store", "moderator"):
            if cast.get(role) in keys:
                data["cast"][role] = cast[role]
        name = str(body.get("name") or "").strip()[:40]
        if name:
            data["casts"][name] = dict(data["cast"])
        stage.save(data)
        journal.write("stage cast", json.dumps(data["cast"]))
        return {"ok": True, "urls": stage.actor_urls(data["cast"])}
    if action == "load-cast":
        chosen = data["casts"].get(str(body.get("name")))
        if not chosen:
            return {"ok": False, "error": "no_cast"}
        data["cast"] = dict(chosen)
        stage.save(data)
        return {"ok": True}
    if action == "settings":
        for k in ("auto_follow", "only_cast"):
            if isinstance(body.get(k), bool):
                data[k] = body[k]
        if body.get("phone") in ("auto", "real", "emulator", "web"):
            data["phone"] = body["phone"]
        stage.save(data)
        return {"ok": True}
    if action in ("phone/open", "phone/show"):
        serial = stage.phone_serial(data.get("phone", "auto"))
        if not serial:
            return {"ok": False, "error": "no_phone"}
        if action == "phone/open":
            return stage.open_app(serial)
        return stage.show_phone(serial, body.get("rect"))
    if action == "phone/hide":
        stage.stop_scrcpy()
        return {"ok": True}
    if action == "remote":
        kind = body.get("type")
        if kind not in ("focus", "play", "bar", "place"):
            return {"ok": False, "error": "type"}
        REMOTE["seq"] += 1
        item = {"seq": REMOTE["seq"], "type": kind, "n": body.get("n"), "hidden": body.get("hidden")}
        REMOTE["items"] = [*REMOTE["items"][-20:], item]
        return {"ok": True, "seq": REMOTE["seq"]}
    if action == "client-error":
        journal.write("stage page", str(body.get("msg", ""))[:500], ok=False)
        return {"ok": True}
    if action == "close":
        stage.stop_scrcpy()
        stage.close_stage_window()
        journal.write("stage close", "ok")
        return {"ok": True}
    if action == "window":
        return stage.open_stage_window(str(body.get("target") or "auto"))
    return {"ok": False, "error": "unknown"}


Handler.stage_state = _stage_state
Handler.stage_post = _stage_post
Handler.ribbon = Ribbon()


def serve(open_browser: bool = False) -> None:
    monitor = Monitor()
    monitor.start()
    relays = start_relays()
    Handler.monitor = monitor
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    httpd.daemon_threads = True
    pid_file = VAR / "panel.pid"
    pid_file.write_text(str(os.getpid()), encoding="utf-8")
    signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=httpd.shutdown, daemon=True).start())
    journal.write("panel start", f"http://{HOST}:{PORT}")
    if open_browser:
        import webbrowser

        webbrowser.open(f"http://{HOST}:{PORT}/")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        console.close_all()
        monitor.stop_event.set()
        for r in relays:
            r.shutdown()
            r.server_close()
        httpd.server_close()
        pid_file.unlink(missing_ok=True)
