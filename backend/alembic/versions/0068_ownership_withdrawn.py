from collections.abc import Sequence

from alembic import op

revision: str = "0068"
down_revision: str | Sequence[str] | None = "0067"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD = "'pending', 'checking', 'pending_review', 'verified', 'failed', 'expired', 'rejected'"
NEW = OLD + ", 'withdrawn'"


def upgrade() -> None:
    op.drop_constraint(
        op.f("ck_ownership_challenges_status"), "ownership_challenges", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_ownership_challenges_status"), "ownership_challenges", f"status IN ({NEW})"
    )


def downgrade() -> None:
    op.execute("UPDATE ownership_challenges SET status = 'rejected' WHERE status = 'withdrawn'")
    op.drop_constraint(
        op.f("ck_ownership_challenges_status"), "ownership_challenges", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_ownership_challenges_status"), "ownership_challenges", f"status IN ({OLD})"
    )
