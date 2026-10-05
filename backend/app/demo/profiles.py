"""The demo's buyer profiles (build map section 8a, ACC-1 and ACC-2): what the profile page shows.

Amira has a line about herself, a tint, her governorate and both switches on (so a visitor sees
"1 commande terminée" and "Tunis" next to her nickname); Youssef has a line and a tint and both
switches off (a visitor sees the public part only); Salma only a tint. Written through the real
service (`OwnProfileService.update`), so the text guard and the lookups are the app's own.

"Qui a regardé" has rows for Amira, written the way the app writes them (the real services run, then
each line is moved to a believable time): Chic Store read her record on the order page and her
address, Tech Monastir her phone on her delivered order, Atelier Bois Sousse her record through her
profile, and Tech Monastir checked her number (a buyer report, watermarked; the order book of
Chic Store and Mode Sfax already logged two such checks). None of it touches the
orders the other demo tests read (Dar Rayhana's pickup order keeps its single phone display).

Invented people and stores only: no real number is used. One more view is one more entry of `VIEWS`.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.api.v1.profile_schemas import MyProfileIn, SwitchesIn
from app.demo.personas import PHONES, nickname
from app.models.commerce import Order, OrderContactView
from app.models.system import Lookup
from app.services.lookup import LookupService
from app.services.market_orders.store import StoreOrderService
from app.services.profiles.own import OwnProfileService
from app.services.profiles.public import PublicProfileService

# Who says what about themselves (buyer persona keys of the seed, see WHO).
PROFILES = {
    "amira": MyProfileIn(
        bio="Je cherche de la déco et de la mode, et je lis les avis avant d'acheter.",
        tint_code="ocean",
        governorate_code="tunis",
        switches=SwitchesIn(show_finished_orders=True, show_governorate=True),
    ),
    "youssef": MyProfileIn(
        bio="Électronique et montres. Sfax.",
        tint_code="terracotta",
        governorate_code="sfax",
        switches=SwitchesIn(show_finished_orders=False, show_governorate=False),
    ),
    "salma": MyProfileIn(tint_code="olive"),
}


@dataclass
class View:
    """One look at Amira: which store (persona key of its owner), what it did, on which of her
    orders (a demo order key; None for a buyer check), and how many hours ago."""

    store: str
    what: str  # record | phone | address (order logs), record_profile, buyer_report
    order: str | None
    ago_hours: float


VIEWS = [
    View("techmonastir_owner", "phone", "amira_received", 140),
    View("techmonastir_owner", "buyer_report", None, 60),
    View("boissousse_owner", "record_profile", "amira_shipped", 30),
    View("chic_owner", "address", "amira_confirmed", 18),
    View("chic_owner", "record", "amira_confirmed", 2.5),
]


async def _order(s, key: str) -> Order:
    """A demo order by its key (`confirm_token` is `demo-<key>`, see `market_orders.py`)."""
    return await s.scalar(select(Order).where(Order.confirm_token == f"demo-{key}"))


async def _move(s, row, at: datetime) -> None:
    await s.execute(update(type(row)).where(type(row).id == row.id).values(created_at=at))


async def build_profiles(seeder) -> None:
    """Writes the profiles and the looks (see the module docstring). Runs after the Marché and its
    orders: it needs Amira's orders."""
    s, now = seeder.s, datetime.now(UTC)
    for who, body in PROFILES.items():
        await OwnProfileService(s).update(seeder.who(who), body)

    amira_nickname = nickname("buyer_amira")
    orders = StoreOrderService(s, seeder.crypto)
    for view in VIEWS:
        store = seeder.users[view.store]
        order = await _order(s, view.order) if view.order else None
        at = now - timedelta(hours=view.ago_hours)
        if view.what == "buyer_report":
            await LookupService(s, seeder.redis, seeder.crypto).phone(
                PHONES["buyer_amira"], user=store, ip=None
            )
            row = await s.scalar(
                select(Lookup)
                .where(Lookup.user_id == store.id, Lookup.purpose == "buyer_check")
                .order_by(Lookup.created_at.desc())
                .limit(1)
            )
        else:
            assert order is not None
            if view.what == "record_profile":
                await PublicProfileService(s, seeder.crypto).view(amira_nickname, store, order.id)
                field = "record"
            elif view.what == "record":
                await orders.detail(store, order.id)
                field = "record"
            else:
                await orders.contact(store, order.id, view.what)
                field = view.what
            row = await s.scalar(
                select(OrderContactView)
                .where(
                    OrderContactView.order_id == order.id,
                    OrderContactView.viewer_user_id == store.id,
                    OrderContactView.field == field,
                )
                .order_by(OrderContactView.created_at.desc())
                .limit(1)
            )
        assert row is not None, f"demo view not logged: {view}"
        await _move(s, row, at)
    await s.flush()

    chic_order = await _order(s, "amira_confirmed")
    seeder.report.append(
        "Buyer profiles: Amira (a line, a tint, Tunis, both switches on), Youssef (switches off), "
        f"Salma (a tint); 'Qui a regardé' has {len(VIEWS)} lines of its own for Amira (Chic Store, "
        "Tech Monastir, Atelier Bois Sousse) next to the buyer checks the order book logged"
    )
    seeder.cheat += [
        ("Step 25: Amira's public profile (both switches on)", f"/profile/{amira_nickname}"),
        (
            "Step 25: the same, as the API",
            f"GET /api/v1/public/profiles/{amira_nickname} (no sign-in)",
        ),
        ("Step 25: Youssef's profile (both switches off)", f"/profile/{nickname('buyer_youssef')}"),
        (
            "Step 25: a store's nickname answers with its page",
            f"GET /api/v1/public/profiles/{nickname('chic_owner')}",
        ),
        ("Step 25: Amira's record (as buyer_amira)", "GET /api/v1/me/record"),
        ("Step 25: who looked at Amira (as buyer_amira)", "GET /api/v1/me/record/views"),
        (
            "Step 25: Chic Store reads her record inside her confirmed order (watermark, logged)",
            f"GET /api/v1/public/profiles/{amira_nickname}?order_id={chic_order.id} "
            "(as chic_owner)",
        ),
    ]
