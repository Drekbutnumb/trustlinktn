from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0014'
down_revision: Union[str, Sequence[str], None] = '0013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('claims', sa.Column('assigned_to', sa.Uuid(), nullable=True))
    op.add_column('claims', sa.Column('assigned_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('claims', sa.Column('reviewed_by', sa.Uuid(), nullable=True))
    op.add_column('claims', sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(op.f('fk_claims_assigned_to_users'), 'claims', 'users', ['assigned_to'], ['id'])
    op.create_foreign_key(op.f('fk_claims_reviewed_by_users'), 'claims', 'users', ['reviewed_by'], ['id'])


def downgrade() -> None:
    op.drop_constraint(op.f('fk_claims_reviewed_by_users'), 'claims', type_='foreignkey')
    op.drop_constraint(op.f('fk_claims_assigned_to_users'), 'claims', type_='foreignkey')
    op.drop_column('claims', 'reviewed_at')
    op.drop_column('claims', 'reviewed_by')
    op.drop_column('claims', 'assigned_at')
    op.drop_column('claims', 'assigned_to')
