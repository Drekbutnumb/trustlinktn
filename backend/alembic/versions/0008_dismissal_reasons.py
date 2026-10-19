from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0008'
down_revision: Union[str, Sequence[str], None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('claim_outcomes', sa.Column('claimant_credibility_penalty', sa.Float(), server_default=sa.text('0'), nullable=False))
    op.add_column('claim_outcomes', sa.Column('claimant_strike', sa.Boolean(), server_default=sa.text('false'), nullable=False))

    op.execute("UPDATE claim_outcomes SET active = false WHERE code = 'dismissed'")
    op.execute(
        "UPDATE claim_outcomes SET claimant_credibility_penalty = 0.1 WHERE code = 'contradicted'"
    )
    op.bulk_insert(
        sa.table(
            "claim_outcomes", sa.column("code"), sa.column("description"),
            sa.column("category"), sa.column("set_by"), sa.column("applies_to"),
            sa.column("score_weight"), sa.column("claimant_credibility_penalty"),
            sa.column("claimant_strike"),
        ),
        [
            {"code": "dismissed_insufficient", "description": "Dismissed: insufficient evidence",
             "category": "dismissed", "set_by": "moderator", "applies_to": "either",
             "score_weight": 0.0, "claimant_credibility_penalty": 0.1,
             "claimant_strike": False},
            {"code": "dismissed_out_of_scope",
             "description": "Dismissed: out of scope / not a real dispute",
             "category": "dismissed", "set_by": "moderator", "applies_to": "either",
             "score_weight": 0.0, "claimant_credibility_penalty": 0.0,
             "claimant_strike": False},
            {"code": "dismissed_manipulated",
             "description": "Dismissed: manipulated or fake evidence",
             "category": "dismissed", "set_by": "moderator", "applies_to": "either",
             "score_weight": 0.0, "claimant_credibility_penalty": 0.5,
             "claimant_strike": True},
        ],
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN IF EXISTS (SELECT 1 FROM claims WHERE outcome_code LIKE 'dismissed_%') "
        "THEN RAISE EXCEPTION 'cannot downgrade: claims use the new dismissal reasons'; "
        "END IF; END $$;"
    )
    op.execute("DELETE FROM claim_outcomes WHERE code LIKE 'dismissed_%'")
    op.execute("UPDATE claim_outcomes SET active = true WHERE code = 'dismissed'")
    op.drop_column('claim_outcomes', 'claimant_strike')
    op.drop_column('claim_outcomes', 'claimant_credibility_penalty')
