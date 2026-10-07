"""What a store may do with an order, in Python (services/market_orders/store_rules.py): the next
action, the moves, the deadline to confirm, the window of the buyer's data. No database: the same
rules in SQL are checked against these in tests/db/test_store_orders.py."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models.commerce import Order
from app.services.market_orders.store_rules import (
    access_deadline,
    actions,
    confirm_deadline,
    data_open,
    next_action,
)

NOW = datetime(2026, 10, 5, 12, 0, tzinfo=UTC)
DAY = timedelta(days=1)


def order(status: str, *, source: str = "market", mode: str | None = "carrier", **fields) -> Order:
    return Order(
        source=source, status=status, delivery_mode_code=mode, created_at=NOW - DAY, **fields
    )


@pytest.mark.parametrize(
    ("order_", "next_", "moves"),
    [
        (order("pending_confirmation"), "confirm", ["confirm", "decline"]),
        (order("confirmed"), "ship", ["ship", "cancel"]),
        (order("confirmed", mode="own"), "hand_over", ["ship", "delivered", "cancel"]),
        (order("confirmed", mode="pickup"), "hand_over", ["delivered", "cancel"]),
        (order("shipped"), None, ["delivered", "returned", "refused"]),
        (order("shipped", mode="own"), "hand_over", ["delivered", "returned", "refused"]),
        (order("delivered"), None, ["returned"]),
        (
            order("delivered", buyer_received_at=NOW),
            "answer_how_it_went",
            ["returned", "went_well"],
        ),
        (
            order("delivered", buyer_received_at=NOW, store_went_well=True),
            None,
            ["returned"],
        ),
        (order("cancelled"), None, []),
        (order("declined"), None, []),
        (order("returned"), None, []),
        (order("not_picked_up", mode="pickup"), None, []),
        # the order book: the buyer confirms it on WhatsApp, the store ships and delivers
        (order("pending_confirmation", source="book", mode=None), None, []),
        (order("confirmed", source="book", mode=None), "ship", ["ship", "delivered", "cancel"]),
        (order("shipped", source="book", mode=None), None, ["delivered", "returned", "refused"]),
        (
            order("delivered", source="book", mode=None, buyer_received_at=NOW),
            None,
            ["returned"],
        ),
    ],
)
def test_the_next_action_and_the_moves(order_, next_, moves):
    assert next_action(order_) == next_
    assert actions(order_, NOW, 3) == moves


def test_a_pickup_can_be_closed_once_its_days_are_over():
    waiting = order("confirmed", mode="pickup", confirmed_at=NOW - 2 * DAY)
    assert "not_picked_up" not in actions(waiting, NOW, 3)
    left = order("confirmed", mode="pickup", confirmed_at=NOW - 3 * DAY)
    assert actions(left, NOW, 3) == ["delivered", "not_picked_up", "cancel"]


def test_an_unconfirmed_marche_order_has_a_deadline():
    placed = order("pending_confirmation")
    assert confirm_deadline(placed, 24) == NOW
    assert confirm_deadline(placed, 48) == NOW + 1 * DAY
    assert confirm_deadline(order("confirmed"), 24) is None
    assert confirm_deadline(order("pending_confirmation", source="book", mode=None), 24) is None


def test_the_buyers_data_open_after_the_confirmation_and_close_with_the_window():
    # not confirmed: closed; confirmed and still moving: open
    assert not data_open(order("pending_confirmation"), NOW, 14)
    assert data_open(order("confirmed", confirmed_at=NOW - DAY), NOW, 14)
    # never for a declined or a cancelled order
    assert not data_open(order("declined"), NOW, 14)
    assert not data_open(order("cancelled", confirmed_at=NOW - DAY), NOW, 14)
    # delivered: the window runs from the delivery, `access_until` wins when it is set
    delivered = order("delivered", confirmed_at=NOW - 20 * DAY, delivered_at=NOW - 13 * DAY)
    assert access_deadline(delivered, 14) == NOW + DAY
    assert data_open(delivered, NOW, 14)
    old = order("delivered", confirmed_at=NOW - 20 * DAY, delivered_at=NOW - 15 * DAY)
    assert not data_open(old, NOW, 14)
    extended = order(
        "delivered",
        confirmed_at=NOW - 20 * DAY,
        delivered_at=NOW - 15 * DAY,
        access_until=NOW + DAY,
    )
    assert data_open(extended, NOW, 14)
    # a returned parcel keeps the window from the end of the order
    back = order("returned", confirmed_at=NOW - 9 * DAY, closed_at=NOW - 2 * DAY)
    assert data_open(back, NOW, 14)
    assert not data_open(back, NOW + 13 * DAY, 14)


def test_a_book_order_is_confirmed_by_its_buyer():
    book = order("confirmed", source="book", mode=None)
    assert not data_open(book, NOW, 14)  # the buyer has not confirmed it
    book.buyer_confirmed_at = NOW - DAY
    assert data_open(book, NOW, 14)
