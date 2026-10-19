from typing import Any

DEFAULTS: dict[str, Any] = {
    "message_max_chars": 2000,
    "messages_per_minute": 10,
    "conversation_close_days": 7,
    "reply_time_days": 90,
    "reply_time_min_samples": 3,
    "ready_replies_max": 20,
    "conversation_record_log_minutes": 10,
}
