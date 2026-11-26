import json
import time
import urllib.error
import urllib.request

API = "http://127.0.0.1:8000"
_tokens: dict[str, tuple[float, str]] = {}


class ApiError(Exception):
    def __init__(self, status: int, body: str):
        super().__init__(f"HTTP {status}")
        self.status = status
        self.body = body[:500]


def call(method: str, path: str, body=None, token: str | None = None, timeout: float = 30):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(API + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        with e:
            raise ApiError(e.code, e.read().decode(errors="replace")) from None


def token_for(persona: str) -> str:
    cached = _tokens.get(persona)
    if cached and time.time() - cached[0] < 600:
        return cached[1]
    out = call("POST", "/api/v1/dev/login-as", {"key": persona})
    _tokens[persona] = (time.time(), out["access_token"])
    return out["access_token"]


def as_persona(persona: str, method: str, path: str, body=None):
    return call(method, path, body, token_for(persona))
