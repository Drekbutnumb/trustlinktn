"""Proof locker and the in-app recorder (2026-10-16).

- `proof_purchases`: the purchases of "Mes preuves" (a Marché order, an order-book order, or a
  purchase outside: the store link and the day), and a store's own order (`side` store) for its
  packing video. One live row per account, side and order.
- `proof_files`: the files kept in a purchase (evidence rows of the account, never copied; one
  live row per evidence), and the Vérifier proof of purchase each one backs (`rating_id`).
- `capture_sessions`: one in-app recording (server start time, a one-time nonce, the server's
  end time, the file and its sha256), used once.

Every proof of purchase already sent from Vérifier (a store rating with a receipt photo) gets its
purchase in the locker (the store, the day of the rating), so the locker shows it too.

Limits are settings (`services/proofs/settings.py`): no column. Downgrade drops the three tables
(the evidence rows stay, as they were before).

Revision ID: 0052
Revises: 0051
Create Date: 2026-10-16 18:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0052"
down_revision: str | Sequence[str] | None = "0051"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _id_and_created() -> list[sa.Column]:
    return [
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    ]


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "proof_purchases",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("side", sa.String(length=8), server_default="buyer", nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("store_profile_id", sa.Uuid(), nullable=True),
        sa.Column("store_url", sa.Text(), nullable=True),
        sa.Column("purchased_on", sa.Date(), nullable=True),
        sa.Column("label", sa.String(length=120), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        *_id_and_created(),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("side IN ('buyer', 'store')", name=op.f("ck_proof_purchases_side")),
        sa.CheckConstraint(
            "side = 'buyer' OR order_id IS NOT NULL",
            name=op.f("ck_proof_purchases_store_side_order"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_proof_purchases_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["order_id"], ["orders.id"], name=op.f("fk_proof_purchases_order_id_orders")
        ),
        sa.ForeignKeyConstraint(
            ["store_profile_id"],
            ["profiles.id"],
            name=op.f("fk_proof_purchases_store_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_proof_purchases")),
    )
    op.create_index(
        op.f("ix_proof_purchases_order_id"), "proof_purchases", ["order_id"], unique=False
    )
    op.create_index(
        "ix_proof_purchases_user_created",
        "proof_purchases",
        ["user_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "uq_proof_purchases_order",
        "proof_purchases",
        ["user_id", "side", "order_id"],
        unique=True,
        postgresql_where=sa.text("order_id IS NOT NULL AND removed_at IS NULL"),
    )

    op.create_table(
        "proof_files",
        sa.Column("purchase_id", sa.Uuid(), nullable=False),
        sa.Column("evidence_id", sa.Uuid(), nullable=False),
        sa.Column("rating_id", sa.Uuid(), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        *_id_and_created(),
        sa.ForeignKeyConstraint(
            ["purchase_id"],
            ["proof_purchases.id"],
            name=op.f("fk_proof_files_purchase_id_proof_purchases"),
        ),
        sa.ForeignKeyConstraint(
            ["evidence_id"], ["evidence.id"], name=op.f("fk_proof_files_evidence_id_evidence")
        ),
        sa.ForeignKeyConstraint(
            ["rating_id"],
            ["store_ratings.id"],
            name=op.f("fk_proof_files_rating_id_store_ratings"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_proof_files")),
    )
    op.create_index(
        op.f("ix_proof_files_purchase_id"), "proof_files", ["purchase_id"], unique=False
    )
    op.create_index(
        "uq_proof_files_evidence",
        "proof_files",
        ["evidence_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )

    op.create_table(
        "capture_sessions",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("purpose", sa.String(length=16), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("purchase_id", sa.Uuid(), nullable=True),
        sa.Column("nonce", sa.String(length=64), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("max_seconds", sa.SmallInteger(), nullable=False),
        sa.Column("stopped_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("evidence_id", sa.Uuid(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sha256", sa.LargeBinary(length=32), nullable=True),
        *_id_and_created(),
        sa.CheckConstraint("max_seconds > 0", name=op.f("ck_capture_sessions_max_seconds")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_capture_sessions_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["order_id"], ["orders.id"], name=op.f("fk_capture_sessions_order_id_orders")
        ),
        sa.ForeignKeyConstraint(
            ["purchase_id"],
            ["proof_purchases.id"],
            name=op.f("fk_capture_sessions_purchase_id_proof_purchases"),
        ),
        sa.ForeignKeyConstraint(
            ["evidence_id"],
            ["evidence.id"],
            name=op.f("fk_capture_sessions_evidence_id_evidence"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_capture_sessions")),
        sa.UniqueConstraint("nonce", name=op.f("uq_capture_sessions_nonce")),
    )
    op.create_index(
        op.f("ix_capture_sessions_user_id"), "capture_sessions", ["user_id"], unique=False
    )
    op.create_index(
        "uq_capture_sessions_evidence",
        "capture_sessions",
        ["evidence_id"],
        unique=True,
        postgresql_where=sa.text("evidence_id IS NOT NULL"),
    )

    # The proofs of purchase already sent from Vérifier: one purchase each, in the locker.
    op.execute(
        """
        WITH rated AS (
            SELECT r.id AS rating_id, r.rater_user_id, r.profile_id, r.proof_evidence_id,
                   r.created_at, p.url, uuidv7() AS purchase_id
            FROM store_ratings r
            JOIN profiles p ON p.id = r.profile_id
            JOIN evidence e ON e.id = r.proof_evidence_id
            WHERE r.proof_type = 'receipt_photo' AND e.status = 'uploaded'
        ),
        made AS (
            INSERT INTO proof_purchases
                (id, user_id, side, store_profile_id, store_url, purchased_on, created_at,
                 updated_at)
            SELECT purchase_id, rater_user_id, 'buyer', profile_id, url,
                   (created_at AT TIME ZONE 'Africa/Tunis')::date, created_at, created_at
            FROM rated
            RETURNING id
        )
        INSERT INTO proof_files (purchase_id, evidence_id, rating_id, created_at)
        SELECT rated.purchase_id, rated.proof_evidence_id, rated.rating_id, rated.created_at
        FROM rated JOIN made ON made.id = rated.purchase_id
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "uq_capture_sessions_evidence",
        table_name="capture_sessions",
        postgresql_where=sa.text("evidence_id IS NOT NULL"),
    )
    op.drop_index(op.f("ix_capture_sessions_user_id"), table_name="capture_sessions")
    op.drop_table("capture_sessions")
    op.drop_index(
        "uq_proof_files_evidence",
        table_name="proof_files",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_proof_files_purchase_id"), table_name="proof_files")
    op.drop_table("proof_files")
    op.drop_index(
        "uq_proof_purchases_order",
        table_name="proof_purchases",
        postgresql_where=sa.text("order_id IS NOT NULL AND removed_at IS NULL"),
    )
    op.drop_index("ix_proof_purchases_user_created", table_name="proof_purchases")
    op.drop_index(op.f("ix_proof_purchases_order_id"), table_name="proof_purchases")
    op.drop_table("proof_purchases")
