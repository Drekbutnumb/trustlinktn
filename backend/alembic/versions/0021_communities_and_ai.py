from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0021'
down_revision: Union[str, Sequence[str], None] = '0020'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('ai_cache',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('task', sa.String(length=32), nullable=False),
    sa.Column('provider', sa.String(length=24), nullable=False),
    sa.Column('model', sa.String(length=64), nullable=False),
    sa.Column('prompt_version', sa.String(length=16), nullable=False),
    sa.Column('response', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('hits', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('last_hit_at', sa.DateTime(timezone=True), nullable=True),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_ai_cache'))
    )
    op.create_table('ai_predictions',
    sa.Column('task', sa.String(length=32), nullable=False),
    sa.Column('source', sa.String(length=8), nullable=False),
    sa.Column('model', sa.String(length=64), nullable=False),
    sa.Column('target_type', sa.String(length=24), nullable=True),
    sa.Column('target_id', sa.Uuid(), nullable=True),
    sa.Column('output', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('confidence', sa.Float(), nullable=True),
    sa.Column('latency_ms', sa.Integer(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("source IN ('internal', 'external', 'rules')", name=op.f('ck_ai_predictions_source')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ai_predictions'))
    )
    op.create_index('ix_ai_predictions_target', 'ai_predictions', ['target_type', 'target_id'], unique=False)
    op.create_index('ix_ai_predictions_task_created', 'ai_predictions', ['task', 'created_at'], unique=False)
    op.create_table('content_report_reasons',
    sa.Column('code', sa.String(length=24), nullable=False),
    sa.Column('label', sa.Text(), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_content_report_reasons'))
    )
    op.create_table('post_kinds',
    sa.Column('code', sa.String(length=24), nullable=False),
    sa.Column('label', sa.Text(), nullable=False),
    sa.Column('store_only', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_post_kinds'))
    )
    op.create_table('reaction_kinds',
    sa.Column('code', sa.String(length=16), nullable=False),
    sa.Column('label', sa.Text(), nullable=False),
    sa.Column('weight', sa.Float(), server_default=sa.text('1.0'), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_reaction_kinds'))
    )
    op.create_table('ai_feedback',
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('signal', sa.String(length=32), nullable=False),
    sa.Column('target_type', sa.String(length=24), nullable=True),
    sa.Column('target_id', sa.Uuid(), nullable=True),
    sa.Column('detail', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_ai_feedback_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ai_feedback'))
    )
    op.create_index('ix_ai_feedback_signal', 'ai_feedback', ['signal', 'created_at'], unique=False)
    op.create_index(op.f('ix_ai_feedback_user_id'), 'ai_feedback', ['user_id'], unique=False)
    op.create_table('ai_models',
    sa.Column('name', sa.String(length=48), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('samples', sa.Integer(), nullable=False),
    sa.Column('metrics', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('storage_key', sa.String(length=256), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('trained_by', sa.Uuid(), nullable=True),
    sa.Column('notes', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['trained_by'], ['users.id'], name=op.f('fk_ai_models_trained_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ai_models')),
    sa.UniqueConstraint('name', 'version', name=op.f('uq_ai_models_name_version'))
    )
    op.create_index('uq_ai_models_active', 'ai_models', ['name'], unique=True, postgresql_where=sa.text('active'))
    op.create_table('assistant_messages',
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('conversation_id', sa.Uuid(), nullable=False),
    sa.Column('role', sa.String(length=16), nullable=False),
    sa.Column('content', sa.Text(), nullable=False),
    sa.Column('meta', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("role IN ('user', 'assistant')", name=op.f('ck_assistant_messages_role')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_assistant_messages_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_assistant_messages'))
    )
    op.create_index('ix_assistant_messages_conv', 'assistant_messages', ['conversation_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_assistant_messages_user_id'), 'assistant_messages', ['user_id'], unique=False)
    op.create_table('communities',
    sa.Column('slug', sa.String(length=48), nullable=False),
    sa.Column('name', sa.String(length=80), nullable=False),
    sa.Column('description', sa.Text(), server_default='', nullable=False),
    sa.Column('category', sa.String(length=32), nullable=True),
    sa.Column('icon', sa.String(length=32), nullable=True),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('member_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('post_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('archived_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_communities_created_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_communities')),
    sa.UniqueConstraint('slug', name=op.f('uq_communities_slug'))
    )
    op.create_table('content_reports',
    sa.Column('reporter_user_id', sa.Uuid(), nullable=True),
    sa.Column('target_type', sa.String(length=8), nullable=False),
    sa.Column('target_id', sa.Uuid(), nullable=False),
    sa.Column('reason_code', sa.String(length=24), nullable=False),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('source', sa.String(length=8), server_default='user', nullable=False),
    sa.Column('status', sa.String(length=16), server_default='open', nullable=False),
    sa.Column('decided_by', sa.Uuid(), nullable=True),
    sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('decision_note', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('open', 'actioned', 'dismissed')", name=op.f('ck_content_reports_status')),
    sa.CheckConstraint("target_type IN ('post', 'comment')", name=op.f('ck_content_reports_target_type')),
    sa.ForeignKeyConstraint(['decided_by'], ['users.id'], name=op.f('fk_content_reports_decided_by_users')),
    sa.ForeignKeyConstraint(['reason_code'], ['content_report_reasons.code'], name=op.f('fk_content_reports_reason_code_content_report_reasons')),
    sa.ForeignKeyConstraint(['reporter_user_id'], ['users.id'], name=op.f('fk_content_reports_reporter_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_content_reports')),
    sa.UniqueConstraint('reporter_user_id', 'target_type', 'target_id', name=op.f('uq_content_reports_reporter_user_id_target_type_target_id'))
    )
    op.create_index('ix_content_reports_open', 'content_reports', ['created_at'], unique=False, postgresql_where=sa.text("status = 'open'"))
    op.create_index(op.f('ix_content_reports_target_id'), 'content_reports', ['target_id'], unique=False)
    op.create_table('derja_terms',
    sa.Column('term', sa.String(length=64), nullable=False),
    sa.Column('normalized', sa.String(length=64), nullable=False),
    sa.Column('meaning', sa.Text(), nullable=True),
    sa.Column('category', sa.String(length=32), nullable=True),
    sa.Column('added_by', sa.Uuid(), nullable=True),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['added_by'], ['users.id'], name=op.f('fk_derja_terms_added_by_users')),
    sa.PrimaryKeyConstraint('term', name=op.f('pk_derja_terms'))
    )
    op.create_table('reactions',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('target_type', sa.String(length=8), nullable=False),
    sa.Column('target_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('counted', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('device_key_hash', sa.LargeBinary(length=32), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("target_type IN ('post', 'comment')", name=op.f('ck_reactions_target_type')),
    sa.ForeignKeyConstraint(['kind'], ['reaction_kinds.code'], name=op.f('fk_reactions_kind_reaction_kinds')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_reactions_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_reactions')),
    sa.UniqueConstraint('user_id', 'target_type', 'target_id', 'kind', name=op.f('uq_reactions_user_id_target_type_target_id_kind'))
    )
    op.create_index('ix_reactions_target', 'reactions', ['target_type', 'target_id'], unique=False)
    op.create_index(op.f('ix_reactions_user_id'), 'reactions', ['user_id'], unique=False)
    op.create_table('store_follows',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('profile_id', sa.Uuid(), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name=op.f('fk_store_follows_profile_id_profiles')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_store_follows_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_store_follows')),
    sa.UniqueConstraint('user_id', 'profile_id', name=op.f('uq_store_follows_user_id_profile_id'))
    )
    op.create_index(op.f('ix_store_follows_profile_id'), 'store_follows', ['profile_id'], unique=False)
    op.create_index(op.f('ix_store_follows_user_id'), 'store_follows', ['user_id'], unique=False)
    op.create_table('watcher_alerts',
    sa.Column('kind', sa.String(length=48), nullable=False),
    sa.Column('severity', sa.String(length=16), server_default='info', nullable=False),
    sa.Column('subject_type', sa.String(length=24), nullable=True),
    sa.Column('subject_id', sa.Uuid(), nullable=True),
    sa.Column('dedup_key', sa.String(length=128), nullable=False),
    sa.Column('detail', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('resolved_by', sa.Uuid(), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("severity IN ('info', 'attention')", name=op.f('ck_watcher_alerts_severity')),
    sa.ForeignKeyConstraint(['resolved_by'], ['users.id'], name=op.f('fk_watcher_alerts_resolved_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_watcher_alerts'))
    )
    op.create_index(op.f('ix_watcher_alerts_dedup_key'), 'watcher_alerts', ['dedup_key'], unique=False)
    op.create_index('ix_watcher_alerts_open', 'watcher_alerts', ['created_at'], unique=False, postgresql_where=sa.text('resolved_at IS NULL'))
    op.create_table('community_follows',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('community_id', sa.Uuid(), nullable=False),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['community_id'], ['communities.id'], name=op.f('fk_community_follows_community_id_communities')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_community_follows_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_community_follows')),
    sa.UniqueConstraint('user_id', 'community_id', name=op.f('uq_community_follows_user_id_community_id'))
    )
    op.create_index(op.f('ix_community_follows_community_id'), 'community_follows', ['community_id'], unique=False)
    op.create_index(op.f('ix_community_follows_user_id'), 'community_follows', ['user_id'], unique=False)
    op.create_table('posts',
    sa.Column('community_id', sa.Uuid(), nullable=False),
    sa.Column('author_user_id', sa.Uuid(), nullable=False),
    sa.Column('store_profile_id', sa.Uuid(), nullable=True),
    sa.Column('kind', sa.String(length=24), nullable=False),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('body', sa.Text(), server_default='', nullable=False),
    sa.Column('price', sa.Numeric(precision=12, scale=3), nullable=True),
    sa.Column('currency', sa.String(length=3), server_default='TND', nullable=False),
    sa.Column('language', sa.String(length=8), nullable=True),
    sa.Column('mentions', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('status', sa.String(length=16), server_default='visible', nullable=False),
    sa.Column('edited_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_by', sa.Uuid(), nullable=True),
    sa.Column('removal_reason', sa.Text(), nullable=True),
    sa.Column('accepted_comment_id', sa.Uuid(), nullable=True),
    sa.Column('comment_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('upvote_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('helpful_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('save_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('share_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('view_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('score', sa.Float(), server_default=sa.text('0'), nullable=False),
    sa.Column('hot_score', sa.Float(), server_default=sa.text('0'), nullable=False),
    sa.Column('last_activity_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('ai_facts', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('visible', 'hidden', 'removed')", name=op.f('ck_posts_status')),
    sa.CheckConstraint('price IS NULL OR price >= 0', name=op.f('ck_posts_price')),
    sa.ForeignKeyConstraint(['author_user_id'], ['users.id'], name=op.f('fk_posts_author_user_id_users')),
    sa.ForeignKeyConstraint(['community_id'], ['communities.id'], name=op.f('fk_posts_community_id_communities')),
    sa.ForeignKeyConstraint(['kind'], ['post_kinds.code'], name=op.f('fk_posts_kind_post_kinds')),
    sa.ForeignKeyConstraint(['removed_by'], ['users.id'], name=op.f('fk_posts_removed_by_users')),
    sa.ForeignKeyConstraint(['store_profile_id'], ['profiles.id'], name=op.f('fk_posts_store_profile_id_profiles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_posts'))
    )
    op.create_index(op.f('ix_posts_author_user_id'), 'posts', ['author_user_id'], unique=False)
    op.create_index('ix_posts_community_created', 'posts', ['community_id', 'created_at'], unique=False)
    op.create_index('ix_posts_hot', 'posts', ['hot_score'], unique=False)
    op.create_index('ix_posts_store', 'posts', ['store_profile_id', 'created_at'], unique=False)
    op.create_table('comments',
    sa.Column('post_id', sa.Uuid(), nullable=False),
    sa.Column('parent_id', sa.Uuid(), nullable=True),
    sa.Column('depth', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('author_user_id', sa.Uuid(), nullable=False),
    sa.Column('store_profile_id', sa.Uuid(), nullable=True),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='visible', nullable=False),
    sa.Column('edited_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_by', sa.Uuid(), nullable=True),
    sa.Column('removal_reason', sa.Text(), nullable=True),
    sa.Column('reply_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('upvote_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('helpful_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('score', sa.Float(), server_default=sa.text('0'), nullable=False),
    sa.Column('ai_facts', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('visible', 'hidden', 'removed')", name=op.f('ck_comments_status')),
    sa.CheckConstraint('depth BETWEEN 0 AND 8', name=op.f('ck_comments_depth')),
    sa.ForeignKeyConstraint(['author_user_id'], ['users.id'], name=op.f('fk_comments_author_user_id_users')),
    sa.ForeignKeyConstraint(['parent_id'], ['comments.id'], name=op.f('fk_comments_parent_id_comments')),
    sa.ForeignKeyConstraint(['post_id'], ['posts.id'], name=op.f('fk_comments_post_id_posts')),
    sa.ForeignKeyConstraint(['removed_by'], ['users.id'], name=op.f('fk_comments_removed_by_users')),
    sa.ForeignKeyConstraint(['store_profile_id'], ['profiles.id'], name=op.f('fk_comments_store_profile_id_profiles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_comments'))
    )
    op.create_index(op.f('ix_comments_author_user_id'), 'comments', ['author_user_id'], unique=False)
    op.create_index(op.f('ix_comments_parent_id'), 'comments', ['parent_id'], unique=False)
    op.create_index('ix_comments_post_created', 'comments', ['post_id', 'created_at'], unique=False)
    op.create_table('post_views',
    sa.Column('post_id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['post_id'], ['posts.id'], name=op.f('fk_post_views_post_id_posts')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_post_views_user_id_users')),
    sa.PrimaryKeyConstraint('post_id', 'user_id', name=op.f('pk_post_views'))
    )
    op.create_table('media',
    sa.Column('uploader_user_id', sa.Uuid(), nullable=False),
    sa.Column('post_id', sa.Uuid(), nullable=True),
    sa.Column('comment_id', sa.Uuid(), nullable=True),
    sa.Column('position', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('storage_key', sa.String(length=256), nullable=False),
    sa.Column('thumb_key', sa.String(length=256), nullable=True),
    sa.Column('mime', sa.String(length=64), nullable=False),
    sa.Column('size_bytes', sa.Integer(), nullable=False),
    sa.Column('width', sa.Integer(), nullable=True),
    sa.Column('height', sa.Integer(), nullable=True),
    sa.Column('sha256', sa.LargeBinary(length=32), nullable=True),
    sa.Column('phash', sa.BigInteger(), nullable=True),
    sa.Column('status', sa.String(length=16), server_default='pending_upload', nullable=False),
    sa.Column('image_id', sa.Uuid(), nullable=True),
    sa.Column('facts', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('pending_upload', 'ready', 'rejected')", name=op.f('ck_media_status')),
    sa.ForeignKeyConstraint(['comment_id'], ['comments.id'], name=op.f('fk_media_comment_id_comments')),
    sa.ForeignKeyConstraint(['image_id'], ['images.id'], name=op.f('fk_media_image_id_images')),
    sa.ForeignKeyConstraint(['post_id'], ['posts.id'], name=op.f('fk_media_post_id_posts')),
    sa.ForeignKeyConstraint(['uploader_user_id'], ['users.id'], name=op.f('fk_media_uploader_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_media'))
    )
    op.create_index('ix_media_comment', 'media', ['comment_id'], unique=False)
    op.create_index('ix_media_post', 'media', ['post_id'], unique=False)
    op.create_index(op.f('ix_media_uploader_user_id'), 'media', ['uploader_user_id'], unique=False)
    op.add_column('claims', sa.Column('fast_tracked_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('claims', sa.Column('ai_confidence', sa.Float(), nullable=True))
    op.add_column('claims', sa.Column('ai_checks', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column('users', sa.Column('preferences', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False))

    op.bulk_insert(
        sa.table("post_kinds", sa.column("code", sa.String), sa.column("label", sa.Text),
                 sa.column("store_only", sa.Boolean)),
        [
            {"code": "discussion", "label": "Discussion", "store_only": False},
            {"code": "question", "label": "Question (e.g. ask before you buy)", "store_only": False},
            {"code": "store_post", "label": "Store post (verified stores)", "store_only": True},
        ],
    )
    op.bulk_insert(
        sa.table("reaction_kinds", sa.column("code", sa.String), sa.column("label", sa.Text),
                 sa.column("weight", sa.Float)),
        [
            {"code": "upvote", "label": "Upvote", "weight": 1.0},
            {"code": "helpful", "label": "Helpful", "weight": 4.0},
            {"code": "save", "label": "Save", "weight": 2.0},
            {"code": "share", "label": "Share", "weight": 2.0},
        ],
    )
    op.bulk_insert(
        sa.table("content_report_reasons", sa.column("code", sa.String), sa.column("label", sa.Text)),
        [
            {"code": "accusation", "label": "Accuses someone (file a claim instead)"},
            {"code": "personal_info", "label": "Shares personal information"},
            {"code": "spam", "label": "Spam or advertising"},
            {"code": "scam_ad", "label": "Suspicious offer"},
            {"code": "offensive", "label": "Offensive or hateful"},
            {"code": "other", "label": "Other"},
        ],
    )


def downgrade() -> None:
    op.drop_column('users', 'preferences')
    op.drop_column('claims', 'ai_checks')
    op.drop_column('claims', 'ai_confidence')
    op.drop_column('claims', 'fast_tracked_at')
    op.drop_index(op.f('ix_media_uploader_user_id'), table_name='media')
    op.drop_index('ix_media_post', table_name='media')
    op.drop_index('ix_media_comment', table_name='media')
    op.drop_table('media')
    op.drop_table('post_views')
    op.drop_index('ix_comments_post_created', table_name='comments')
    op.drop_index(op.f('ix_comments_parent_id'), table_name='comments')
    op.drop_index(op.f('ix_comments_author_user_id'), table_name='comments')
    op.drop_table('comments')
    op.drop_index('ix_posts_store', table_name='posts')
    op.drop_index('ix_posts_hot', table_name='posts')
    op.drop_index('ix_posts_community_created', table_name='posts')
    op.drop_index(op.f('ix_posts_author_user_id'), table_name='posts')
    op.drop_table('posts')
    op.drop_index(op.f('ix_community_follows_user_id'), table_name='community_follows')
    op.drop_index(op.f('ix_community_follows_community_id'), table_name='community_follows')
    op.drop_table('community_follows')
    op.drop_index('ix_watcher_alerts_open', table_name='watcher_alerts', postgresql_where=sa.text('resolved_at IS NULL'))
    op.drop_index(op.f('ix_watcher_alerts_dedup_key'), table_name='watcher_alerts')
    op.drop_table('watcher_alerts')
    op.drop_index(op.f('ix_store_follows_user_id'), table_name='store_follows')
    op.drop_index(op.f('ix_store_follows_profile_id'), table_name='store_follows')
    op.drop_table('store_follows')
    op.drop_index(op.f('ix_reactions_user_id'), table_name='reactions')
    op.drop_index('ix_reactions_target', table_name='reactions')
    op.drop_table('reactions')
    op.drop_table('derja_terms')
    op.drop_index(op.f('ix_content_reports_target_id'), table_name='content_reports')
    op.drop_index('ix_content_reports_open', table_name='content_reports', postgresql_where=sa.text("status = 'open'"))
    op.drop_table('content_reports')
    op.drop_table('communities')
    op.drop_index(op.f('ix_assistant_messages_user_id'), table_name='assistant_messages')
    op.drop_index('ix_assistant_messages_conv', table_name='assistant_messages')
    op.drop_table('assistant_messages')
    op.drop_index('uq_ai_models_active', table_name='ai_models', postgresql_where=sa.text('active'))
    op.drop_table('ai_models')
    op.drop_index(op.f('ix_ai_feedback_user_id'), table_name='ai_feedback')
    op.drop_index('ix_ai_feedback_signal', table_name='ai_feedback')
    op.drop_table('ai_feedback')
    op.drop_table('reaction_kinds')
    op.drop_table('post_kinds')
    op.drop_table('content_report_reasons')
    op.drop_index('ix_ai_predictions_task_created', table_name='ai_predictions')
    op.drop_index('ix_ai_predictions_target', table_name='ai_predictions')
    op.drop_table('ai_predictions')
    op.drop_table('ai_cache')
