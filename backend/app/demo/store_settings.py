"""The demo's store settings (build map ACC-8, section 8b-2): what the settings page shows for a
store, and the morning summary.

No demo store is paused or closed: the end-to-end orders are placed with the demo stores, and a
store that takes no order would break them. The presenter pauses, closes and reopens a store live
(the cheat lines say how). The morning summary runs once at the end, as the worker does at 8 h: the
stores with something waiting (an order to confirm, a question without an answer, a product nearly
out of stock) have their `store.daily_summary` line in the bell.
"""

from app.demo.store_prefill import build_store_prefill
from app.services.store_settings.summary import run_daily_summary


async def build_store_settings(seeder) -> None:
    """Runs the morning summary once and writes the cheat lines of the store settings; Jasmin
    Déco's page gets a reading for "Remplir depuis ma page" (app/demo/store_prefill.py)."""
    await build_store_prefill(seeder)
    told = await run_daily_summary(seeder.s, force=True)
    seeder.report.append(
        f"Store settings: no store paused or closed; the morning summary ran once ({told} store"
        f"{'s' if told != 1 else ''} with something waiting have it in the bell)"
    )
    seeder.cheat += [
        (
            "Step 31: Chic Store's settings (the switches, pick-up / own delivery, its state)",
            "GET /api/v1/me/store/settings (as chic_owner)",
        ),
        (
            "Step 31: pause the store (it stays on the Marché, nobody can order), then resume",
            "POST /api/v1/me/store/pause, then POST /api/v1/me/store/resume (as chic_owner); "
            "PUT /api/v1/me/basket/lines or POST /api/v1/me/orders/market -> 409 store_paused",
        ),
        (
            "Step 31: close the store (the code goes to the owner's own number), reopen it",
            "POST /api/v1/me/store/close/start, then POST /api/v1/me/store/close "
            "{challenge_id, code, name: 'Chic Store'}; POST /api/v1/me/store/reopen "
            "(within 30 days); the page keeps its facts: GET /api/v1/public/stores/chic-store",
        ),
        (
            "Step 31: show the business number without a click, turn public questions off",
            "PATCH /api/v1/me/store/settings {show_phone_without_click, public_questions} "
            "(as chic_owner); a question under a product then answers 403 public_questions_off",
        ),
        (
            "Step 31: the morning summary (orders to confirm, questions, low stock)",
            "the bell of the store owners: kind store.daily_summary (runs at 8 h, Tunis time)",
        ),
    ]
