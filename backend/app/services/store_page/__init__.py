"""The public store page (build map section 8a, SPG-1…6): one page per verified store, readable
without an account, reached by its short name (`/stores/<slug>`).

- `settings.py`  tunables (merged into app.services.settings.DEFAULTS; import-free);
- `blocks.py`    the showcase blocks a store can order (a data list) and their default order;
- `common.py`    which store a page is about (verified; open, paused or closed), the viewer, labels;
- `slugs.py`     the short name of a store (given once, kept for good);
- `facts.py`     the facts record: kept by TrustLinkTN, built from facts, never the trust score;
- `showcase.py`  the Vitrine: pinned, new, most ordered, latest posts (Marché cards, post cards);
- `catalogue.py` the store's products: search inside the store, categories, the timeline by month;
- `reviews.py`   reviews of verified purchases and "how it went" (facts, no labels);
- `disputes.py`  the public disputes of the store (the masked projection of section 2);
- `viewer.py`    "Vous et cette boutique": the reader's own orders and disputes with the store;
- `page.py`      the whole page (SPG-1) and the link by profile id;
- `owner.py`     what the owner changes on the page (pins, blocks, look) and where it may post;
- `notify.py`    followers who asked to hear of new products (`store.new_product`, once a product).

Hard rules: the facts record is never edited, hidden or curated by the store and never carries the
trust score; only public disputes (masked); nothing about other people in "vous et cette
boutique"; facts only, never a label.
"""
