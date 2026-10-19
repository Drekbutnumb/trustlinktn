
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0027"
down_revision: str | Sequence[str] | None = "0026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "user_tours",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.String(length=48), nullable=False),
        sa.Column(
            "seen_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_tours_user_id_users")
        ),
        sa.PrimaryKeyConstraint("user_id", "key", name=op.f("pk_user_tours")),
    )
    op.create_table(
        "community_animateurs",
        sa.Column("community_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("named_by", sa.Uuid(), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["community_id"],
            ["communities.id"],
            name=op.f("fk_community_animateurs_community_id_communities"),
        ),
        sa.ForeignKeyConstraint(
            ["named_by"], ["users.id"], name=op.f("fk_community_animateurs_named_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["removed_by"], ["users.id"], name=op.f("fk_community_animateurs_removed_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_community_animateurs_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_community_animateurs")),
    )
    op.create_index(
        op.f("ix_community_animateurs_community_id"),
        "community_animateurs",
        ["community_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_community_animateurs_user_id"), "community_animateurs", ["user_id"], unique=False
    )
    op.create_index(
        "uq_community_animateurs_live",
        "community_animateurs",
        ["community_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.create_table(
        "community_proposals",
        sa.Column("proposer_user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("reason", sa.Text(), server_default="", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("community_id", sa.Uuid(), nullable=True),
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
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'refused')",
            name=op.f("ck_community_proposals_status"),
        ),
        sa.ForeignKeyConstraint(
            ["community_id"],
            ["communities.id"],
            name=op.f("fk_community_proposals_community_id_communities"),
        ),
        sa.ForeignKeyConstraint(
            ["decided_by"], ["users.id"], name=op.f("fk_community_proposals_decided_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["proposer_user_id"],
            ["users.id"],
            name=op.f("fk_community_proposals_proposer_user_id_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_community_proposals")),
    )
    op.create_index(
        op.f("ix_community_proposals_proposer_user_id"),
        "community_proposals",
        ["proposer_user_id"],
        unique=False,
    )
    op.create_table(
        "dispute_feed_marks",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=24), server_default="not_interested", nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("kind IN ('not_interested')", name=op.f("ck_dispute_feed_marks_kind")),
        sa.ForeignKeyConstraint(
            ["claim_id"], ["claims.id"], name=op.f("fk_dispute_feed_marks_claim_id_claims")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_dispute_feed_marks_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dispute_feed_marks")),
    )
    op.create_index(
        op.f("ix_dispute_feed_marks_claim_id"), "dispute_feed_marks", ["claim_id"], unique=False
    )
    op.create_index(
        op.f("ix_dispute_feed_marks_user_id"), "dispute_feed_marks", ["user_id"], unique=False
    )
    op.create_index(
        "uq_dispute_feed_marks_live",
        "dispute_feed_marks",
        ["user_id", "claim_id", "kind"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.add_column("comments", sa.Column("pinned_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("comments", sa.Column("pinned_by", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_comments_pinned_by_users"), "comments", "users", ["pinned_by"], ["id"]
    )
    op.add_column(
        "community_follows", sa.Column("last_visit_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.alter_column(
        "content_reports",
        "source",
        existing_type=sa.VARCHAR(length=8),
        type_=sa.String(length=16),
        existing_nullable=False,
        existing_server_default=sa.text("'user'::character varying"),
    )
    op.add_column("posts", sa.Column("pinned_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("posts", sa.Column("pinned_by", sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f("fk_posts_pinned_by_users"), "posts", "users", ["pinned_by"], ["id"])


def downgrade() -> None:
    op.drop_constraint(op.f("fk_posts_pinned_by_users"), "posts", type_="foreignkey")
    op.drop_column("posts", "pinned_by")
    op.drop_column("posts", "pinned_at")
    op.execute("UPDATE content_reports SET source = 'user' WHERE length(source) > 8")
    op.alter_column(
        "content_reports",
        "source",
        existing_type=sa.String(length=16),
        type_=sa.VARCHAR(length=8),
        existing_nullable=False,
        existing_server_default=sa.text("'user'::character varying"),
    )
    op.drop_column("community_follows", "last_visit_at")
    op.drop_constraint(op.f("fk_comments_pinned_by_users"), "comments", type_="foreignkey")
    op.drop_column("comments", "pinned_by")
    op.drop_column("comments", "pinned_at")
    op.drop_index(
        "uq_dispute_feed_marks_live",
        table_name="dispute_feed_marks",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_dispute_feed_marks_user_id"), table_name="dispute_feed_marks")
    op.drop_index(op.f("ix_dispute_feed_marks_claim_id"), table_name="dispute_feed_marks")
    op.drop_table("dispute_feed_marks")
    op.drop_index(op.f("ix_community_proposals_proposer_user_id"), table_name="community_proposals")
    op.drop_table("community_proposals")
    op.drop_index(
        "uq_community_animateurs_live",
        table_name="community_animateurs",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_community_animateurs_user_id"), table_name="community_animateurs")
    op.drop_index(op.f("ix_community_animateurs_community_id"), table_name="community_animateurs")
    op.drop_table("community_animateurs")
    op.drop_table("user_tours")
