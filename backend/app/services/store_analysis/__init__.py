"""A store's Analyse and Audience (build map DSH-4 and DSH-5, section 9b; drawing
`dashboard-desktop`, tab Analyse: "Quatre réponses" and "Audience").

- `settings.py`   the tunables;
- `common.py`     the period, the errors, the Tunis-time SQL, the "moins de 5" rule;
- `views.py`      `POST /market/views`: product views recorded (a keyed hash, never who);
- `analysis.py`   `GET /me/store/analysis`: the four answers, orders by day and hour;
  `losses.py`     answers 1 and 4 (parcels that came back, carriers);
  `sells.py`      answers 2 and 3 (views to orders, "comme sur la photo");
- `audience.py`   `GET /me/store/audience`: people, places, governorates, hours, actions, posts;
- `fold.py`       the nightly fold of product views older than 180 days into daily totals
                  (`product_view_days`); `jobs.py` its worker function and cron.

Hard rules: numbers only, never who looked or who ordered; a cell under 5 people is hidden; never
the trust score; never a buyer's phone or address; nothing here changes anyone's ranking.
"""
