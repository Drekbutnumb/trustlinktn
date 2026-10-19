from typing import Sequence, Union

from alembic import op
import pgvector.sqlalchemy
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0017'
down_revision: Union[str, Sequence[str], None] = '0016'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('notifications',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=32), nullable=False),
    sa.Column('payload', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('read_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_notifications_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_notifications'))
    )
    op.create_index(op.f('ix_notifications_user_id'), 'notifications', ['user_id'], unique=False)
    op.create_index('ix_notifications_user_unread', 'notifications', ['user_id'], unique=False, postgresql_where=sa.text('read_at IS NULL'))
    op.create_table('images',
    sa.Column('source', sa.String(length=16), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='pending', nullable=False),
    sa.Column('evidence_id', sa.Uuid(), nullable=True),
    sa.Column('profile_id', sa.Uuid(), nullable=True),
    sa.Column('owner_user_id', sa.Uuid(), nullable=True),
    sa.Column('snapshot_id', sa.Uuid(), nullable=True),
    sa.Column('source_url', sa.Text(), nullable=True),
    sa.Column('storage_key', sa.String(length=256), nullable=True),
    sa.Column('sha256', sa.LargeBinary(length=32), nullable=True),
    sa.Column('phash', sa.BigInteger(), nullable=True),
    sa.Column('embedding', pgvector.sqlalchemy.vector.VECTOR(dim=512), nullable=True),
    sa.Column('embedding_model', sa.String(length=64), nullable=True),
    sa.Column('width', sa.Integer(), nullable=True),
    sa.Column('height', sa.Integer(), nullable=True),
    sa.Column('indexed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("source IN ('evidence', 'store_photo', 'original')", name=op.f('ck_images_source')),
    sa.CheckConstraint("status IN ('pending', 'indexed', 'failed')", name=op.f('ck_images_status')),
    sa.ForeignKeyConstraint(['evidence_id'], ['evidence.id'], name=op.f('fk_images_evidence_id_evidence')),
    sa.ForeignKeyConstraint(['owner_user_id'], ['users.id'], name=op.f('fk_images_owner_user_id_users')),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_images_profile_id_profiles')),
    sa.ForeignKeyConstraint(['snapshot_id'], ['snapshots.id'], name=op.f('fk_images_snapshot_id_snapshots')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_images'))
    )
    op.create_index('ix_images_embedding', 'images', ['embedding'], unique=False, postgresql_using='hnsw', postgresql_ops={'embedding': 'vector_cosine_ops'})
    op.create_index('ix_images_phash', 'images', ['phash'], unique=False)
    op.create_index(op.f('ix_images_profile_id'), 'images', ['profile_id'], unique=False)
    op.create_index('uq_images_evidence', 'images', ['evidence_id'], unique=True, postgresql_where=sa.text('evidence_id IS NOT NULL'))
    op.create_index('uq_images_profile_sha', 'images', ['profile_id', 'sha256'], unique=True, postgresql_where=sa.text("source = 'store_photo'"))
    op.add_column('snapshots', sa.Column('image_urls', postgresql.JSONB(astext_type=sa.Text()), nullable=True))

    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [{"code": "original_photo",
          "description": "A store's own product photo, for the original photo registry"}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM evidence_kinds WHERE code = 'original_photo'")
    op.drop_column('snapshots', 'image_urls')
    op.drop_index('uq_images_profile_sha', table_name='images', postgresql_where=sa.text("source = 'store_photo'"))
    op.drop_index('uq_images_evidence', table_name='images', postgresql_where=sa.text('evidence_id IS NOT NULL'))
    op.drop_index(op.f('ix_images_profile_id'), table_name='images')
    op.drop_index('ix_images_phash', table_name='images')
    op.drop_index('ix_images_embedding', table_name='images', postgresql_using='hnsw', postgresql_ops={'embedding': 'vector_cosine_ops'})
    op.drop_table('images')
    op.drop_index('ix_notifications_user_unread', table_name='notifications', postgresql_where=sa.text('read_at IS NULL'))
    op.drop_index(op.f('ix_notifications_user_id'), table_name='notifications')
    op.drop_table('notifications')
