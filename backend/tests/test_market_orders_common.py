"""The small pure parts of the buyer's side of Marché orders: the masked phone, what waits for the
buyer, the settings the contract names."""

from datetime import UTC, datetime

import pytest

from app.models.commerce import Order
from app.services.market_orders.buyer import next_action, waits_for_buyer
from app.services.market_orders.common import masked_phone
from app.services.settings import DEFAULTS


def test_the_phone_is_masked_like_the_page_shows_it():
    assert masked_phone("+21620123418") == "+216 •• ••• 418"
    assert masked_phone("+21698765432") == "+216 •• ••• 432"


@pytest.mark.parametrize(
    ("fields", "action", "owed"),
    [
        ({"source": "market", "status": "pending_confirmation"}, "cancel_possible", False),
        ({"source": "market", "status": "confirmed"}, None, False),
        ({"source": "market", "status": "shipped"}, None, False),
        ({"source": "market", "status": "delivered"}, "answer_received", True),
        ({"source": "book", "status": "delivered"}, "answer_received", True),
        (
            {"source": "market", "status": "delivered", "buyer_received_at": datetime.now(UTC)},
            "answer_as_pictured",
            True,
        ),
        (
            {
                "source": "market",
                "status": "delivered",
                "buyer_received_at": datetime.now(UTC),
                "as_pictured": False,
            },
            None,
            False,
        ),
        (
            {"source": "book", "status": "delivered", "buyer_received_at": datetime.now(UTC)},
            None,
            False,
        ),
        (
            {"source": "market", "status": "delivered", "buyer_not_received_at": datetime.now(UTC)},
            None,
            False,
        ),
        ({"source": "market", "status": "cancelled"}, None, False),
        ({"source": "market", "status": "returned"}, None, False),
        # a book order still waiting for its buyer's confirmation is not a Marché cancel: she
        # confirms it (it waits for her, "À vous")
        ({"source": "book", "status": "pending_confirmation"}, "confirm", True),
        (
            {
                "source": "book",
                "status": "pending_confirmation",
                "buyer_confirmed_at": datetime.now(UTC),
            },
            None,
            False,
        ),
        ({"source": "book", "status": "cancelled"}, None, False),
    ],
)
def test_what_waits_for_the_buyer(fields, action, owed):
    order = Order(**fields)
    assert next_action(order) == action
    assert waits_for_buyer(order) is owed


def test_the_settings_of_the_contract_exist():
    assert {
        k: DEFAULTS[k]
        for k in (
            "order_confirm_hours",
            "order_contact_access_days",
            "order_auto_received_days",
            "pickup_hold_days",
            "order_outcome_days",
            "missed_deliveries_limit",
            "basket_max_lines",
        )
    } == {
        "order_confirm_hours": 24,
        "order_contact_access_days": 14,
        "order_auto_received_days": 3,
        "pickup_hold_days": 3,
        "order_outcome_days": 7,
        "missed_deliveries_limit": 2,
        "basket_max_lines": 30,
    }
