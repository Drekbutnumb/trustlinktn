"""A store's market tab, its watch and its stock (build map DSH-6, DSH-7, DSH-8, section 9b; drawing
`dashboard-desktop`, tabs Marché: "Les prix", "La demande", "Veille", "Hashtags"; and Produits:
"Stock", "Sorties").

- `settings.py`   the tunables;
- `common.py`     the errors, a product's price now, the words of a name, how close two names are;
- `searches.py`   what the Marché's search logs (words, results, category, governorate: never who);
- `close.py`      the close products of a product (another open store's product of the same
                  category with a similar name) and the alert "a close product went under mine";
- `prices.py`     "Les prix": my products against their close ones (median, position);
- `demand.py`     "La demande": searches, searches that found nothing, sizes people wait for, saves
                  per category;
- `tags.py`       "Hashtags": mine, the market's, the searches that carry them;
- `service.py`    `GET /me/store/market` (the three above);
- `bench.py`      `GET /me/store/market/bench`: "Vous et votre catégorie", my reply time, delivery
                  days and "comme sur la photo" share against the stores of my category;
- `watch.py`      `GET /me/store/watch`: the stores I follow and what happened to their products;
- `stock.py`      `GET /me/store/stock`, the reception of stock and the releases calendar;
- `events.py`     the outbox job types, `jobs.py` the worker functions.

Hard rules: numbers only, never who searched or who looked (a search is logged without account or
device); a store reads only its own data and the public facts of other stores (their public
products and prices); the Marché's sorting stays neutral (nothing here changes anyone's ranking);
nothing here is the trust score or a label.
"""
