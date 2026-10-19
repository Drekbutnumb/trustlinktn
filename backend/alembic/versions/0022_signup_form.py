from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0022'
down_revision: Union[str, Sequence[str], None] = '0021'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('email_tokens',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('email_hmac', sa.LargeBinary(length=32), nullable=False),
    sa.Column('token_hash', sa.LargeBinary(length=32), nullable=False),
    sa.Column('purpose', sa.String(length=16), server_default='verify_email', nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('consumed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("purpose IN ('verify_email')", name=op.f('ck_email_tokens_purpose')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_email_tokens_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_email_tokens')),
    sa.UniqueConstraint('token_hash', name=op.f('uq_email_tokens_token_hash'))
    )
    op.create_index('ix_email_tokens_user', 'email_tokens', ['user_id', 'created_at'], unique=False)
    op.create_table('store_business_phones',
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('identifier_id', sa.Uuid(), nullable=False),
    sa.Column('added_by', sa.Uuid(), nullable=False),
    sa.Column('verified_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_reason', sa.String(length=32), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['added_by'], ['users.id'], name=op.f('fk_store_business_phones_added_by_users')),
    sa.ForeignKeyConstraint(['identifier_id'], ['identifiers.id'], name=op.f('fk_store_business_phones_identifier_id_identifiers')),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_store_business_phones_profile_id_profiles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_store_business_phones'))
    )
    op.create_index('uq_store_business_phones_active', 'store_business_phones', ['profile_id'], unique=True, postgresql_where=sa.text('removed_at IS NULL'))
    op.add_column('users', sa.Column('full_name_encrypted', sa.LargeBinary(), nullable=True))
    op.add_column('users', sa.Column('nickname', sa.String(length=20), nullable=True))
    op.add_column('users', sa.Column('email_hmac', sa.LargeBinary(length=32), nullable=True))
    op.add_column('users', sa.Column('email_encrypted', sa.LargeBinary(), nullable=True))
    op.add_column('users', sa.Column('email_verified_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('password_hash', sa.String(length=255), nullable=True))
    op.add_column('users', sa.Column('password_changed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('account_type', sa.String(length=8), nullable=True))
    op.create_index('uq_users_email_hmac', 'users', ['email_hmac'], unique=True, postgresql_where=sa.text('email_hmac IS NOT NULL'))
    op.create_index('uq_users_nickname', 'users', ['nickname'], unique=True, postgresql_where=sa.text('nickname IS NOT NULL'))
    op.create_check_constraint(
        op.f('ck_users_nickname_format'), 'users', "nickname ~ '^[a-z0-9._]{3,20}$'"
    )
    op.create_check_constraint(
        op.f('ck_users_account_type'), 'users', "account_type IN ('buyer', 'store')"
    )
    op.bulk_insert(
        sa.table('edge_reasons', sa.column('code', sa.String), sa.column('description', sa.Text),
                 sa.column('auto_cluster', sa.Boolean)),
        [{"code": "business_phone",
          "description": "Number the verified store owner publishes for the store (SMS-confirmed)",
          "auto_cluster": True}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM identifier_edges WHERE reason_code = 'business_phone'")
    op.execute("DELETE FROM edge_reasons WHERE code = 'business_phone'")
    op.drop_constraint(op.f('ck_users_account_type'), 'users', type_='check')
    op.drop_constraint(op.f('ck_users_nickname_format'), 'users', type_='check')
    op.drop_index('uq_users_nickname', table_name='users', postgresql_where=sa.text('nickname IS NOT NULL'))
    op.drop_index('uq_users_email_hmac', table_name='users', postgresql_where=sa.text('email_hmac IS NOT NULL'))
    op.drop_column('users', 'account_type')
    op.drop_column('users', 'password_changed_at')
    op.drop_column('users', 'password_hash')
    op.drop_column('users', 'email_verified_at')
    op.drop_column('users', 'email_encrypted')
    op.drop_column('users', 'email_hmac')
    op.drop_column('users', 'nickname')
    op.drop_column('users', 'full_name_encrypted')
    op.drop_index('uq_store_business_phones_active', table_name='store_business_phones', postgresql_where=sa.text('removed_at IS NULL'))
    op.drop_table('store_business_phones')
    op.drop_index('ix_email_tokens_user', table_name='email_tokens')
    op.drop_table('email_tokens')
