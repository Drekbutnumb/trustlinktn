from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0015'
down_revision: Union[str, Sequence[str], None] = '0014'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('appeals',
    sa.Column('target_type', sa.String(length=24), nullable=False),
    sa.Column('target_id', sa.Uuid(), nullable=False),
    sa.Column('appellant_id', sa.Uuid(), nullable=False),
    sa.Column('text', sa.Text(), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='open', nullable=False),
    sa.Column('original_decider_id', sa.Uuid(), nullable=True),
    sa.Column('decided_by', sa.Uuid(), nullable=True),
    sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('decision_reason', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('open', 'upheld', 'overturned')", name=op.f('ck_appeals_status')),
    sa.CheckConstraint("target_type IN ('claim_outcome', 'ownership_rejection', 'sanction')", name=op.f('ck_appeals_target_type')),
    sa.ForeignKeyConstraint(['appellant_id'], ['users.id'], name=op.f('fk_appeals_appellant_id_users')),
    sa.ForeignKeyConstraint(['decided_by'], ['users.id'], name=op.f('fk_appeals_decided_by_users')),
    sa.ForeignKeyConstraint(['original_decider_id'], ['users.id'], name=op.f('fk_appeals_original_decider_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_appeals')),
    sa.UniqueConstraint('target_type', 'target_id', 'appellant_id', name=op.f('uq_appeals_target_type_target_id_appellant_id'))
    )
    op.create_index(op.f('ix_appeals_appellant_id'), 'appeals', ['appellant_id'], unique=False)
    op.create_index('ix_appeals_open', 'appeals', ['created_at'], unique=False, postgresql_where=sa.text("status = 'open'"))
    op.create_table('reporter_credibility',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('score', sa.Float(), nullable=False),
    sa.Column('closed_claims', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('dismissed', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('strikes', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('score BETWEEN 0 AND 1', name=op.f('ck_reporter_credibility_score')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_reporter_credibility_user_id_users')),
    sa.PrimaryKeyConstraint('user_id', name=op.f('pk_reporter_credibility'))
    )
    op.create_table('credibility_events',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('claim_id', sa.Uuid(), nullable=True),
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('delta', sa.Float(), nullable=False),
    sa.Column('strike_delta', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['claim_id'], ['claims.id'], name=op.f('fk_credibility_events_claim_id_claims')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_credibility_events_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_credibility_events')),
    sa.UniqueConstraint('claim_id', 'key', name=op.f('uq_credibility_events_claim_id_key'))
    )
    op.create_index(op.f('ix_credibility_events_user_id'), 'credibility_events', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_credibility_events_user_id'), table_name='credibility_events')
    op.drop_table('credibility_events')
    op.drop_table('reporter_credibility')
    op.drop_index('ix_appeals_open', table_name='appeals', postgresql_where=sa.text("status = 'open'"))
    op.drop_index(op.f('ix_appeals_appellant_id'), table_name='appeals')
    op.drop_table('appeals')
