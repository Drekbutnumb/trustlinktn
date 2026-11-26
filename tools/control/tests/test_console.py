import base64
import os
import socket
import struct
import sys
import tempfile
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-console-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config, console, server


class Client:
    def __init__(self, port: int, sid: str, token: str, origin: str | None = None):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=10)
        key = base64.b64encode(os.urandom(16)).decode()
        origin = origin if origin is not None else f"http://127.0.0.1:{config.PORT}"
        request = (
            f"GET /api/console/ws?id={sid}&t={token} HTTP/1.1\r\n"
            f"Host: 127.0.0.1:{config.PORT}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
            f"Origin: {origin}\r\n\r\n"
        )
        self.sock.sendall(request.encode())
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(1)
            if not chunk:
                break
            head += chunk
        self.status = int(head.split(b" ")[1]) if head else 0
        self.accept_ok = console.accept_key(key).encode() in head

    def send_text(self, text: str) -> None:
        payload = text.encode()
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        n = len(payload)
        header = bytes([0x81, 0x80 | n]) if n < 126 else bytes([0x81, 0x80 | 126]) + struct.pack("!H", n)
        self.sock.sendall(header + mask + masked)

    def read_until(self, needle: bytes, seconds: float = 10) -> bytes:
        out = b""
        deadline = time.time() + seconds
        self.sock.settimeout(0.5)
        while time.time() < deadline and needle not in out:
            try:
                _, b2 = self._exact(2)
            except TimeoutError:
                continue
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack("!H", self._exact(2))[0]
            elif n == 127:
                n = struct.unpack("!Q", self._exact(8))[0]
            out += self._exact(n)
        return out

    def _exact(self, n: int) -> bytes:
        data = b""
        while len(data) < n:
            chunk = self.sock.recv(n - len(data))
            if not chunk:
                raise ConnectionError
            data += chunk
        return data

    def close(self) -> None:
        self.sock.close()


class FakeMonitor:
    def snapshot(self):
        return {}


class Console(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.Handler.monitor = FakeMonitor()
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.httpd.daemon_threads = True
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        console.close_all()
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def new(self) -> str:
        res = console.create("test")
        self.assertTrue(res["ok"])
        return res["id"]

    def test_shell_starts_in_the_project_folder_and_echoes(self):
        sid = self.new()
        c = Client(self.port, sid, console.TOKEN)
        try:
            self.assertEqual(c.status, 101)
            self.assertTrue(c.accept_ok)
            c.send_text('{"type": "input", "data": "pwd; echo panel-$((40+2))\\n"}')
            out = c.read_until(b"panel-42")
            self.assertIn(b"panel-42", out)
            self.assertIn(str(config.ROOT).encode(), out)
        finally:
            c.close()
            console.close(sid)

    def test_wrong_token_or_origin_is_refused(self):
        sid = self.new()
        try:
            bad = Client(self.port, sid, "wrong-token")
            self.assertEqual(bad.status, 403)
            bad.close()
            evil = Client(self.port, sid, console.TOKEN, origin="http://evil.example")
            self.assertEqual(evil.status, 403)
            evil.close()
            none = Client(self.port, sid, console.TOKEN, origin="")
            self.assertEqual(none.status, 403)
            none.close()
        finally:
            console.close(sid)

    def test_closing_a_tab_kills_its_processes(self):
        sid = self.new()
        session = console.SESSIONS[sid]
        c = Client(self.port, sid, console.TOKEN)
        c.send_text('{"type": "input", "data": "sleep 300 & echo started-$((1+1))\\n"}')
        c.read_until(b"started-2")
        try:
            self.assertGreaterEqual(len(session.members()), 2)
        finally:
            c.close()
            self.assertTrue(console.close(sid)["ok"])
        time.sleep(0.3)
        self.assertEqual(session.members(), [])
        self.assertNotIn(sid, console.SESSIONS)

    def test_only_known_commands_and_a_tab_limit(self):
        self.assertEqual(console.create("x", "rm -rf /")["error"], "command")
        made = []
        try:
            while True:
                res = console.create("x")
                if not res["ok"]:
                    self.assertEqual(res["error"], "too_many")
                    break
                made.append(res["id"])
            self.assertEqual(len(made), console.MAX_SESSIONS)
        finally:
            for sid in made:
                console.close(sid)

    def test_panel_listens_only_on_loopback(self):
        self.assertEqual(config.HOST, "127.0.0.1")
        src = Path(server.__file__).read_text()
        self.assertIn("ThreadingHTTPServer((HOST, PORT), Handler)", src)


if __name__ == "__main__":
    unittest.main()
