"""Conversations (build map section 7b, MSG-1…6): a buyer and a store talk only around a product
(a question, before ordering) or an order. Nothing else: no free chat between strangers.

- `guards.py`   what a message may carry: label words refused, numbers masked, "pay first" flagged;
- `common.py`   which side an account is, the order's finish and closing times, small shared reads;
- `queries.py`  the SQL conditions of "unread" and "to answer" (list, counts, menu badge);
- `service.py`  open / send / read / list / one conversation with its stream;
- `present.py`  the shapes the API returns (rows, the context column, the stream items);
- `ready_replies.py`  a store's ready replies (and the defaults it starts with);
- `reply_time.py`     the store's reply time, a fact on its page (MSG-6);
- `closing.py`        the timer step that closes the conversation of a finished order (MSG-5);

Facts only, never labels. Nobody but the two sides reads a conversation (and staff, through a
ticket about one of its messages, which part B's staff route reads itself; or the order record of a
dispute opened from that order).
"""
