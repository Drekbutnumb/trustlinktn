"""Tickets: tunables (merged into app.services.settings.DEFAULTS; admins override with a row)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # TKT-1: the platform's promise: a ticket is answered within this many hours (the staff queue
    # shows `due_at` = created + this; the author's page says "réponse sous 48 heures").
    "ticket_answer_hours": 48,
    # Tickets one account may send per day (429 after), and its follow-up messages per day.
    "tickets_per_day": 10,
    "ticket_messages_per_day": 30,
    # The text of a ticket (the first message must say something) and of a follow-up.
    "ticket_body_min_chars": 20,
    "ticket_body_max_chars": 4000,
    # Proof files one ticket takes (uploaded like a claim's evidence).
    "ticket_proofs_max": 6,
    # "Lequel, exactement ?": how many things the window offers (the ones the account met last).
    "ticket_targets_max": 5,
    # A message ticket shows the staff the conversation's last messages (and no more).
    "ticket_conversation_messages_max": 200,
}
