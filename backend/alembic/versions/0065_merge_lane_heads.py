from collections.abc import Sequence

revision: str = "0065"
down_revision: str | Sequence[str] | None = ("0060", "0061", "0062", "0063", "0064")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
