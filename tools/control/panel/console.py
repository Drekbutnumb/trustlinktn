import base64
import fcntl
import hashlib
import json
import os
import pty
import secrets
import select
import shutil
import signal
import struct
import termios
import threading
import time

from panel.config import ROOT, child_env

TOKEN = secrets.token_urlsafe(24)
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
SCROLLBACK = 256 * 1024
MAX_SESSIONS = 8
ALLOWED_ORIGINS = {"http://127.0.0.1:{port}", "http://localhost:{port}"}
INSTALL = {
    "codex": "npm install -g @openai/codex",
    "claude": "npm install -g @anthropic-ai/claude-code",
    "gemini": "npm install -g @google/gemini-cli",
}


class Session:
    def __init__(self, sid: str, title: str, command: str | None):
        self.id = sid
        self.title = title
        self.created = time.time()
        self.buffer = bytearray()
        self.lock = threading.Lock()
        self.client = None
        self.alive = True
        shell = os.environ.get("SHELL") or "/bin/bash"
        env = child_env({"TERM": "xterm-256color", "COLORTERM": "truecolor", "TRUSTLINK_CONSOLE": "1"})
        env.pop("TRUSTLINK_PANEL_VAR", None)
        pid, fd = pty.fork()
        if pid == 0:
            try:
                os.chdir(str(ROOT))
                os.execvpe(shell, [shell, "-l"], env)
            finally:
                os._exit(127)
        self.pid = pid
        self.fd = fd
        self.resize(30, 120)
        threading.Thread(target=self._read, daemon=True).start()
        if command:
            self.start_command(command, env)

    def start_command(self, command: str, env: dict) -> None:
        name = command.split()[0]
        if shutil.which(name, path=env.get("PATH")) is None:
            hint = INSTALL.get(name, "")
            line = f"{name} n'est pas installé sur ce portable." + (f" Pour l'installer : {hint}" if hint else "")
            self.write(f"printf '%s\\n' {shlex_quote(line)}\n")
            return
        self.write(command + "\n")

    def _read(self) -> None:
        while True:
            try:
                ready, _, _ = select.select([self.fd], [], [], 1.0)
                if not ready:
                    if not self._child_alive():
                        break
                    continue
                data = os.read(self.fd, 65536)
            except OSError:
                break
            if not data:
                break
            with self.lock:
                self.buffer += data
                if len(self.buffer) > SCROLLBACK:
                    del self.buffer[: len(self.buffer) - SCROLLBACK]
                client = self.client
            if client is not None:
                client.send_binary(data)
        self.alive = False
        with self.lock:
            client = self.client
        if client is not None:
            client.send_text(json.dumps({"type": "exit"}))

    def _child_alive(self) -> bool:
        try:
            pid, _ = os.waitpid(self.pid, os.WNOHANG)
            return pid == 0
        except ChildProcessError:
            return False

    def write(self, data: str) -> None:
        if self.alive:
            try:
                os.write(self.fd, data.encode("utf-8", errors="replace"))
            except OSError:
                self.alive = False

    def resize(self, rows: int, cols: int) -> None:
        rows = max(2, min(int(rows), 500))
        cols = max(10, min(int(cols), 1000))
        try:
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        except OSError:
            pass

    def attach(self, client) -> bytes:
        with self.lock:
            old = self.client
            self.client = client
            replay = bytes(self.buffer)
        if old is not None and old is not client:
            old.close()
        return replay

    def detach(self, client) -> None:
        with self.lock:
            if self.client is client:
                self.client = None

    def members(self) -> list[int]:
        out = []
        for entry in os.listdir("/proc"):
            if not entry.isdigit():
                continue
            try:
                with open(f"/proc/{entry}/stat") as f:
                    fields = f.read().rsplit(")", 1)[1].split()
            except OSError:
                continue
            if int(fields[3]) == self.pid and fields[0] != "Z":
                out.append(int(entry))
        return out

    def kill(self) -> None:
        for sig in (signal.SIGHUP, signal.SIGTERM, signal.SIGKILL):
            targets = self.members()
            if not targets:
                break
            for pid in targets:
                try:
                    os.kill(pid, sig)
                except (ProcessLookupError, PermissionError):
                    continue
            deadline = time.time() + 1.0
            while time.time() < deadline and self.members():
                self._child_alive()
                time.sleep(0.05)
        self._child_alive()
        self.alive = False
        try:
            os.close(self.fd)
        except OSError:
            pass


def shlex_quote(text: str) -> str:
    return "'" + text.replace("'", "'\"'\"'") + "'"


SESSIONS: dict[str, Session] = {}
SESSIONS_LOCK = threading.Lock()


