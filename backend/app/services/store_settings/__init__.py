"""A store's own settings (build map ACC-8, section 8b-2; drawing `settings-desktop`, store view).

- `common.py`     the store's state, the gates the basket and the checkout use (`store_paused`,
                  `store_closed`), the errors;
- `view.py`       `GET` / `PATCH /me/store/settings`: the switches and the delivery modes;
- `lifecycle.py`  pause / resume, close (an SMS code to the owner's number) / reopen;
- `holidays.py`   the planned holidays: a pause by itself on the first day, reopened after the last;
- `summary.py`    the morning summary (`store.daily_summary`);
- `jobs.py`       the worker's hourly run of the summary;
- `settings.py`   the tunables.

Nothing here edits the facts record, the reviews or the disputes of a store: a closed store keeps
them public.
"""
