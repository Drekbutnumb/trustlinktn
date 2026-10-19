from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0009'
down_revision: Union[str, Sequence[str], None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('audit_log',
    sa.Column('actor_id', sa.Uuid(), nullable=True),
    sa.Column('action', sa.String(length=64), nullable=False),
    sa.Column('target_type', sa.String(length=32), nullable=False),
    sa.Column('target_id', sa.String(length=64), nullable=False),
    sa.Column('detail', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['users.id'], name=op.f('fk_audit_log_actor_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_log'))
    )
    op.create_index(op.f('ix_audit_log_actor_id'), 'audit_log', ['actor_id'], unique=False)
    op.create_index('ix_audit_log_target', 'audit_log', ['target_type', 'target_id'], unique=False)
    op.create_table('redactions',
    sa.Column('evidence_id', sa.Uuid(), nullable=False),
    sa.Column('source', sa.String(length=16), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('x', sa.Integer(), nullable=False),
    sa.Column('y', sa.Integer(), nullable=False),
    sa.Column('w', sa.Integer(), nullable=False),
    sa.Column('h', sa.Integer(), nullable=False),
    sa.Column('confidence', sa.Float(), nullable=True),
    sa.Column('status', sa.String(length=16), server_default='suggested', nullable=False),
    sa.Column('reviewed_by', sa.Uuid(), nullable=True),
    sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("kind IN ('face', 'phone', 'name', 'address', 'rib', 'plate', 'other')", name=op.f('ck_redactions_kind')),
    sa.CheckConstraint("source IN ('face_detector', 'ocr', 'ai', 'moderator')", name=op.f('ck_redactions_source')),
    sa.CheckConstraint("status IN ('suggested', 'confirmed', 'rejected')", name=op.f('ck_redactions_status')),
    sa.CheckConstraint('w > 0 AND h > 0 AND x >= 0 AND y >= 0', name=op.f('ck_redactions_box')),
    sa.ForeignKeyConstraint(['evidence_id'], ['evidence.id'], name=op.f('fk_redactions_evidence_id_evidence')),
    sa.ForeignKeyConstraint(['reviewed_by'], ['users.id'], name=op.f('fk_redactions_reviewed_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_redactions'))
    )
    op.create_index(op.f('ix_redactions_evidence_id'), 'redactions', ['evidence_id'], unique=False)
    op.add_column('evidence', sa.Column('processing_status', sa.String(length=16), server_default='pending', nullable=False))
    op.add_column('evidence', sa.Column('processed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('evidence', sa.Column('width', sa.Integer(), nullable=True))
    op.add_column('evidence', sa.Column('height', sa.Integer(), nullable=True))
    op.add_column('evidence', sa.Column('phash', sa.BigInteger(), nullable=True))
    op.add_column('evidence', sa.Column('redaction_published_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('evidence', sa.Column('redaction_published_by', sa.Uuid(), nullable=True))
    op.create_index(op.f('ix_evidence_phash'), 'evidence', ['phash'], unique=False)
    op.create_foreign_key(op.f('fk_evidence_redaction_published_by_users'), 'evidence', 'users', ['redaction_published_by'], ['id'])

    op.create_check_constraint(
        op.f("ck_evidence_processing_status"),
        "evidence",
        "processing_status IN ('pending', 'done', 'skipped', 'failed')",
    )
    op.execute("""
        CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
        FOR EACH ROW EXECUTE FUNCTION tl_forbid_delete()
    """)
    op.execute("""
        CREATE FUNCTION tl_forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION '% rows cannot be changed', TG_TABLE_NAME
            USING ERRCODE = 'restrict_violation';
        END $$
    """)
    op.execute("""
        CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
        FOR EACH ROW EXECUTE FUNCTION tl_forbid_update()
    """)


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS tl_forbid_update() CASCADE")
    op.drop_constraint(op.f("ck_evidence_processing_status"), "evidence", type_="check")
    op.drop_constraint(op.f('fk_evidence_redaction_published_by_users'), 'evidence', type_='foreignkey')
    op.drop_index(op.f('ix_evidence_phash'), table_name='evidence')
    op.drop_column('evidence', 'redaction_published_by')
    op.drop_column('evidence', 'redaction_published_at')
    op.drop_column('evidence', 'phash')
    op.drop_column('evidence', 'height')
    op.drop_column('evidence', 'width')
    op.drop_column('evidence', 'processed_at')
    op.drop_column('evidence', 'processing_status')
    op.drop_index(op.f('ix_redactions_evidence_id'), table_name='redactions')
    op.drop_table('redactions')
    op.drop_index('ix_audit_log_target', table_name='audit_log')
    op.drop_index(op.f('ix_audit_log_actor_id'), table_name='audit_log')
    op.drop_table('audit_log')
