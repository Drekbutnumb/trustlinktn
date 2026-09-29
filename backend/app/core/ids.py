"""Time-ordered UUIDs (UUIDv7, the layout of Postgres uuidv7()), made in Python so the
caller knows the id before the insert (e.g. to return it or reference it at once)."""

import os
import threading
import time
import uuid

_RAND_BITS = 74  # rand_a (12) + rand_b (62)
_lock = threading.Lock()
_last_ms = 0
_last_rand = 0


def uuid7() -> uuid.UUID:
    """Strictly increasing within this process: two ids made in the same millisecond keep
    their order (the random part of the second is the first's + 1, RFC 9562 method 2),
    so rows written in a row sort the same way by (created_at, id)."""
    global _last_ms, _last_rand
    ms = time.time_ns() // 1_000_000
    with _lock:
        if ms <= _last_ms:
            ms, rand = _last_ms, _last_rand + 1
            if rand >> _RAND_BITS:  # counter full (practically never): next millisecond
                ms, rand = ms + 1, int.from_bytes(os.urandom(10), "big") >> 6
        else:
            rand = int.from_bytes(os.urandom(10), "big") >> 6
        _last_ms, _last_rand = ms, rand
    value = (
        (ms & ((1 << 48) - 1)) << 80
        | 0x7 << 76
        | (rand >> 62) << 64
        | 0b10 << 62
        | (rand & ((1 << 62) - 1))
    )
    return uuid.UUID(int=value)
