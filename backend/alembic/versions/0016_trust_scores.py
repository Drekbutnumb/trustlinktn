from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0016'
down_revision: Union[str, Sequence[str], None] = '0015'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('trust_score_history',
    sa.Column('cluster_id', sa.Uuid(), nullable=False),
    sa.Column('side', sa.String(length=8), nullable=False),
    sa.Column('score', sa.Float(), nullable=False),
    sa.Column('tier', sa.String(length=24), nullable=False),
    sa.Column('proposed_tier', sa.String(length=24), nullable=True),
    sa.Column('score_version', sa.String(length=16), nullable=False),
    sa.Column('breakdown', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['cluster_id'], ['clusters.id'], name=op.f('fk_trust_score_history_cluster_id_clusters')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_trust_score_history'))
    )
    op.create_index('ix_trust_score_history_cluster', 'trust_score_history', ['cluster_id', 'side', 'created_at'], unique=False)
    op.create_table('trust_scores',
    sa.Column('cluster_id', sa.Uuid(), nullable=False),
    sa.Column('side', sa.String(length=8), nullable=False),
    sa.Column('score', sa.Float(), nullable=False),
    sa.Column('tier', sa.String(length=24), nullable=False),
    sa.Column('proposed_tier', sa.String(length=24), nullable=True),
    sa.Column('tier_confirmed_by', sa.Uuid(), nullable=True),
    sa.Column('score_version', sa.String(length=16), nullable=False),
    sa.Column('breakdown', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('computed_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint("side IN ('seller', 'buyer')", name=op.f('ck_trust_scores_side')),
    sa.ForeignKeyConstraint(['cluster_id'], ['clusters.id'], name=op.f('fk_trust_scores_cluster_id_clusters')),
    sa.ForeignKeyConstraint(['tier_confirmed_by'], ['users.id'], name=op.f('fk_trust_scores_tier_confirmed_by_users')),
    sa.PrimaryKeyConstraint('cluster_id', 'side', name=op.f('pk_trust_scores'))
    )


def downgrade() -> None:
    op.drop_table('trust_scores')
    op.drop_index('ix_trust_score_history_cluster', table_name='trust_score_history')
    op.drop_table('trust_score_history')
