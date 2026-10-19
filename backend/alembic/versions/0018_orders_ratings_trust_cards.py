from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0018'
down_revision: Union[str, Sequence[str], None] = '0017'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('orders',
    sa.Column('reference', sa.String(length=16), nullable=False),
    sa.Column('store_profile_id', sa.Uuid(), nullable=False),
    sa.Column('seller_user_id', sa.Uuid(), nullable=False),
    sa.Column('buyer_identifier_id', sa.Uuid(), nullable=False),
    sa.Column('items', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('total', sa.Numeric(precision=12, scale=3), nullable=False),
    sa.Column('currency', sa.String(length=3), server_default='TND', nullable=False),
    sa.Column('payment_method', sa.String(length=16), server_default='cod', nullable=False),
    sa.Column('delivery_company', sa.String(length=64), nullable=True),
    sa.Column('tracking_number', sa.String(length=64), nullable=True),
    sa.Column('city', sa.String(length=64), nullable=True),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('status', sa.String(length=24), server_default='pending_confirmation', nullable=False),
    sa.Column('confirm_token', sa.String(length=32), nullable=False),
    sa.Column('buyer_user_id', sa.Uuid(), nullable=True),
    sa.Column('buyer_confirmed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('delivered_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('receipt_number', sa.String(length=24), nullable=True),
    sa.Column('receipt_key', sa.String(length=256), nullable=True),
    sa.Column('receipt_issued_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("payment_method IN ('cod', 'd17', 'flouci', 'transfer', 'mandat', 'other')", name=op.f('ck_orders_payment_method')),
    sa.CheckConstraint("status IN ('pending_confirmation', 'confirmed', 'shipped', 'delivered', 'refused', 'returned', 'cancelled')", name=op.f('ck_orders_status')),
    sa.CheckConstraint('total >= 0', name=op.f('ck_orders_total')),
    sa.ForeignKeyConstraint(['buyer_identifier_id'], ['identifiers.id'], name=op.f('fk_orders_buyer_identifier_id_identifiers')),
    sa.ForeignKeyConstraint(['buyer_user_id'], ['users.id'], name=op.f('fk_orders_buyer_user_id_users')),
    sa.ForeignKeyConstraint(['seller_user_id'], ['users.id'], name=op.f('fk_orders_seller_user_id_users')),
    sa.ForeignKeyConstraint(['store_profile_id'], ['profiles.id'], name=op.f('fk_orders_store_profile_id_profiles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_orders')),
    sa.UniqueConstraint('confirm_token', name=op.f('uq_orders_confirm_token')),
    sa.UniqueConstraint('receipt_number', name=op.f('uq_orders_receipt_number')),
    sa.UniqueConstraint('reference', name=op.f('uq_orders_reference'))
    )
    op.create_index('ix_orders_buyer', 'orders', ['buyer_identifier_id'], unique=False)
    op.create_index('ix_orders_store_created', 'orders', ['store_profile_id', 'created_at'], unique=False)
    op.create_table('trust_cards',
    sa.Column('slug', sa.String(length=16), nullable=False),
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('owner_user_id', sa.Uuid(), nullable=False),
    sa.Column('views', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['owner_user_id'], ['users.id'], name=op.f('fk_trust_cards_owner_user_id_users')),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_trust_cards_profile_id_profiles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_trust_cards')),
    sa.UniqueConstraint('slug', name=op.f('uq_trust_cards_slug'))
    )
    op.create_index(op.f('ix_trust_cards_profile_id'), 'trust_cards', ['profile_id'], unique=False)
    op.create_table('order_events',
    sa.Column('order_id', sa.Uuid(), nullable=False),
    sa.Column('status', sa.String(length=24), nullable=False),
    sa.Column('actor_user_id', sa.Uuid(), nullable=True),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_user_id'], ['users.id'], name=op.f('fk_order_events_actor_user_id_users')),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], name=op.f('fk_order_events_order_id_orders')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_order_events'))
    )
    op.create_index(op.f('ix_order_events_order_id'), 'order_events', ['order_id'], unique=False)
    op.create_table('store_ratings',
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('rater_user_id', sa.Uuid(), nullable=False),
    sa.Column('proof_type', sa.String(length=16), nullable=False),
    sa.Column('order_id', sa.Uuid(), nullable=True),
    sa.Column('proof_evidence_id', sa.Uuid(), nullable=True),
    sa.Column('matches_photos', sa.SmallInteger(), nullable=False),
    sa.Column('delivery_time', sa.SmallInteger(), nullable=False),
    sa.Column('communication', sa.SmallInteger(), nullable=False),
    sa.Column('packaging', sa.SmallInteger(), nullable=False),
    sa.Column('comment', sa.Text(), nullable=True),
    sa.Column('status', sa.String(length=16), server_default='pending', nullable=False),
    sa.Column('reviewed_by', sa.Uuid(), nullable=True),
    sa.Column('store_reply', sa.Text(), nullable=True),
    sa.Column('replied_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("proof_type IN ('order', 'receipt_photo')", name=op.f('ck_store_ratings_proof_type')),
    sa.CheckConstraint("status IN ('pending', 'published', 'rejected')", name=op.f('ck_store_ratings_status')),
    sa.CheckConstraint('communication BETWEEN 1 AND 5', name=op.f('ck_store_ratings_communication')),
    sa.CheckConstraint('delivery_time BETWEEN 1 AND 5', name=op.f('ck_store_ratings_delivery_time')),
    sa.CheckConstraint('matches_photos BETWEEN 1 AND 5', name=op.f('ck_store_ratings_matches_photos')),
    sa.CheckConstraint('packaging BETWEEN 1 AND 5', name=op.f('ck_store_ratings_packaging')),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], name=op.f('fk_store_ratings_order_id_orders')),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_store_ratings_profile_id_profiles')),
    sa.ForeignKeyConstraint(['proof_evidence_id'], ['evidence.id'], name=op.f('fk_store_ratings_proof_evidence_id_evidence')),
    sa.ForeignKeyConstraint(['rater_user_id'], ['users.id'], name=op.f('fk_store_ratings_rater_user_id_users')),
    sa.ForeignKeyConstraint(['reviewed_by'], ['users.id'], name=op.f('fk_store_ratings_reviewed_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_store_ratings')),
    sa.UniqueConstraint('order_id', name=op.f('uq_store_ratings_order_id')),
    sa.UniqueConstraint('proof_evidence_id', name=op.f('uq_store_ratings_proof_evidence_id'))
    )
    op.create_index('ix_store_ratings_profile', 'store_ratings', ['profile_id', 'status'], unique=False)
    op.create_index(op.f('ix_store_ratings_rater_user_id'), 'store_ratings', ['rater_user_id'], unique=False)
    op.add_column('claims', sa.Column('order_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f('fk_claims_order_id_orders'), 'claims', 'orders', ['order_id'], ['id'])

    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [{"code": "purchase_receipt",
          "description": "Proof of purchase (receipt, invoice, delivery slip) for a rating"}],
    )
    op.execute("""
        CREATE TRIGGER order_events_no_delete BEFORE DELETE ON order_events
        FOR EACH ROW EXECUTE FUNCTION tl_forbid_delete()
    """)
    op.execute("""
        CREATE TRIGGER order_events_no_update BEFORE UPDATE ON order_events
        FOR EACH ROW EXECUTE FUNCTION tl_forbid_update()
    """)


def downgrade() -> None:
    op.execute("DELETE FROM evidence_kinds WHERE code = 'purchase_receipt'")
    op.drop_constraint(op.f('fk_claims_order_id_orders'), 'claims', type_='foreignkey')
    op.drop_column('claims', 'order_id')
    op.drop_index(op.f('ix_store_ratings_rater_user_id'), table_name='store_ratings')
    op.drop_index('ix_store_ratings_profile', table_name='store_ratings')
    op.drop_table('store_ratings')
    op.drop_index(op.f('ix_order_events_order_id'), table_name='order_events')
    op.drop_table('order_events')
    op.drop_index(op.f('ix_trust_cards_profile_id'), table_name='trust_cards')
    op.drop_table('trust_cards')
    op.drop_index('ix_orders_store_created', table_name='orders')
    op.drop_index('ix_orders_buyer', table_name='orders')
    op.drop_table('orders')
