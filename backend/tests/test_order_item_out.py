"""An order's items as the API shows them (GET /orders, the order link, receipts)."""

from app.api.v1.public import OrderItemOut


def test_an_item_without_size_or_colour_is_shown():
    # a Marché order of a product without options stores no size / colour: never a 500
    item = OrderItemOut.model_validate(
        {"qty": 1, "name": "Jupe plissée noire", "unit_price": "72.000"}
    )
    assert item.size is None and item.color is None
    sized = OrderItemOut.model_validate(
        {"qty": 2, "name": "Robe", "size": "M", "color": "vert", "unit_price": "89.000"}
    )
    assert (sized.size, sized.color) == ("M", "vert")
