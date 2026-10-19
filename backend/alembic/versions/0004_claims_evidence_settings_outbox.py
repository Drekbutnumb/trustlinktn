from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0004'
down_revision: Union[str, Sequence[str], None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('claim_types',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('direction', sa.String(length=16), nullable=False),
    sa.Column('required_evidence', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('weight', sa.Float(), server_default=sa.text('1.0'), nullable=False),
    sa.Column('response_window_days', sa.SmallInteger(), server_default=sa.text('14'), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.CheckConstraint("direction IN ('buyer_to_seller', 'seller_to_buyer', 'either')", name=op.f('ck_claim_types_direction')),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_claim_types'))
    )
    op.create_table('evidence_kinds',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_evidence_kinds'))
    )
    op.create_table('outbox',
    sa.Column('job_type', sa.String(length=64), nullable=False),
    sa.Column('payload', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('dispatched_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('attempts', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('last_error', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_outbox'))
    )
    op.create_index('ix_outbox_pending', 'outbox', ['created_at'], unique=False, postgresql_where=sa.text('dispatched_at IS NULL'))
    op.create_table('claims',
    sa.Column('claim_type_code', sa.String(length=32), nullable=False),
    sa.Column('direction', sa.String(length=16), nullable=False),
    sa.Column('claimant_user_id', sa.Uuid(), nullable=False),
    sa.Column('target_identifier_id', sa.Uuid(), nullable=False),
    sa.Column('target_cluster_id', sa.Uuid(), nullable=False),
    sa.Column('identifier_period_id', sa.Uuid(), nullable=True),
    sa.Column('platform_code', sa.String(length=32), nullable=True),
    sa.Column('incident_date', sa.Date(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=12, scale=3), nullable=True),
    sa.Column('currency', sa.String(length=3), server_default='TND', nullable=False),
    sa.Column('status', sa.String(length=32), server_default='submitted', nullable=False),
    sa.Column('visibility', sa.String(length=16), server_default='private', nullable=False),
    sa.Column('response_deadline', sa.DateTime(timezone=True), nullable=True),
    sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("direction IN ('buyer_to_seller', 'seller_to_buyer')", name=op.f('ck_claims_direction')),
    sa.CheckConstraint("status IN ('submitted', 'awaiting_response', 'disputed', 'resolved_by_agreement', 'unanswered', 'removed_by_moderation')", name=op.f('ck_claims_status')),
    sa.CheckConstraint("visibility IN ('private', 'pending_public', 'public')", name=op.f('ck_claims_visibility')),
    sa.CheckConstraint('amount IS NULL OR amount >= 0', name=op.f('ck_claims_amount')),
    sa.ForeignKeyConstraint(['claim_type_code'], ['claim_types.code'], name=op.f('fk_claims_claim_type_code_claim_types')),
    sa.ForeignKeyConstraint(['claimant_user_id'], ['users.id'], name=op.f('fk_claims_claimant_user_id_users')),
    sa.ForeignKeyConstraint(['identifier_period_id'], ['identifier_periods.id'], name=op.f('fk_claims_identifier_period_id_identifier_periods')),
    sa.ForeignKeyConstraint(['platform_code'], ['platforms.code'], name=op.f('fk_claims_platform_code_platforms')),
    sa.ForeignKeyConstraint(['target_cluster_id'], ['clusters.id'], name=op.f('fk_claims_target_cluster_id_clusters')),
    sa.ForeignKeyConstraint(['target_identifier_id'], ['identifiers.id'], name=op.f('fk_claims_target_identifier_id_identifiers')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_claims'))
    )
    op.create_index(op.f('ix_claims_claimant_user_id'), 'claims', ['claimant_user_id'], unique=False)
    op.create_index('ix_claims_target_cluster', 'claims', ['target_cluster_id'], unique=False)
    op.create_index('ix_claims_target_identifier', 'claims', ['target_identifier_id'], unique=False)
    op.create_index('uq_claims_active_pair', 'claims', ['claimant_user_id', 'target_identifier_id'], unique=True, postgresql_where=sa.text("status IN ('submitted', 'awaiting_response', 'disputed')"))
    op.create_table('settings',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('description', sa.Text(), nullable=True),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_by', sa.Uuid(), nullable=True),
    sa.ForeignKeyConstraint(['updated_by'], ['users.id'], name=op.f('fk_settings_updated_by_users')),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_settings'))
    )
    op.create_table('claim_entries',
    sa.Column('claim_id', sa.Uuid(), nullable=False),
    sa.Column('author_user_id', sa.Uuid(), nullable=False),
    sa.Column('role', sa.String(length=16), nullable=False),
    sa.Column('entry_type', sa.String(length=24), nullable=False),
    sa.Column('round', sa.SmallInteger(), nullable=False),
    sa.Column('text', sa.Text(), nullable=False),
    sa.Column('language', sa.String(length=8), nullable=True),
    sa.Column('status', sa.String(length=24), server_default='visible', nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("entry_type IN ('opening', 'response', 'rebuttal', 'correction', 'resolution_request', 'moderator_note')", name=op.f('ck_claim_entries_entry_type')),
    sa.CheckConstraint("role IN ('claimant', 'respondent', 'moderator')", name=op.f('ck_claim_entries_role')),
    sa.CheckConstraint("status IN ('visible', 'hidden_by_moderation')", name=op.f('ck_claim_entries_status')),
    sa.CheckConstraint('round BETWEEN 0 AND 20', name=op.f('ck_claim_entries_round')),
    sa.ForeignKeyConstraint(['author_user_id'], ['users.id'], name=op.f('fk_claim_entries_author_user_id_users')),
    sa.ForeignKeyConstraint(['claim_id'], ['claims.id'], name=op.f('fk_claim_entries_claim_id_claims')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_claim_entries'))
    )
    op.create_index(op.f('ix_claim_entries_claim_id'), 'claim_entries', ['claim_id'], unique=False)
    op.create_table('evidence',
    sa.Column('uploader_user_id', sa.Uuid(), nullable=False),
    sa.Column('entry_id', sa.Uuid(), nullable=True),
    sa.Column('kind_code', sa.String(length=32), nullable=False),
    sa.Column('storage_key', sa.String(length=256), nullable=False),
    sa.Column('redacted_key', sa.String(length=256), nullable=True),
    sa.Column('mime', sa.String(length=64), nullable=False),
    sa.Column('size_bytes', sa.BigInteger(), nullable=False),
    sa.Column('sha256', sa.LargeBinary(length=32), nullable=True),
    sa.Column('status', sa.String(length=16), server_default='pending_upload', nullable=False),
    sa.Column('duplicate_of_id', sa.Uuid(), nullable=True),
    sa.Column('strength_level', sa.SmallInteger(), server_default=sa.text('1'), nullable=False),
    sa.Column('captured_in_app', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('exif', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('ocr_text', sa.Text(), nullable=True),
    sa.Column('extracted_fields', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('uploaded_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('pending_upload', 'uploaded', 'rejected')", name=op.f('ck_evidence_status')),
    sa.CheckConstraint('strength_level BETWEEN 1 AND 3', name=op.f('ck_evidence_strength_level')),
    sa.ForeignKeyConstraint(['duplicate_of_id'], ['evidence.id'], name=op.f('fk_evidence_duplicate_of_id_evidence')),
    sa.ForeignKeyConstraint(['entry_id'], ['claim_entries.id'], name=op.f('fk_evidence_entry_id_claim_entries')),
    sa.ForeignKeyConstraint(['kind_code'], ['evidence_kinds.code'], name=op.f('fk_evidence_kind_code_evidence_kinds')),
    sa.ForeignKeyConstraint(['uploader_user_id'], ['users.id'], name=op.f('fk_evidence_uploader_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_evidence')),
    sa.UniqueConstraint('storage_key', name=op.f('uq_evidence_storage_key'))
    )
    op.create_index(op.f('ix_evidence_entry_id'), 'evidence', ['entry_id'], unique=False)
    op.create_index('ix_evidence_sha256', 'evidence', ['sha256'], unique=False)
    op.create_index(op.f('ix_evidence_uploader_user_id'), 'evidence', ['uploader_user_id'], unique=False)

    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [
            {"code": k, "description": d}
            for k, d in [
                ("chat_screenshot", "Chat (WhatsApp, Messenger, Instagram...) incl. order confirmation"),
                ("call_log", "Call log screenshot (called / unreachable)"),
                ("payment_receipt", "Payment proof (D17, Flouci, mandat, transfer)"),
                ("listing_screenshot", "Listing / post / ad as shown by the seller"),
                ("item_photo", "Photo of the item received or returned"),
                ("unboxing_video", "Video opening the parcel"),
                ("packing_video", "Video packing the parcel before shipping"),
                ("tracking_screenshot", "Delivery tracking status"),
                ("delivery_slip", "Delivery slip / bon de livraison"),
                ("parcel_label", "Parcel label (sender, recipient, tracking number)"),
                ("promo_screenshot", "Influencer promotion of the store"),
                ("other", "Anything else that supports the claim"),
            ]
        ],
    )
    claim_types = sa.table(
        "claim_types", sa.column("code"), sa.column("description"), sa.column("direction"),
        sa.column("required_evidence", postgresql.JSONB), sa.column("weight"),
    )
    op.bulk_insert(
        claim_types,
        [
            {"code": "different_product", "direction": "buyer_to_seller", "weight": 1.0,
             "description": "Received a completely different product than listed",
             "required_evidence": [["listing_screenshot"], ["item_photo", "unboxing_video"],
                                   ["chat_screenshot"]]},
            {"code": "wrong_variant", "direction": "buyer_to_seller", "weight": 0.7,
             "description": "Wrong size / color / model than confirmed",
             "required_evidence": [["chat_screenshot"], ["item_photo", "unboxing_video"]]},
            {"code": "preorder_not_delivered", "direction": "buyer_to_seller", "weight": 1.0,
             "description": "Pre-order confirmed, then the seller stopped answering",
             "required_evidence": [["chat_screenshot"]]},
            {"code": "paid_not_received", "direction": "buyer_to_seller", "weight": 1.2,
             "description": "Paid a deposit or in full, nothing arrived",
             "required_evidence": [["payment_receipt"], ["chat_screenshot"]]},
            {"code": "refused_on_delivery", "direction": "seller_to_buyer", "weight": 0.8,
             "description": "Order confirmed, then parcel refused or buyer unreachable",
             "required_evidence": [["chat_screenshot"], ["tracking_screenshot", "delivery_slip"]]},
            {"code": "return_manipulation", "direction": "seller_to_buyer", "weight": 1.0,
             "description": "Returned a different / empty item",
             "required_evidence": [["chat_screenshot"], ["tracking_screenshot", "delivery_slip"],
                                   ["unboxing_video", "item_photo"]]},
            {"code": "fake_listing", "direction": "either", "weight": 0.6,
             "description": "Listing uses photos taken from elsewhere",
             "required_evidence": [["listing_screenshot"]]},
        ],
    )

    op.execute("""
        CREATE FUNCTION tl_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION '% rows cannot be deleted', TG_TABLE_NAME
            USING ERRCODE = 'restrict_violation';
        END $$;
    """)
    for table in ("claims", "claim_entries", "evidence"):
        op.execute(f"""
            CREATE TRIGGER {table}_no_delete BEFORE DELETE ON {table}
            FOR EACH ROW EXECUTE FUNCTION tl_forbid_delete();
        """)

    op.execute("""
        CREATE FUNCTION tl_claims_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF (NEW.claimant_user_id, NEW.claim_type_code, NEW.direction,
              NEW.target_identifier_id, NEW.created_at)
             IS DISTINCT FROM
             (OLD.claimant_user_id, OLD.claim_type_code, OLD.direction,
              OLD.target_identifier_id, OLD.created_at) THEN
            RAISE EXCEPTION 'claim core fields are immutable'
              USING ERRCODE = 'restrict_violation';
          END IF;
          RETURN NEW;
        END $$;
    """)
    op.execute("""
        CREATE TRIGGER claims_guard BEFORE UPDATE ON claims
        FOR EACH ROW EXECUTE FUNCTION tl_claims_guard();
    """)

    op.execute("""
        CREATE FUNCTION tl_claim_entries_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF (NEW.claim_id, NEW.author_user_id, NEW.role, NEW.entry_type, NEW.round,
              NEW.text, NEW.language, NEW.created_at)
             IS DISTINCT FROM
             (OLD.claim_id, OLD.author_user_id, OLD.role, OLD.entry_type, OLD.round,
              OLD.text, OLD.language, OLD.created_at) THEN
            RAISE EXCEPTION 'claim entries are immutable (post a correction instead)'
              USING ERRCODE = 'restrict_violation';
          END IF;
          RETURN NEW;
        END $$;
    """)
    op.execute("""
        CREATE TRIGGER claim_entries_immutable BEFORE UPDATE ON claim_entries
        FOR EACH ROW EXECUTE FUNCTION tl_claim_entries_immutable();
    """)

    op.execute("""
        CREATE FUNCTION tl_evidence_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.entry_id IS NOT NULL AND NEW.entry_id IS DISTINCT FROM OLD.entry_id THEN
            RAISE EXCEPTION 'attached evidence cannot move' USING ERRCODE = 'restrict_violation';
          END IF;
          IF OLD.status <> 'pending_upload' AND
             (NEW.uploader_user_id, NEW.kind_code, NEW.storage_key, NEW.sha256, NEW.size_bytes,
              NEW.mime)
             IS DISTINCT FROM
             (OLD.uploader_user_id, OLD.kind_code, OLD.storage_key, OLD.sha256, OLD.size_bytes,
              OLD.mime) THEN
            RAISE EXCEPTION 'uploaded evidence is immutable' USING ERRCODE = 'restrict_violation';
          END IF;
          RETURN NEW;
        END $$;
    """)
    op.execute("""
        CREATE TRIGGER evidence_guard BEFORE UPDATE ON evidence
        FOR EACH ROW EXECUTE FUNCTION tl_evidence_guard();
    """)

    op.execute("""
        CREATE FUNCTION tl_entry_requires_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.entry_type <> 'moderator_note' AND NOT EXISTS (
               SELECT 1 FROM evidence WHERE entry_id = NEW.id AND status = 'uploaded') THEN
            RAISE EXCEPTION 'every claim entry needs uploaded evidence'
              USING ERRCODE = 'check_violation';
          END IF;
          RETURN NULL;
        END $$;
    """)
    op.execute("""
        CREATE CONSTRAINT TRIGGER claim_entries_need_evidence
        AFTER INSERT ON claim_entries DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION tl_entry_requires_evidence();
    """)


def downgrade() -> None:
    for fn in ("tl_entry_requires_evidence", "tl_evidence_guard", "tl_claim_entries_immutable",
               "tl_claims_guard", "tl_forbid_delete"):
        op.execute(f"DROP FUNCTION IF EXISTS {fn}() CASCADE")
    op.drop_index(op.f('ix_evidence_uploader_user_id'), table_name='evidence')
    op.drop_index('ix_evidence_sha256', table_name='evidence')
    op.drop_index(op.f('ix_evidence_entry_id'), table_name='evidence')
    op.drop_table('evidence')
    op.drop_index(op.f('ix_claim_entries_claim_id'), table_name='claim_entries')
    op.drop_table('claim_entries')
    op.drop_table('settings')
    op.drop_index('uq_claims_active_pair', table_name='claims', postgresql_where=sa.text("status IN ('submitted', 'awaiting_response', 'disputed')"))
    op.drop_index('ix_claims_target_identifier', table_name='claims')
    op.drop_index('ix_claims_target_cluster', table_name='claims')
    op.drop_index(op.f('ix_claims_claimant_user_id'), table_name='claims')
    op.drop_table('claims')
    op.drop_index('ix_outbox_pending', table_name='outbox', postgresql_where=sa.text('dispatched_at IS NULL'))
    op.drop_table('outbox')
    op.drop_table('evidence_kinds')
    op.drop_table('claim_types')
