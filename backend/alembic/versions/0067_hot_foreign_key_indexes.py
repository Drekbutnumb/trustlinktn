from collections.abc import Sequence

from alembic import op

revision: str = "0067"
down_revision: str | Sequence[str] | None = "0066"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HOT_FOREIGN_KEYS = (
    ("basket_lines", "product_id"),
    ("capture_sessions", "order_id"),
    ("capture_sessions", "purchase_id"),
    ("claim_entries", "author_user_id"),
    ("claims", "carrier_code"),
    ("claims", "assigned_to"),
    ("claims", "related_claim_id"),
    ("claim_views", "claim_id"),
    ("comments", "store_profile_id"),
    ("community_proposals", "community_id"),
    ("conversation_messages", "author_user_id"),
    ("conversations", "product_id"),
    ("evidence", "duplicate_of_id"),
    ("images", "owner_user_id"),
    ("images", "snapshot_id"),
    ("lookalike_checks", "page_profile_id"),
    ("lookups", "result_cluster_id"),
    ("media", "image_id"),
    ("order_contact_views", "viewer_user_id"),
    ("order_events", "actor_user_id"),
    ("order_lines", "variant_id"),
    ("orders", "carrier_code"),
    ("ownership_challenges", "evidence_id"),
    ("ownership_challenges", "snapshot_id"),
    ("ownership_periods", "challenge_id"),
    ("post_views", "user_id"),
    ("product_comments", "store_profile_id"),
    ("proof_files", "rating_id"),
    ("proof_purchases", "store_profile_id"),
    ("push_devices", "device_id"),
    ("saved_details", "list_id"),
    ("sessions", "device_id"),
    ("store_business_phones", "identifier_id"),
    ("store_rating_votes", "user_id"),
    ("ticket_messages", "author_user_id"),
    ("tickets", "assigned_to"),
    ("tickets", "content_report_id"),
    ("trust_cards", "owner_user_id"),
    ("user_hides", "hidden_user_id"),
)


def upgrade() -> None:
    for table, column in HOT_FOREIGN_KEYS:
        op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade() -> None:
    for table, column in reversed(HOT_FOREIGN_KEYS):
        op.drop_index(f"ix_{table}_{column}", table_name=table)
