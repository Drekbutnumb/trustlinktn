from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0020'
down_revision: Union[str, Sequence[str], None] = '0019'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PAYMENT_METHODS = [
    ("cod", "Cash on delivery"),
    ("d17", "D17 (La Poste)"),
    ("flouci", "Flouci"),
    ("transfer", "Bank transfer"),
    ("mandat", "Postal money order"),
    ("other", "Other"),
]


def upgrade() -> None:
    op.add_column('appeals', sa.Column('decision_at', sa.DateTime(timezone=True), nullable=True))
    op.drop_constraint(op.f('uq_appeals_target_type_target_id_appellant_id'), 'appeals', type_='unique')
    op.create_unique_constraint(
        op.f('uq_appeals_target_type_target_id_appellant_id_decision_at'), 'appeals',
        ['target_type', 'target_id', 'appellant_id', 'decision_at'],
        postgresql_nulls_not_distinct=True,
    )

    op.add_column('claims', sa.Column('more_evidence_note', sa.Text(), nullable=True))
    op.add_column('claims', sa.Column('more_evidence_requested_at', sa.DateTime(timezone=True), nullable=True))

    op.add_column('orders', sa.Column('buyer_received_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('orders', sa.Column('buyer_not_received_at', sa.DateTime(timezone=True), nullable=True))

    op.create_table('payment_methods',
    sa.Column('code', sa.String(length=16), nullable=False),
    sa.Column('label', sa.Text(), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_payment_methods'))
    )
    op.bulk_insert(
        sa.table('payment_methods', sa.column('code', sa.String), sa.column('label', sa.Text)),
        [{"code": c, "label": label} for c, label in PAYMENT_METHODS],
    )
    op.drop_constraint(op.f('ck_orders_payment_method'), 'orders', type_='check')
    op.create_foreign_key(
        op.f('fk_orders_payment_method_payment_methods'), 'orders', 'payment_methods',
        ['payment_method'], ['code'],
    )


def downgrade() -> None:
    op.drop_constraint(op.f('fk_orders_payment_method_payment_methods'), 'orders', type_='foreignkey')
    op.execute(
        "UPDATE orders SET payment_method = 'other' WHERE payment_method NOT IN "
        "('cod', 'd17', 'flouci', 'transfer', 'mandat', 'other')"
    )
    op.create_check_constraint(
        op.f('ck_orders_payment_method'), 'orders',
        "payment_method IN ('cod', 'd17', 'flouci', 'transfer', 'mandat', 'other')",
    )
    op.drop_table('payment_methods')
    op.drop_column('orders', 'buyer_not_received_at')
    op.drop_column('orders', 'buyer_received_at')
    op.drop_column('claims', 'more_evidence_requested_at')
    op.drop_column('claims', 'more_evidence_note')
    op.execute(
        "DELETE FROM appeals a USING appeals b WHERE a.target_type = b.target_type "
        "AND a.target_id = b.target_id AND a.appellant_id = b.appellant_id "
        "AND a.created_at < b.created_at"
    )
    op.drop_constraint(op.f('uq_appeals_target_type_target_id_appellant_id_decision_at'), 'appeals', type_='unique')
    op.create_unique_constraint(
        op.f('uq_appeals_target_type_target_id_appellant_id'), 'appeals',
        ['target_type', 'target_id', 'appellant_id'],
    )
    op.drop_column('appeals', 'decision_at')
