
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0029"
down_revision: str | Sequence[str] | None = "0028"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "claim_drafts",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "evidence_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_claim_drafts_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_claim_drafts")),
    )
    op.create_index(op.f("ix_claim_drafts_user_id"), "claim_drafts", ["user_id"], unique=False)
    op.create_table(
        "claim_views",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column(
            "seen_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["claim_id"], ["claims.id"], name=op.f("fk_claim_views_claim_id_claims")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_claim_views_user_id_users")
        ),
        sa.PrimaryKeyConstraint("user_id", "claim_id", name=op.f("pk_claim_views")),
    )
    op.create_table(
        "dispute_follows",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column("last_notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["claim_id"], ["claims.id"], name=op.f("fk_dispute_follows_claim_id_claims")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_dispute_follows_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dispute_follows")),
    )
    op.create_index(
        op.f("ix_dispute_follows_claim_id"), "dispute_follows", ["claim_id"], unique=False
    )
    op.create_index(
        op.f("ix_dispute_follows_user_id"), "dispute_follows", ["user_id"], unique=False
    )
    op.create_index(
        "uq_dispute_follows_live",
        "dispute_follows",
        ["user_id", "claim_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.create_table(
        "post_follows",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("post_id", sa.Uuid(), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["post_id"], ["posts.id"], name=op.f("fk_post_follows_post_id_posts")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_post_follows_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_post_follows")),
    )
    op.create_index(op.f("ix_post_follows_post_id"), "post_follows", ["post_id"], unique=False)
    op.create_index(op.f("ix_post_follows_user_id"), "post_follows", ["user_id"], unique=False)
    op.create_index(
        "uq_post_follows_live",
        "post_follows",
        ["user_id", "post_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.add_column(
        "comments", sa.Column("mentions", postgresql.JSONB(astext_type=sa.Text()), nullable=True)
    )
    op.add_column(
        "evidence",
        sa.Column("reporter_masks", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column("posts", sa.Column("shared_claim_id", sa.Uuid(), nullable=True))
    op.create_index(op.f("ix_posts_shared_claim_id"), "posts", ["shared_claim_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_posts_shared_claim_id_claims"), "posts", "claims", ["shared_claim_id"], ["id"]
    )
    op.create_index(
        "uq_posts_shared_once",
        "posts",
        ["community_id", "shared_claim_id"],
        unique=True,
        postgresql_where=sa.text("shared_claim_id IS NOT NULL AND removed_at IS NULL"),
    )
    op.bulk_insert(
        sa.table(
            "post_kinds",
            sa.column("code", sa.String),
            sa.column("label", sa.Text),
            sa.column("store_only", sa.Boolean),
        ),
        [
            {
                "code": "shared_dispute",
                "label": "A public dispute shared by a party",
                "store_only": False,
            }
        ],
    )


def downgrade() -> None:
    op.execute("UPDATE posts SET kind = 'discussion' WHERE kind = 'shared_dispute'")
    op.execute("DELETE FROM post_kinds WHERE code = 'shared_dispute'")
    op.drop_index("uq_posts_shared_once", table_name="posts")
    op.drop_constraint(op.f("fk_posts_shared_claim_id_claims"), "posts", type_="foreignkey")
    op.drop_index(op.f("ix_posts_shared_claim_id"), table_name="posts")
    op.drop_column("posts", "shared_claim_id")
    op.drop_column("evidence", "reporter_masks")
    op.drop_column("comments", "mentions")
    op.drop_index(
        "uq_post_follows_live",
        table_name="post_follows",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_post_follows_user_id"), table_name="post_follows")
    op.drop_index(op.f("ix_post_follows_post_id"), table_name="post_follows")
    op.drop_table("post_follows")
    op.drop_index(
        "uq_dispute_follows_live",
        table_name="dispute_follows",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_dispute_follows_user_id"), table_name="dispute_follows")
    op.drop_index(op.f("ix_dispute_follows_claim_id"), table_name="dispute_follows")
    op.drop_table("dispute_follows")
    op.drop_table("claim_views")
    op.drop_index(op.f("ix_claim_drafts_user_id"), table_name="claim_drafts")
    op.drop_table("claim_drafts")
