"""A store's delivery board and its reputation (build map DLV-4 and DSH-9, section 9a; drawing
`dashboard-desktop`, tabs Livraison and Réputation).

- `settings.py`    the tunables;
- `common.py`      the errors, and the SQL conditions that say which orders a company carries,
                   waiting for the carrier's money, or on their way back;
- `delivery.py`    `GET /me/store/delivery/board`: carriers, parcels on the way, parcels that came
                   back, the carrier's money; "the carrier paid it back" and "the parcel came back";
- `reputation.py`  `GET /me/store/reputation`: what the public sees, month by month, the public
                   disputes, the reviews, the trust cards.

Hard rules: no money passes through the site (the store only ticks what the carrier paid back); a
buyer's phone and address never leave an order; nothing here is the trust score or a label;
a store reads only its own data, and can neither edit nor hide a dispute or a review.
"""
