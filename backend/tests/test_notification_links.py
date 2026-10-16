"""The page a notification opens (services/push/links.py): the same rules as the website's bell
(frontend/src/features/shell/notifications.ts `notificationHref`), the kind first, then the ids of
the payload. Only ids (and a community's slug) go into a path, never a name or a text."""

import uuid

from app.models.commerce import StoreRating
from app.services.push.links import KIND_LINKS, NOTIFICATIONS_PATH, notification_path
from app.services.ratings import rater_ids

A, B = str(uuid.uuid4()), str(uuid.uuid4())


def test_a_followed_stores_new_product_opens_the_product_not_the_setup_page():
    assert notification_path({"profile_id": A, "product_id": B}, "store.new_product") == (
        f"/products/{B}"
    )
    # the store's own verification still opens the new-store page
    assert notification_path({"profile_id": A, "challenge_id": B}, "store.verified") == "/setup"


def test_a_stores_summaries_open_ma_boutique():
    for kind in ("store.daily_summary", "store.weekly_summary"):
        assert notification_path({"profile_id": A, "date": "2026-10-16"}, kind) == "/dashboard"


def test_reviews_open_the_stores_reviews_or_the_buyers_order():
    assert notification_path({"rating_id": A}, "rating.new") == (
        "/dashboard/reputation?sub=reviews"
    )
    for kind in ("rating.replied", "rating.decided", "review.photo_hidden"):
        assert notification_path({"rating_id": A, "order_id": B}, kind) == f"/orders/{B}"
        # a review proved by a receipt photo has no order here: her orders
        assert notification_path({"rating_id": A}, kind) == "/orders"


def test_tickets_restrictions_photos_and_the_data_copy_open_their_pages():
    assert notification_path({"ticket_id": A, "status": "handled"}, "ticket.status") == (
        "/settings/tickets"
    )
    assert notification_path({"sanction_id": A, "kind": "x"}, "sanction.imposed") == (
        "/settings/restrictions"
    )
    assert notification_path({"appeal_id": A, "target_id": B}, "appeal.decided") == (
        "/settings/restrictions"
    )
    assert notification_path({"original_image_id": A, "copy_image_id": B}) == (
        "/dashboard/products"
    )
    assert notification_path({"export_id": A}, "account.data_export_ready") == ("/settings/privacy")


def test_an_order_moved_by_the_buyer_opens_the_order():
    assert notification_path({"order_id": A, "day": "2026-10-20"}, "order.another_day") == (
        f"/orders/{A}"
    )


def test_communities_open_the_community_view_of_the_home():
    feed = "/home?feed=community"
    assert notification_path(
        {"community_id": A, "slug": "livraison"}, "community.animateur_named"
    ) == (f"{feed}&community=livraison")
    assert notification_path(
        {"community_id": A, "slug": "livraison"}, "community.animateur_removed"
    ) == (feed)
    refused = {"proposal_id": A, "decision": "refused"}
    assert notification_path(refused, "community.proposal_decided") == feed
    # a slug that is not one goes nowhere near the path
    assert notification_path({"slug": "../x?y"}, "community.animateur_named") == feed


def test_the_store_notices_open_the_tabs_of_ma_boutique_or_the_setup_page():
    assert notification_path({"product_id": A, "left": 2}, "product.low_stock") == (
        "/dashboard/stock"
    )
    assert notification_path({"profile_id": A, "parcels": 2}, "store.cash_waiting") == (
        "/dashboard/delivery"
    )
    for kind in ("store.verification_ending", "store.verification_lapsed"):
        assert notification_path({"profile_id": A}, kind) == "/setup"


def test_only_ids_go_into_a_path():
    assert notification_path({"ticket_id": "+216 22 510 101"}, "ticket.answered") == (
        NOTIFICATIONS_PATH
    )
    assert notification_path({}, "something.new") == NOTIFICATIONS_PATH
    for lines in KIND_LINKS.values():
        for field, path in lines:
            assert path.startswith("/"), path
            assert ("{}" in path) == bool(field), path


def test_a_notice_to_the_review_author_carries_her_order():
    order = uuid.uuid4()
    rating = StoreRating(id=uuid.uuid4(), order_id=order)
    assert rater_ids(rating) == {"rating_id": str(rating.id), "order_id": str(order)}
    receipt = StoreRating(id=uuid.uuid4(), order_id=None)
    assert rater_ids(receipt) == {"rating_id": str(receipt.id)}