def listing() -> list[dict]:
    with SESSIONS_LOCK:
        return [{"id": s.id, "title": s.title, "alive": s.alive, "created": s.created} for s in SESSIONS.values()]


def create(title: str = "", command: str | None = None) -> dict:
    with SESSIONS_LOCK:
        if len(SESSIONS) >= MAX_SESSIONS:
            return {"ok": False, "error": "too_many"}
        sid = secrets.token_hex(6)
    if command is not None and command not in INSTALL:
        return {"ok": False, "error": "command"}
    session = Session(sid, (title or command or "shell")[:40], command)
    with SESSIONS_LOCK:
        SESSIONS[sid] = session
    return {"ok": True, "id": sid, "title": session.title}


def close(sid: str) -> dict:
    with SESSIONS_LOCK:
        session = SESSIONS.pop(sid, None)
    if session is None:
        return {"ok": False, "error": "no_session"}
    session.kill()
    return {"ok": True}


def close_all() -> None:
    for sid in list(SESSIONS):
        close(sid)


class WebSocket:
    def __init__(self, sock):
        self.sock = sock
        self.send_lock = threading.Lock()
        self.closed = False

    def _send(self, opcode: int, payload: bytes) -> None:
        header = bytearray([0x80 | opcode])
        n = len(payload)
        if n < 126:
            header.append(n)
        elif n < 65536:
            header.append(126)
            header += struct.pack("!H", n)
        else:
            header.append(127)
            header += struct.pack("!Q", n)
        with self.send_lock:
            if self.closed:
                return
            try:
                self.sock.sendall(bytes(header) + payload)
            except OSError:
                self.closed = True

    def send_binary(self, data: bytes) -> None:
        self._send(0x2, data)

    def send_text(self, text: str) -> None:
        self._send(0x1, text.encode())

    def close(self) -> None:
        if not self.closed:
            self._send(0x8, b"")
            self.closed = True
            try:
                self.sock.shutdown(2)
            except OSError:
                pass

    def _exact(self, n: int) -> bytes:
        out = b""
        while len(out) < n:
            chunk = self.sock.recv(n - len(out))
            if not chunk:
                raise ConnectionError
            out += chunk
        return out

    def receive(self) -> tuple[int, bytes]:
        b1, b2 = self._exact(2)
        opcode = b1 & 0x0F
        masked = b2 & 0x80
        n = b2 & 0x7F
        if n == 126:
            n = struct.unpack("!H", self._exact(2))[0]
        elif n == 127:
            n = struct.unpack("!Q", self._exact(8))[0]
        if n > 4 * 1024 * 1024 or not masked:
            raise ConnectionError
        mask = self._exact(4)
        data = bytearray(self._exact(n))
        for i in range(n):
            data[i] ^= mask[i % 4]
        return opcode, bytes(data)


def accept_key(key: str) -> str:
    return base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()


def origin_ok(origin: str | None, port: int) -> bool:
    return origin in {o.format(port=port) for o in ALLOWED_ORIGINS}


def serve(handler, sid: str, token: str, port: int) -> None:
    if token != TOKEN or not origin_ok(handler.headers.get("Origin"), port):
        handler.send_response(403)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return
    session = SESSIONS.get(sid)
    key = handler.headers.get("Sec-WebSocket-Key")
    if session is None or not key or handler.headers.get("Upgrade", "").lower() != "websocket":
        handler.send_response(404 if session is None else 400)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return
    handler.wfile.write(
        (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept_key(key)}\r\n\r\n"
        ).encode()
    )
    handler.wfile.flush()
    handler.close_connection = True
    ws = WebSocket(handler.connection)
    replay = session.attach(ws)
    if replay:
        ws.send_binary(replay)
    if not session.alive:
        ws.send_text(json.dumps({"type": "exit"}))
    try:
        while not ws.closed:
            opcode, data = ws.receive()
            if opcode == 0x8:
                break
            if opcode == 0x9:
                ws._send(0xA, data)
                continue
            if opcode == 0x2:
                session.write(data.decode("utf-8", errors="replace"))
                continue
            if opcode != 0x1:
                continue
            try:
                msg = json.loads(data)
            except ValueError:
                continue
            if msg.get("type") == "input" and isinstance(msg.get("data"), str):
                session.write(msg["data"])
            elif msg.get("type") == "resize":
                try:
                    session.resize(int(msg.get("rows", 30)), int(msg.get("cols", 120)))
                except (TypeError, ValueError):
                    pass
    except (ConnectionError, OSError, ValueError):
        pass
    finally:
        session.detach(ws)
        ws.close()
