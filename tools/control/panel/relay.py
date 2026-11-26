import http.client
import json
import secrets
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from panel import journal

UPSTREAM_HOST = "127.0.0.1"
UPSTREAM_PORT = 3000
ACTORS = {
    "store": {"port": 9101, "name": {"fr": "Boutique", "en": "Store"}},
    "moderator": {"port": 9102, "name": {"fr": "Modérateur", "en": "Moderator"}},
    "buyer": {"port": 9103, "name": {"fr": "Acheteur", "en": "Buyer"}},
}
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade"}
TOKEN = secrets.token_urlsafe(24)
HINT_KEY = "tl_session_hint"


def suffix(actor: str) -> str:
    return f"__{actor}"


def request_cookies(header: str | None, actor: str) -> str | None:
    if not header:
        return None
    end = suffix(actor)
    keep = []
    for part in header.split(";"):
        if "=" not in part:
            continue
        name, value = part.strip().split("=", 1)
        if name.endswith(end):
            keep.append(f"{name[: -len(end)]}={value}")
    return "; ".join(keep) or None


def response_cookie(line: str, actor: str) -> str:
    name, rest = line.split("=", 1)
    return f"{name.strip()}{suffix(actor)}={rest}"


def strip_frame_ancestors(csp: str) -> str:
    parts = [p.strip() for p in csp.split(";") if p.strip() and not p.strip().lower().startswith("frame-ancestors")]
    return "; ".join(parts)


def login_page(next_path: str) -> bytes:
    target = json.dumps(next_path)
    return (
        "<!doctype html><meta charset=utf-8><title>…</title>"
        f"<script>try{{localStorage.setItem({json.dumps(HINT_KEY)},'1')}}catch(e){{}}location.replace({target});</script>"
    ).encode()


def logout_page(next_path: str) -> bytes:
    target = json.dumps(next_path)
    return (
        "<!doctype html><meta charset=utf-8><title>…</title>"
        f"<script>try{{localStorage.removeItem({json.dumps(HINT_KEY)})}}catch(e){{}}location.replace({target});</script>"
    ).encode()


def safe_next(value: str | None) -> str:
    if not value or not value.startswith("/") or value.startswith("//"):
        return "/"
    return value


class RelayHandler(BaseHTTPRequestHandler):
    actor = "store"
    port = 9101
    protocol_version = "HTTP/1.0"

    def log_message(self, format, *args):
        return

    def _send_page(self, code: int, body: bytes, cookies: list[str] | None = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for c in cookies or []:
            self.send_header("Set-Cookie", c)
        self.end_headers()
        self.wfile.write(body)

    def _panel(self, url: urllib.parse.ParseResult) -> None:
        q = urllib.parse.parse_qs(url.query)
        if q.get("t", [""])[0] != TOKEN:
            return self._send_page(403, b"forbidden")
        next_path = safe_next(q.get("next", ["/"])[0])
        if url.path == "/__panel/logout":
            expired = f"tl_refresh{suffix(self.actor)}=; Max-Age=0; Path=/api/v1/auth; HttpOnly; SameSite=Strict"
            journal.write(f"stage sign out {self.actor}", "ok")
            return self._send_page(200, logout_page(next_path), [expired])
        key = q.get("key", [""])[0]
        conn = http.client.HTTPConnection(UPSTREAM_HOST, UPSTREAM_PORT, timeout=30)
        try:
            body = json.dumps({"key": key}).encode()
            conn.request(
                "POST",
                "/api/v1/dev/login-as",
                body=body,
                headers={"Content-Type": "application/json", "X-Client-Type": "web", "Content-Length": str(len(body))},
            )
            resp = conn.getresponse()
            data = resp.read()
            cookies = [response_cookie(v, self.actor) for k, v in resp.getheaders() if k.lower() == "set-cookie"]
        except OSError as e:
            journal.write(f"stage sign in {self.actor}", "website not reachable", repr(e), ok=False)
            return self._send_page(502, b"The website does not answer on :3000.")
        finally:
            conn.close()
        if resp.status != 200 or not cookies:
            journal.write(f"stage sign in {self.actor} as {key}", f"HTTP {resp.status}", data[-300:].decode(errors="replace"), ok=False)
            return self._send_page(502, b"Sign-in failed: " + data[-300:])
        journal.write(f"stage sign in {self.actor} as {key}", "ok")
        return self._send_page(200, login_page(next_path), cookies)

    def _relay(self) -> None:
        url = urllib.parse.urlparse(self.path)
        if url.path.startswith("/__panel/"):
            return self._panel(url)
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {}
        for k, v in self.headers.items():
            low = k.lower()
            if low in HOP or low == "cookie" or low == "content-length":
                continue
            headers[k] = v
        cookie = request_cookies(self.headers.get("Cookie"), self.actor)
        if cookie:
            headers["Cookie"] = cookie
        if body is not None:
            headers["Content-Length"] = str(len(body))
        conn = http.client.HTTPConnection(UPSTREAM_HOST, UPSTREAM_PORT, timeout=120)
        try:
            conn.request(self.command, self.path, body=body, headers=headers)
            resp = conn.getresponse()
        except OSError:
            conn.close()
            return self._send_page(502, b"The website does not answer on :3000. Start it in the panel.")
        try:
            self.send_response(resp.status, resp.reason)
            for k, v in resp.getheaders():
                low = k.lower()
                if low in HOP or low == "x-frame-options":
                    continue
                if low == "set-cookie":
                    v = response_cookie(v, self.actor)
                elif low == "location":
                    v = v.replace(f"http://{UPSTREAM_HOST}:{UPSTREAM_PORT}", f"http://127.0.0.1:{self.port}").replace(
                        f"http://localhost:{UPSTREAM_PORT}", f"http://127.0.0.1:{self.port}"
                    )
                elif low == "content-security-policy":
                    v = strip_frame_ancestors(v)
                self.send_header(k, v)
            self.send_header("Connection", "close")
            self.end_headers()
            while True:
                chunk = resp.read1(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            conn.close()

    do_GET = _relay
    do_POST = _relay
    do_PUT = _relay
    do_PATCH = _relay
    do_DELETE = _relay
    do_HEAD = _relay
    do_OPTIONS = _relay


def start_relays() -> list[ThreadingHTTPServer]:
    servers = []
    for actor, info in ACTORS.items():
        handler = type(f"Relay_{actor}", (RelayHandler,), {"actor": actor, "port": info["port"]})
        try:
            httpd = ThreadingHTTPServer(("127.0.0.1", info["port"]), handler)
        except OSError as e:
            journal.write(f"relay {actor}", f"port {info['port']} busy", repr(e), ok=False)
            continue
        httpd.daemon_threads = True
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        servers.append(httpd)
    return servers
