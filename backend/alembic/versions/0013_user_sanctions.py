from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0013'
down_revision: Union[str, Sequence[str], None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('user_sanctions',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=24), nullable=False),
    sa.Column('source', sa.String(length=16), server_default='staff', nullable=False),
    sa.Column('reason', sa.Text(), nullable=False),
    sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ends_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('lifted_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('lifted_by', sa.Uuid(), nullable=True),
    sa.Column('lift_reason', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("kind IN ('filing_suspended', 'lookups_suspended', 'account_suspended')", name=op.f('ck_user_sanctions_kind')),
    sa.CheckConstraint("source IN ('staff', 'strikes')", name=op.f('ck_user_sanctions_source')),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_user_sanctions_created_by_users')),
    sa.ForeignKeyConstraint(['lifted_by'], ['users.id'], name=op.f('fk_user_sanctions_lifted_by_users')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_user_sanctions_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_user_sanctions'))
    )
    op.create_index('ix_user_sanctions_active', 'user_sanctions', ['user_id'], unique=False, postgresql_where=sa.text('lifted_at IS NULL'))


def downgrade() -> None:
    op.drop_index('ix_user_sanctions_active', table_name='user_sanctions', postgresql_where=sa.text('lifted_at IS NULL'))
    op.drop_table('user_sanctions')
