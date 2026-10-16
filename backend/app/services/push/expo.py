"""The Expo Push API: one HTTP call sends up to 100 messages to phones of the app.

`POST https://exp.host/--/api/v2/push/send` with a JSON array of messages answers, in the same
order, one ticket per message: `{"status": "ok", "id": ...}` or `{"status": "error", "message":
..., "details": {"error": "DeviceNotRegistered"}}` (the app was removed from that phone: its token
is dead). The access token (`EXPO_ACCESS_TOKEN`) is optional: Expo asks for it only when the
project turns on "enhanced push security".

What is retried: a network error, a 429 or a 5xx raise `PushSendError` (the outbox job fails and
the job system runs it again, like every other job). A request Expo refuses as a whole (another
4xx) gives an error ticket per message: sending it again would be refused again.

Tests plug an `httpx.MockTransport` in with `use_transport` (or give one to the client): no test
reaches the network.
"""

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
MAX_BATCH = 100  # messages per request (Expo's limit)
DEVICE_NOT_REGISTERED = "DeviceNotRegistered"

_transport: httpx.AsyncBaseTransport | None = None


def use_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    """Tests: every client made by `get_push_sender` goes through this transport (None = the
    network)."""
    global _transport
    _transport = transport


class PushSendError(Exception):
    """Expo could not be reached, or asked to come back later: the job is run again."""


@dataclass(frozen=True)
class PushTicket:
    ok: bool
    id: str | None = None
    error: str | None = None  # details.error ("DeviceNotRegistered", "MessageTooBig"...) or a code
    message: str | None = None


def _ticket(raw: Any) -> PushTicket:
    if not isinstance(raw, dict):
        return PushTicket(False, error="bad_ticket")
    if raw.get("status") == "ok":
        return PushTicket(True, id=raw.get("id"))
    details = raw.get("details") if isinstance(raw.get("details"), dict) else {}
    return PushTicket(
        False,
        error=str(details.get("error") or "error"),
        message=str(raw.get("message") or "")[:200] or None,
    )


class ExpoPushClient:
    def __init__(
        self,
        access_token: str = "",
        transport: httpx.AsyncBaseTransport | None = None,
        url: str = EXPO_PUSH_URL,
        timeout: float = 15,
    ):
        self.url = url
        self.transport = transport
        self.timeout = timeout
        self.headers = {
            "Accept": "application/json",
            "Accept-Encoding": "gzip, deflate",
            "Content-Type": "application/json",
        }
        if access_token:
            self.headers["Authorization"] = f"Bearer {access_token}"

    async def send(self, messages: Sequence[dict[str, Any]]) -> list[PushTicket]:
        """One ticket per message, in their order (batches of `MAX_BATCH`). Raises
        `PushSendError` when a batch must be tried again (network, 429, 5xx)."""
        tickets: list[PushTicket] = []
        if not messages:
            return tickets
        async with httpx.AsyncClient(timeout=self.timeout, transport=self.transport) as client:
            for start in range(0, len(messages), MAX_BATCH):
                batch = list(messages[start : start + MAX_BATCH])
                tickets += await self._post(client, batch)
        return tickets

    async def _post(
        self, client: httpx.AsyncClient, batch: list[dict[str, Any]]
    ) -> list[PushTicket]:
        try:
            r = await client.post(self.url, json=batch, headers=self.headers)
        except httpx.HTTPError as exc:
            raise PushSendError(f"network: {type(exc).__name__}") from exc
        if r.status_code == 429 or r.status_code >= 500:
            raise PushSendError(f"expo answered {r.status_code}")
        try:
            body = r.json()
        except ValueError:
            body = None
        data = body.get("data") if isinstance(body, dict) else None
        if r.status_code != 200 or data is None:
            errors = body.get("errors") if isinstance(body, dict) else None
            first = errors[0] if isinstance(errors, list) and errors else {}
            code = str(first.get("code") or f"http_{r.status_code}")
            logger.warning("Expo refused a push request (%s): %s", r.status_code, code)
            return [PushTicket(False, error=code) for _ in batch]
        if isinstance(data, dict):  # one message sent alone may be answered with one ticket
            data = [data]
        tickets = [_ticket(t) for t in data[: len(batch)]]
        tickets += [PushTicket(False, error="no_ticket")] * (len(batch) - len(tickets))
        return tickets


def get_push_sender() -> ExpoPushClient:
    return ExpoPushClient(get_settings().expo_access_token.get_secret_value(), _transport)
