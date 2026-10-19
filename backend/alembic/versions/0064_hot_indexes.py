from collections.abc import Sequence

from alembic import op

revision: str = "0064"
down_revision: str | Sequence[str] | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

POST_WORDS = "to_tsvector('simple'::regconfig, (title::text || ' '::text) || body)"


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.create_index("ix_claims_order_id", "claims", ["order_id"])
    op.create_index("ix_orders_seller_status", "orders", ["seller_user_id", "status"])
    op.execute("CREATE INDEX ix_posts_title_trgm ON posts USING gin (title gin_trgm_ops)")
    op.execute("CREATE INDEX ix_posts_body_trgm ON posts USING gin (body gin_trgm_ops)")
    op.execute(f"CREATE INDEX ix_posts_words ON posts USING gin ({POST_WORDS})")


def downgrade() -> None:
    op.drop_index("ix_posts_words", table_name="posts")
    op.drop_index("ix_posts_body_trgm", table_name="posts")
    op.drop_index("ix_posts_title_trgm", table_name="posts")
    op.drop_index("ix_orders_seller_status", table_name="orders")
    op.drop_index("ix_claims_order_id", table_name="claims")
    op.execute("DROP EXTENSION IF EXISTS pg_trgm")
