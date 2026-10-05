"""Tickets (build map section 7b, TKT-1): the members' way to tell the platform about a product, a
store, a buyer, a post or comment, a review, a message of an order, a delivery company, their
account or an idea. For the platform and the communities only: a problem with an order is a
dispute. The reported side never learns who wrote a ticket and nothing lists the tickets about
someone. Staff answer in the ticket's own thread, and read a conversation only through a ticket
about one of its messages.

- `common.py`   errors, the text guard (label words refused), lookup names
- `reference.py` the subjects, reasons and statuses (GET /reference/tickets)
- `targets.py`  "Lequel, exactement ?": what the account met, checking a target, naming one
- `filing.py`   sending a ticket (TKT-1)
- `mine.py`     the author's list, thread, follow-ups, unread
- `staff.py`    the staff queue, a ticket in full, answers, status, assignment, message removal
"""
