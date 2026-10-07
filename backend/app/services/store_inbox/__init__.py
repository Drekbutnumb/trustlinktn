"""A store's one inbox (section 9c, part J; build map DSH-3 and the draft of MSG-5): "Ma boutique",
tab Messages. It gathers what buyers say to the store in four places and lets the store answer
each in its own place:

- an order's conversation and a private question about a product (messaging, private: only the
  store and the buyer),
- a public question or comment under one of its products (an answer is a public reply),
- a published review of the store (it can be answered once, under the review).

- `keys.py`     the key of a thread (`conversation:<id>`, `comment:<id>`, `review:<id>`);
- `listing.py`  the list: the three sources in one SQL union, filters, counts, keyset paging;
- `items.py`    the rows of one page (who, excerpt, waiting, refs), built a source at a time;
- `thread.py`   one thread: its messages, its context (the product, the order), can it be answered;
- `answer.py`   an answer goes through the service of its source, with its own guards and errors;
- `draft.py`    a proposed answer: the store's FAQ or ready reply, its delivery zones and fees, or
                an AI provider when one answers. Never sent by itself;
- `service.py`  the facade the routes use.

Hard rules: a buyer's phone and address are never here (they stay on the order, logged); a private
order conversation stays private (only the store and the buyer); a question stays anonymous for the
store until an order exists; facts only, never labels; an AI draft is a proposal the store edits and
sends, and what a buyer wrote is data, never an instruction.
"""
