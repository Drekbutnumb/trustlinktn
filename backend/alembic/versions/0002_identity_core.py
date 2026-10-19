from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0002'
down_revision: Union[str, Sequence[str], None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('clusters',
    sa.Column('status', sa.String(length=16), server_default='active', nullable=False),
    sa.Column('merged_into_id', sa.Uuid(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('active', 'merged')", name=op.f('ck_clusters_status')),
    sa.ForeignKeyConstraint(['merged_into_id'], ['clusters.id'], name=op.f('fk_clusters_merged_into_id_clusters')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_clusters'))
    )
    op.create_table('edge_reasons',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('auto_cluster', sa.Boolean(), nullable=False),
    sa.Column('default_weight', sa.Float(), server_default=sa.text('1.0'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_edge_reasons'))
    )
    op.create_table('identifier_types',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_identifier_types'))
    )
    op.create_table('platforms',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('name', sa.String(length=64), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_platforms'))
    )
    op.create_table('cluster_actions',
    sa.Column('action', sa.String(length=16), nullable=False),
    sa.Column('cluster_id', sa.Uuid(), nullable=False),
    sa.Column('actor_id', sa.Uuid(), nullable=True),
    sa.Column('reason', sa.Text(), nullable=False),
    sa.Column('before', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('after', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("action IN ('merge', 'split')", name=op.f('ck_cluster_actions_action')),
    sa.ForeignKeyConstraint(['cluster_id'], ['clusters.id'], name=op.f('fk_cluster_actions_cluster_id_clusters')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_cluster_actions'))
    )
    op.create_table('identifiers',
    sa.Column('type_code', sa.String(length=32), nullable=False),
    sa.Column('value_hmac', sa.LargeBinary(length=32), nullable=False),
    sa.Column('hmac_key_version', sa.SmallInteger(), nullable=False),
    sa.Column('value_encrypted', sa.LargeBinary(), nullable=False),
    sa.Column('display_hint', sa.String(length=128), nullable=False),
    sa.Column('first_source', sa.String(length=32), nullable=False),
    sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['type_code'], ['identifier_types.code'], name=op.f('fk_identifiers_type_code_identifier_types')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_identifiers')),
    sa.UniqueConstraint('type_code', 'value_hmac', name=op.f('uq_identifiers_type_code_value_hmac'))
    )
    op.create_table('identifier_edges',
    sa.Column('identifier_a_id', sa.Uuid(), nullable=False),
    sa.Column('identifier_b_id', sa.Uuid(), nullable=False),
    sa.Column('reason_code', sa.String(length=32), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('weight', sa.Float(), nullable=False),
    sa.Column('source_type', sa.String(length=32), nullable=True),
    sa.Column('source_id', sa.String(length=64), nullable=True),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_by', sa.Uuid(), nullable=True),
    sa.Column('removed_reason', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('active', 'suggested', 'removed')", name=op.f('ck_identifier_edges_status')),
    sa.CheckConstraint('identifier_a_id < identifier_b_id', name=op.f('ck_identifier_edges_ordered_pair')),
    sa.ForeignKeyConstraint(['identifier_a_id'], ['identifiers.id'], name=op.f('fk_identifier_edges_identifier_a_id_identifiers')),
    sa.ForeignKeyConstraint(['identifier_b_id'], ['identifiers.id'], name=op.f('fk_identifier_edges_identifier_b_id_identifiers')),
    sa.ForeignKeyConstraint(['reason_code'], ['edge_reasons.code'], name=op.f('fk_identifier_edges_reason_code_edge_reasons')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_identifier_edges'))
    )
    op.create_index('ix_identifier_edges_b', 'identifier_edges', ['identifier_b_id'], unique=False)
    op.create_index('uq_identifier_edges_live', 'identifier_edges', ['identifier_a_id', 'identifier_b_id', 'reason_code'], unique=True, postgresql_where=sa.text("status <> 'removed'"))
    op.create_table('identifier_links',
    sa.Column('identifier_id', sa.Uuid(), nullable=False),
    sa.Column('cluster_id', sa.Uuid(), nullable=False),
    sa.Column('source', sa.String(length=32), nullable=False),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['cluster_id'], ['clusters.id'], name=op.f('fk_identifier_links_cluster_id_clusters')),
    sa.ForeignKeyConstraint(['identifier_id'], ['identifiers.id'], name=op.f('fk_identifier_links_identifier_id_identifiers')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_identifier_links'))
    )
    op.create_index('ix_identifier_links_cluster_active', 'identifier_links', ['cluster_id'], unique=False, postgresql_where=sa.text('removed_at IS NULL'))
    op.create_index('uq_identifier_links_active', 'identifier_links', ['identifier_id'], unique=True, postgresql_where=sa.text('removed_at IS NULL'))
    op.create_table('identifier_periods',
    sa.Column('identifier_id', sa.Uuid(), nullable=False),
    sa.Column('period_start', sa.DateTime(timezone=True), nullable=False),
    sa.Column('period_end', sa.DateTime(timezone=True), nullable=True),
    sa.Column('reason', sa.String(length=32), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['identifier_id'], ['identifiers.id'], name=op.f('fk_identifier_periods_identifier_id_identifiers')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_identifier_periods'))
    )
    op.create_index(op.f('ix_identifier_periods_identifier_id'), 'identifier_periods', ['identifier_id'], unique=False)
    op.create_table('profiles',
    sa.Column('platform_code', sa.String(length=32), nullable=False),
    sa.Column('platform_internal_id', sa.String(length=64), nullable=True),
    sa.Column('current_handle', sa.String(length=128), nullable=True),
    sa.Column('url', sa.Text(), nullable=False),
    sa.Column('identifier_id', sa.Uuid(), nullable=False),
    sa.Column('needs_resolution', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('last_checked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['identifier_id'], ['identifiers.id'], name=op.f('fk_profiles_identifier_id_identifiers')),
    sa.ForeignKeyConstraint(['platform_code'], ['platforms.code'], name=op.f('fk_profiles_platform_code_platforms')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_profiles')),
    sa.UniqueConstraint('identifier_id', name=op.f('uq_profiles_identifier_id'))
    )
    op.create_index('uq_profiles_platform_internal_id', 'profiles', ['platform_code', 'platform_internal_id'], unique=True, postgresql_where=sa.text('platform_internal_id IS NOT NULL'))
    op.create_table('profile_handle_history',
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('handle', sa.String(length=128), nullable=False),
    sa.Column('seen_from', sa.DateTime(timezone=True), nullable=False),
    sa.Column('seen_to', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_profile_handle_history_profile_id_profiles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_profile_handle_history'))
    )
    op.create_index(op.f('ix_profile_handle_history_profile_id'), 'profile_handle_history', ['profile_id'], unique=False)

    op.bulk_insert(
        sa.table("identifier_types", sa.column("code"), sa.column("description"),
                 sa.column("active")),
        [
            {"code": "phone", "description": "Phone number, E.164", "active": True},
            {"code": "profile", "description": "Store/person profile on a platform",
             "active": True},
            {"code": "payment_handle", "description": "Wallet account (D17, Flouci...)",
             "active": True},
            {"code": "name", "description": "Name; similarity suggestions only",
             "active": True},
            {"code": "image_hash", "description": "Perceptual image hash (step 6)",
             "active": False},
            {"code": "rib", "description": "Bank account (dormant: rarely used in Tunisia)",
             "active": False},
        ],
    )
    op.bulk_insert(
        sa.table("platforms", sa.column("code"), sa.column("name")),
        [
            {"code": "facebook", "name": "Facebook"},
            {"code": "instagram", "name": "Instagram"},
            {"code": "tiktok", "name": "TikTok"},
            {"code": "tayara", "name": "Tayara"},
        ],
    )
    op.bulk_insert(
        sa.table("edge_reasons", sa.column("code"), sa.column("description"),
                 sa.column("auto_cluster"), sa.column("default_weight")),
        [
            {"code": "same_claim", "description": "Appear together in one claim's evidence",
             "auto_cluster": True, "default_weight": 1.0},
            {"code": "same_listing", "description": "Appear together on one listing",
             "auto_cluster": True, "default_weight": 1.0},
            {"code": "parcel_label", "description": "Sender on parcel label vs chat number",
             "auto_cluster": True, "default_weight": 1.0},
            {"code": "payment_handle_phone", "description": "Wallet account is this phone",
             "auto_cluster": True, "default_weight": 1.0},
            {"code": "owner_linked", "description": "Same verified owner",
             "auto_cluster": True, "default_weight": 1.0},
            {"code": "moderator_link", "description": "Linked by a moderator",
             "auto_cluster": True, "default_weight": 1.0},
            {"code": "phash_match", "description": "Same image found on both",
             "auto_cluster": False, "default_weight": 0.5},
            {"code": "found_by_agent", "description": "Found together by lookup agent",
             "auto_cluster": False, "default_weight": 0.5},
            {"code": "name_similarity", "description": "Similar names",
             "auto_cluster": False, "default_weight": 0.2},
        ],
    )


def downgrade() -> None:
    op.drop_index(op.f('ix_profile_handle_history_profile_id'), table_name='profile_handle_history')
    op.drop_table('profile_handle_history')
    op.drop_index('uq_profiles_platform_internal_id', table_name='profiles', postgresql_where=sa.text('platform_internal_id IS NOT NULL'))
    op.drop_table('profiles')
    op.drop_index(op.f('ix_identifier_periods_identifier_id'), table_name='identifier_periods')
    op.drop_table('identifier_periods')
    op.drop_index('uq_identifier_links_active', table_name='identifier_links', postgresql_where=sa.text('removed_at IS NULL'))
    op.drop_index('ix_identifier_links_cluster_active', table_name='identifier_links', postgresql_where=sa.text('removed_at IS NULL'))
    op.drop_table('identifier_links')
    op.drop_index('uq_identifier_edges_live', table_name='identifier_edges', postgresql_where=sa.text("status <> 'removed'"))
    op.drop_index('ix_identifier_edges_b', table_name='identifier_edges')
    op.drop_table('identifier_edges')
    op.drop_table('identifiers')
    op.drop_table('cluster_actions')
    op.drop_table('platforms')
    op.drop_table('identifier_types')
    op.drop_table('edge_reasons')
    op.drop_table('clusters')
