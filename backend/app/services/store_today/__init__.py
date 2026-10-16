"""A store's "Aujourd'hui", its search bar and its automatic rules (build map DSH-1, DSH-2, ACC-8;
drawing `dashboard-desktop`, tab Aujourd'hui and tab Réglages > Règles automatiques).

- `today.py`         `GET /me/store/today`: the queue of the day, soonest deadline first;
- `search.py`        `GET /me/store/search`: an order by reference, a product by name or hashtag;
- `rules.py`         the store's automatic rules (`GET` / `PUT /me/store/rules`) and the one that
                     acts when an order is placed (`auto_confirm_in_stock`);
- `ship_message.py`  the rule that acts when the store ships (`message_on_ship`);
- `weekly.py`        the Monday summary (`store.weekly_summary`) and its preview;
- `snooze.py`        "Rappeler demain" / "Les remettre" on the queue of the day;
- `night_reply.py`   the rule `night_reply`: one automatic answer per conversation and night;
- `jobs.py`          the worker's hourly run of the Monday summary;
- `settings.py`      the tunables.

Nothing here edits the facts record, the reviews or the disputes of a store, and no answer carries
a buyer's phone or address (they stay inside one order, logged, as before).
"""
