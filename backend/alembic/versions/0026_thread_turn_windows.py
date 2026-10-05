"""Thread turns (THR-3): a claim type's answer window follows the 10-day default.

The setting `default_response_window_days` went from 14 to 10 days (decided 2026-10-05, slice
2b); claim types still carried the old 14 days, so a typed claim had longer than an untyped
one. Every type still on the old default moves to 10, and new types start at 10. A type an
admin set to another value keeps it.

Downgrade: types on 10 days go back to 14 (a type an admin set to exactly 10 goes back too:
the old default can't tell them apart).

Revision ID: 0026
Revises: 0025
Create Date: 2026-10-05
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0026"
down_revision: str | Sequence[str] | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("UPDATE claim_types SET response_window_days = 10 WHERE response_window_days = 14")
    op.alter_column("claim_types", "response_window_days", server_default=sa.text("10"))


def downgrade() -> None:
    op.alter_column("claim_types", "response_window_days", server_default=sa.text("14"))
    op.execute("UPDATE claim_types SET response_window_days = 14 WHERE response_window_days = 10")
