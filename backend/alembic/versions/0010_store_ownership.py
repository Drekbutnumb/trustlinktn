from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0010'
down_revision: Union[str, Sequence[str], None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('ownership_challenges',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('code', sa.String(length=16), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='pending', nullable=False),
    sa.Column('method', sa.String(length=16), nullable=True),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('attempts', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('last_checked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('last_check_result', sa.String(length=32), nullable=True),
    sa.Column('evidence_id', sa.Uuid(), nullable=True),
    sa.Column('decided_by', sa.Uuid(), nullable=True),
    sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('decision_reason', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('pending', 'checking', 'pending_review', 'verified', 'failed', 'expired', 'rejected')", name=op.f('ck_ownership_challenges_status')),
    sa.ForeignKeyConstraint(['decided_by'], ['users.id'], name=op.f('fk_ownership_challenges_decided_by_users')),
    sa.ForeignKeyConstraint(['evidence_id'], ['evidence.id'], name=op.f('fk_ownership_challenges_evidence_id_evidence')),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_ownership_challenges_profile_id_profiles')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_ownership_challenges_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ownership_challenges')),
    sa.UniqueConstraint('code', name=op.f('uq_ownership_challenges_code'))
    )
    op.create_index(op.f('ix_ownership_challenges_profile_id'), 'ownership_challenges', ['profile_id'], unique=False)
    op.create_index(op.f('ix_ownership_challenges_user_id'), 'ownership_challenges', ['user_id'], unique=False)
    op.create_index('uq_ownership_challenges_open', 'ownership_challenges', ['user_id', 'profile_id'], unique=True, postgresql_where=sa.text("status IN ('pending', 'checking', 'pending_review')"))
    op.create_table('ownership_periods',
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('challenge_id', sa.Uuid(), nullable=False),
    sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('valid_until', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ended_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('ended_reason', sa.String(length=32), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['challenge_id'], ['ownership_challenges.id'], name=op.f('fk_ownership_periods_challenge_id_ownership_challenges')),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_ownership_periods_profile_id_profiles')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_ownership_periods_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ownership_periods'))
    )
    op.create_index(op.f('ix_ownership_periods_profile_id'), 'ownership_periods', ['profile_id'], unique=False)
    op.create_index(op.f('ix_ownership_periods_user_id'), 'ownership_periods', ['user_id'], unique=False)
    op.create_index('uq_ownership_periods_active', 'ownership_periods', ['profile_id'], unique=True, postgresql_where=sa.text('ended_at IS NULL'))

    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [{"code": "profile_screenshot",
          "description": "Screenshot of a store profile (e.g. bio showing the ownership code)"}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM evidence_kinds WHERE code = 'profile_screenshot'")
    op.drop_index('uq_ownership_periods_active', table_name='ownership_periods', postgresql_where=sa.text('ended_at IS NULL'))
    op.drop_index(op.f('ix_ownership_periods_user_id'), table_name='ownership_periods')
    op.drop_index(op.f('ix_ownership_periods_profile_id'), table_name='ownership_periods')
    op.drop_table('ownership_periods')
    op.drop_index('uq_ownership_challenges_open', table_name='ownership_challenges', postgresql_where=sa.text("status IN ('pending', 'checking', 'pending_review')"))
    op.drop_index(op.f('ix_ownership_challenges_user_id'), table_name='ownership_challenges')
    op.drop_index(op.f('ix_ownership_challenges_profile_id'), table_name='ownership_challenges')
    op.drop_table('ownership_challenges')
