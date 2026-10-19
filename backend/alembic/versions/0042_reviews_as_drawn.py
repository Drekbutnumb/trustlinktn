
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0042"
down_revision: str | Sequence[str] | None = "0041"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "store_rating_votes",
        sa.Column("rating_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["rating_id"],
            ["store_ratings.id"],
            name=op.f("fk_store_rating_votes_rating_id_store_ratings"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_store_rating_votes_user_id_users")
        ),
        sa.PrimaryKeyConstraint("rating_id", "user_id", name=op.f("pk_store_rating_votes")),
    )
    op.add_column("store_ratings", sa.Column("stars", sa.SmallInteger(), nullable=True))
    op.add_column("store_ratings", sa.Column("as_described", sa.Boolean(), nullable=True))
    op.add_column(
        "store_ratings",
        sa.Column(
            "photos",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    op.add_column(
        "store_ratings",
        sa.Column("useful_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.alter_column("store_ratings", "matches_photos", existing_type=sa.SMALLINT(), nullable=True)
    op.alter_column("store_ratings", "delivery_time", existing_type=sa.SMALLINT(), nullable=True)
    op.alter_column("store_ratings", "communication", existing_type=sa.SMALLINT(), nullable=True)
    op.alter_column("store_ratings", "packaging", existing_type=sa.SMALLINT(), nullable=True)
    op.create_check_constraint(
        op.f("ck_store_ratings_stars"), "store_ratings", "stars BETWEEN 1 AND 5"
    )
    op.create_check_constraint(
        op.f("ck_store_ratings_one_shape"),
        "store_ratings",
        "stars IS NOT NULL OR (matches_photos IS NOT NULL AND delivery_time IS NOT NULL"
        " AND communication IS NOT NULL AND packaging IS NOT NULL)",
    )
    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [
            {
                "code": "conversation_record",
                "description": "The record of an order's conversation (messages with times and "
                "sides, tracking, steps), made by TrustLinkTN when a claim is filed from the order",
            }
        ],
    )


def downgrade() -> None:
    op.execute("UPDATE evidence SET kind_code = 'other' WHERE kind_code = 'conversation_record'")
    op.execute("DELETE FROM evidence_kinds WHERE code = 'conversation_record'")
    op.drop_table("store_rating_votes")
    op.execute("DELETE FROM store_ratings WHERE matches_photos IS NULL")
    op.drop_constraint(op.f("ck_store_ratings_one_shape"), "store_ratings", type_="check")
    op.drop_constraint(op.f("ck_store_ratings_stars"), "store_ratings", type_="check")
    op.alter_column("store_ratings", "packaging", existing_type=sa.SMALLINT(), nullable=False)
    op.alter_column("store_ratings", "communication", existing_type=sa.SMALLINT(), nullable=False)
    op.alter_column("store_ratings", "delivery_time", existing_type=sa.SMALLINT(), nullable=False)
    op.alter_column("store_ratings", "matches_photos", existing_type=sa.SMALLINT(), nullable=False)
    op.drop_column("store_ratings", "useful_count")
    op.drop_column("store_ratings", "photos")
    op.drop_column("store_ratings", "as_described")
    op.drop_column("store_ratings", "stars")
