from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0003'
down_revision: Union[str, Sequence[str], None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('otp_challenges',
    sa.Column('phone_hmac', sa.LargeBinary(length=32), nullable=False),
    sa.Column('code_hash', sa.LargeBinary(length=32), nullable=False),
    sa.Column('purpose', sa.String(length=16), nullable=False),
    sa.Column('attempts', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('max_attempts', sa.SmallInteger(), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('consumed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('ip_hash', sa.LargeBinary(length=32), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_otp_challenges'))
    )
    op.create_index('ix_otp_challenges_phone_created', 'otp_challenges', ['phone_hmac', 'created_at'], unique=False)
    op.create_table('roles',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_roles'))
    )
    op.create_table('users',
    sa.Column('phone_identifier_id', sa.Uuid(), nullable=False),
    sa.Column('role_code', sa.String(length=32), server_default='user', nullable=False),
    sa.Column('status', sa.String(length=16), server_default='active', nullable=False),
    sa.Column('display_name', sa.String(length=64), nullable=True),
    sa.Column('language', sa.String(length=2), server_default='ar', nullable=False),
    sa.Column('last_active_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("language IN ('ar', 'fr', 'en')", name=op.f('ck_users_language')),
    sa.CheckConstraint("status IN ('active', 'suspended', 'deleted')", name=op.f('ck_users_status')),
    sa.ForeignKeyConstraint(['phone_identifier_id'], ['identifiers.id'], name=op.f('fk_users_phone_identifier_id_identifiers')),
    sa.ForeignKeyConstraint(['role_code'], ['roles.code'], name=op.f('fk_users_role_code_roles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users')),
    sa.UniqueConstraint('phone_identifier_id', name=op.f('uq_users_phone_identifier_id'))
    )
    op.create_table('devices',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('device_key_hash', sa.LargeBinary(length=32), nullable=False),
    sa.Column('platform', sa.String(length=16), server_default='web', nullable=False),
    sa.Column('user_agent', sa.String(length=512), nullable=True),
    sa.Column('ip_hash', sa.LargeBinary(length=32), nullable=True),
    sa.Column('push_token', sa.Text(), nullable=True),
    sa.Column('first_seen', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('last_seen', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.CheckConstraint("platform IN ('web', 'android', 'ios', 'other')", name=op.f('ck_devices_platform')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_devices_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_devices')),
    sa.UniqueConstraint('user_id', 'device_key_hash', name=op.f('uq_devices_user_id_device_key_hash'))
    )
    op.create_index(op.f('ix_devices_user_id'), 'devices', ['user_id'], unique=False)
    op.create_table('sessions',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('device_id', sa.Uuid(), nullable=True),
    sa.Column('family_id', sa.Uuid(), nullable=False),
    sa.Column('refresh_token_hash', sa.LargeBinary(length=32), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('revoked_reason', sa.String(length=32), nullable=True),
    sa.Column('replaced_by_id', sa.Uuid(), nullable=True),
    sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['device_id'], ['devices.id'], name=op.f('fk_sessions_device_id_devices')),
    sa.ForeignKeyConstraint(['replaced_by_id'], ['sessions.id'], name=op.f('fk_sessions_replaced_by_id_sessions')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_sessions_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sessions')),
    sa.UniqueConstraint('refresh_token_hash', name=op.f('uq_sessions_refresh_token_hash'))
    )
    op.create_index(op.f('ix_sessions_family_id'), 'sessions', ['family_id'], unique=False)
    op.create_index(op.f('ix_sessions_user_id'), 'sessions', ['user_id'], unique=False)
    op.create_foreign_key(op.f('fk_cluster_actions_actor_id_users'), 'cluster_actions', 'users', ['actor_id'], ['id'])
    op.create_foreign_key(op.f('fk_identifier_edges_created_by_users'), 'identifier_edges', 'users', ['created_by'], ['id'])
    op.create_foreign_key(op.f('fk_identifier_edges_removed_by_users'), 'identifier_edges', 'users', ['removed_by'], ['id'])
    op.create_foreign_key(op.f('fk_identifier_links_created_by_users'), 'identifier_links', 'users', ['created_by'], ['id'])

    op.bulk_insert(
        sa.table("roles", sa.column("code"), sa.column("description")),
        [
            {"code": "user", "description": "Regular user (buyer and/or seller)"},
            {"code": "moderator", "description": "Reviews claims, evidence, clusters"},
            {"code": "admin", "description": "Full access, manages moderators and settings"},
        ],
    )


def downgrade() -> None:
    op.drop_constraint(op.f('fk_identifier_links_created_by_users'), 'identifier_links', type_='foreignkey')
    op.drop_constraint(op.f('fk_identifier_edges_removed_by_users'), 'identifier_edges', type_='foreignkey')
    op.drop_constraint(op.f('fk_identifier_edges_created_by_users'), 'identifier_edges', type_='foreignkey')
    op.drop_constraint(op.f('fk_cluster_actions_actor_id_users'), 'cluster_actions', type_='foreignkey')
    op.drop_index(op.f('ix_sessions_user_id'), table_name='sessions')
    op.drop_index(op.f('ix_sessions_family_id'), table_name='sessions')
    op.drop_table('sessions')
    op.drop_index(op.f('ix_devices_user_id'), table_name='devices')
    op.drop_table('devices')
    op.drop_table('users')
    op.drop_table('roles')
    op.drop_index('ix_otp_challenges_phone_created', table_name='otp_challenges')
    op.drop_table('otp_challenges')
