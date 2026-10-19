from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "claims", sa.Column("title", sa.String(length=120), nullable=False, server_default="")
    )
    op.alter_column("claims", "title", server_default=None)
    op.add_column("claims", sa.Column("classified_by", sa.String(length=16), nullable=True))
    op.execute("UPDATE claims SET classified_by = 'user' WHERE claim_type_code IS NOT NULL")
    op.create_check_constraint(
        op.f("ck_claims_classified_by"),
        "claims",
        "classified_by IS NULL OR classified_by IN ('user', 'ai', 'moderator')",
    )
    op.alter_column(
        "claims", "claim_type_code", existing_type=sa.VARCHAR(length=32), nullable=True
    )
    op.execute("""
        CREATE OR REPLACE FUNCTION tl_claims_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF (NEW.claimant_user_id, NEW.direction, NEW.target_identifier_id, NEW.created_at)
             IS DISTINCT FROM
             (OLD.claimant_user_id, OLD.direction, OLD.target_identifier_id, OLD.created_at) THEN
            RAISE EXCEPTION 'claim core fields are immutable'
              USING ERRCODE = 'restrict_violation';
          END IF;
          RETURN NEW;
        END $$;
    """)


def downgrade() -> None:
    op.execute("""
        CREATE OR REPLACE FUNCTION tl_claims_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF (NEW.claimant_user_id, NEW.claim_type_code, NEW.direction,
              NEW.target_identifier_id, NEW.created_at)
             IS DISTINCT FROM
             (OLD.claimant_user_id, OLD.claim_type_code, OLD.direction,
              OLD.target_identifier_id, OLD.created_at) THEN
            RAISE EXCEPTION 'claim core fields are immutable'
              USING ERRCODE = 'restrict_violation';
          END IF;
          RETURN NEW;
        END $$;
    """)
    op.execute("""
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM claims WHERE claim_type_code IS NULL) THEN
            RAISE EXCEPTION 'cannot downgrade: unclassified claims exist';
          END IF;
        END $$;
    """)
    op.alter_column(
        "claims", "claim_type_code", existing_type=sa.VARCHAR(length=32), nullable=False
    )
    op.drop_constraint(op.f("ck_claims_classified_by"), "claims", type_="check")
    op.drop_column("claims", "classified_by")
    op.drop_column("claims", "title")
