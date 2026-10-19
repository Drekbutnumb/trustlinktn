from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0011'
down_revision: Union[str, Sequence[str], None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('snapshots',
    sa.Column('target_type', sa.String(length=32), nullable=False),
    sa.Column('target_id', sa.Uuid(), nullable=False),
    sa.Column('source_url', sa.Text(), nullable=False),
    sa.Column('final_url', sa.Text(), nullable=True),
    sa.Column('result', sa.String(length=16), nullable=False),
    sa.Column('http_status', sa.SmallInteger(), nullable=True),
    sa.Column('title', sa.Text(), nullable=True),
    sa.Column('description', sa.Text(), nullable=True),
    sa.Column('image_url', sa.Text(), nullable=True),
    sa.Column('content_hash', sa.String(length=64), nullable=True),
    sa.Column('html_key', sa.String(length=256), nullable=True),
    sa.Column('screenshot_key', sa.String(length=256), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_snapshots'))
    )
    op.create_index('ix_snapshots_target', 'snapshots', ['target_type', 'target_id'], unique=False)
    op.add_column('ownership_challenges', sa.Column('snapshot_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f('fk_ownership_challenges_snapshot_id_snapshots'), 'ownership_challenges', 'snapshots', ['snapshot_id'], ['id'])

    op.bulk_insert(
        sa.table("edge_reasons", sa.column("code"), sa.column("description"),
                 sa.column("auto_cluster"), sa.column("default_weight")),
        [{"code": "link_resolved",
          "description": "Share / short link redirects to this profile",
          "auto_cluster": True, "default_weight": 1.0}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM edge_reasons WHERE code = 'link_resolved'")
    op.drop_constraint(op.f('fk_ownership_challenges_snapshot_id_snapshots'), 'ownership_challenges', type_='foreignkey')
    op.drop_column('ownership_challenges', 'snapshot_id')
    op.drop_index('ix_snapshots_target', table_name='snapshots')
    op.drop_table('snapshots')
