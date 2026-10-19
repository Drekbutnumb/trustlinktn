from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('lookups',
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('query_type', sa.String(length=16), nullable=False),
    sa.Column('query_hmac', sa.LargeBinary(length=32), nullable=False),
    sa.Column('result_cluster_id', sa.Uuid(), nullable=True),
    sa.Column('purpose', sa.String(length=16), nullable=False),
    sa.Column('ip_hash', sa.LargeBinary(length=32), nullable=True),
    sa.Column('watermark_code', sa.String(length=16), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['result_cluster_id'], ['clusters.id'], name=op.f('fk_lookups_result_cluster_id_clusters')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_lookups_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_lookups'))
    )
    op.create_index('ix_lookups_query', 'lookups', ['query_hmac', 'created_at'], unique=False)
    op.create_index('ix_lookups_user', 'lookups', ['user_id', 'created_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_lookups_user', table_name='lookups')
    op.drop_index('ix_lookups_query', table_name='lookups')
    op.drop_table('lookups')
