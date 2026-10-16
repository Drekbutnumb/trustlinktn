"""A store's own notices that no screen action sends (the switches "Stock bas" and "Le reversement
du livreur" of Paramètres > Notifications, and the end of a verification by a page elsewhere).

- `low_stock`: a cell of a published product went down into the few-left band (`product.low_stock`);
- `cash`: the cash of delivered parcels waits too long for its carrier (`store.cash_waiting`);
- `verification`: the verification by a page elsewhere ends soon, or ended
  (`store.verification_ending`, `store.verification_lapsed`).

Each one goes through the outbox (written in the same transaction as what it is about, or by a
scheduled check), facts only: ids and numbers, the app words them.
"""
