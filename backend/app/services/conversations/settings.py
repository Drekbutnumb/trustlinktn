"""Conversations: tunables (merged into app.services.settings.DEFAULTS; admins override).

Two settings that conversations also read are declared elsewhere: `label_words` (the words no
message may carry) and `pay_first_phrases` (a store's message that asks to be paid before delivery
is flagged, never blocked)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # MSG-1: the length of a message (characters) and how many one account sends in a minute.
    "message_max_chars": 2000,
    "messages_per_minute": 10,
    # MSG-5: days after an order is finished (closed, or received / received by itself) before its
    # conversation closes. It stays readable; nobody can write in it any more.
    "conversation_close_days": 7,
    # MSG-6: the reply time of a store is the median over this many days of the time between a
    # buyer's message and the store's next one, once there are at least this many such pairs.
    "reply_time_days": 90,
    "reply_time_min_samples": 3,
    # MSG-5: ready replies one store keeps (the defaults it starts with count too).
    "ready_replies_max": 20,
    # MSG-4: a store that opens an order conversation reads the buyer's record (counts over her
    # other orders): each read is logged for the buyer (`order_contact_views.field = "record"`).
    # Reading the same conversation again within these minutes is the same display (no flood of
    # lines when the page refreshes); 0 = every read is logged.
    "conversation_record_log_minutes": 10,
}
