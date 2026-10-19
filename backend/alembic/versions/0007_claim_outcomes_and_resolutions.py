from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('claim_outcomes',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('category', sa.String(length=16), nullable=False),
    sa.Column('set_by', sa.String(length=16), nullable=False),
    sa.Column('applies_to', sa.String(length=16), server_default='either', nullable=False),
    sa.Column('score_weight', sa.Float(), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.CheckConstraint("applies_to IN ('buyer_to_seller', 'seller_to_buyer', 'either')", name=op.f('ck_claim_outcomes_applies_to')),
    sa.CheckConstraint("category IN ('resolved', 'unanswered', 'contested', 'dismissed')", name=op.f('ck_claim_outcomes_category')),
    sa.CheckConstraint("set_by IN ('both_parties', 'moderator', 'system')", name=op.f('ck_claim_outcomes_set_by')),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_claim_outcomes'))
    )
    op.create_table('claim_resolutions',
    sa.Column('claim_id', sa.Uuid(), nullable=False),
    sa.Column('outcome_code', sa.String(length=32), nullable=False),
    sa.Column('proposed_by', sa.Uuid(), nullable=False),
    sa.Column('proposed_role', sa.String(length=16), nullable=False),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('accepted_by', sa.Uuid(), nullable=True),
    sa.Column('accepted_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("proposed_role IN ('claimant', 'respondent')", name=op.f('ck_claim_resolutions_proposed_role')),
    sa.ForeignKeyConstraint(['accepted_by'], ['users.id'], name=op.f('fk_claim_resolutions_accepted_by_users')),
    sa.ForeignKeyConstraint(['claim_id'], ['claims.id'], name=op.f('fk_claim_resolutions_claim_id_claims')),
    sa.ForeignKeyConstraint(['outcome_code'], ['claim_outcomes.code'], name=op.f('fk_claim_resolutions_outcome_code_claim_outcomes')),
    sa.ForeignKeyConstraint(['proposed_by'], ['users.id'], name=op.f('fk_claim_resolutions_proposed_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_claim_resolutions'))
    )
    op.create_index(op.f('ix_claim_resolutions_claim_id'), 'claim_resolutions', ['claim_id'], unique=False)
    op.create_index('uq_claim_resolutions_open', 'claim_resolutions', ['claim_id'], unique=True, postgresql_where=sa.text('accepted_at IS NULL AND cancelled_at IS NULL'))
    op.add_column('claims', sa.Column('outcome_code', sa.String(length=32), nullable=True))
    op.add_column('claims', sa.Column('outcome_reason', sa.Text(), nullable=True))
    op.add_column('claims', sa.Column('outcome_set_by', sa.Uuid(), nullable=True))
    op.add_column('claims', sa.Column('outcome_set_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(op.f('fk_claims_outcome_set_by_users'), 'claims', 'users', ['outcome_set_by'], ['id'])
    op.create_foreign_key(op.f('fk_claims_outcome_code_claim_outcomes'), 'claims', 'claim_outcomes', ['outcome_code'], ['code'])

    op.drop_constraint(op.f("ck_claims_status"), "claims", type_="check")
    op.create_check_constraint(
        op.f("ck_claims_status"),
        "claims",
        "status IN ('submitted', 'awaiting_response', 'disputed', 'resolved_by_agreement', "
        "'unanswered', 'closed_by_moderation', 'removed_by_moderation')",
    )

    outcomes = sa.table(
        "claim_outcomes", sa.column("code"), sa.column("description"), sa.column("category"),
        sa.column("set_by"), sa.column("applies_to"), sa.column("score_weight"),
    )
    op.bulk_insert(
        outcomes,
        [
            {"code": "refunded", "description": "Resolved: refunded",
             "category": "resolved", "set_by": "both_parties", "applies_to": "either",
             "score_weight": 0.2},
            {"code": "replaced", "description": "Resolved: replaced / re-sent",
             "category": "resolved", "set_by": "both_parties", "applies_to": "buyer_to_seller",
             "score_weight": 0.2},
            {"code": "returned_refunded", "description": "Resolved: returned and refunded",
             "category": "resolved", "set_by": "both_parties", "applies_to": "either",
             "score_weight": 0.2},
            {"code": "partially_compensated", "description": "Resolved: partially compensated",
             "category": "resolved", "set_by": "both_parties", "applies_to": "either",
             "score_weight": 0.4},
            {"code": "delivery_fee_paid", "description": "Resolved: delivery fee paid",
             "category": "resolved", "set_by": "both_parties", "applies_to": "seller_to_buyer",
             "score_weight": 0.2},
            {"code": "misunderstanding", "description": "Resolved: misunderstanding",
             "category": "resolved", "set_by": "both_parties", "applies_to": "either",
             "score_weight": 0.0},
            {"code": "unanswered", "description": "Not answered",
             "category": "unanswered", "set_by": "system", "applies_to": "either",
             "score_weight": 1.0},
            {"code": "not_contradicted", "description": "Answered, claim not contradicted",
             "category": "contested", "set_by": "moderator", "applies_to": "either",
             "score_weight": 1.0},
            {"code": "contradicted", "description": "Answered with contradicting evidence",
             "category": "contested", "set_by": "moderator", "applies_to": "either",
             "score_weight": 0.3},
            {"code": "dismissed", "description": "Dismissed by moderation",
             "category": "dismissed", "set_by": "moderator", "applies_to": "either",
             "score_weight": 0.0},
        ],
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_claims_status"), "claims", type_="check")
    op.create_check_constraint(
        op.f("ck_claims_status"),
        "claims",
        "status IN ('submitted', 'awaiting_response', 'disputed', 'resolved_by_agreement', "
        "'unanswered', 'removed_by_moderation')",
    )
    op.drop_constraint(op.f('fk_claims_outcome_code_claim_outcomes'), 'claims', type_='foreignkey')
    op.drop_constraint(op.f('fk_claims_outcome_set_by_users'), 'claims', type_='foreignkey')
    op.drop_column('claims', 'outcome_set_at')
    op.drop_column('claims', 'outcome_set_by')
    op.drop_column('claims', 'outcome_reason')
    op.drop_column('claims', 'outcome_code')
    op.drop_index('uq_claim_resolutions_open', table_name='claim_resolutions', postgresql_where=sa.text('accepted_at IS NULL AND cancelled_at IS NULL'))
    op.drop_index(op.f('ix_claim_resolutions_claim_id'), table_name='claim_resolutions')
    op.drop_table('claim_resolutions')
    op.drop_table('claim_outcomes')
