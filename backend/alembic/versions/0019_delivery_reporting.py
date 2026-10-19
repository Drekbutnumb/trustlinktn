from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0019'
down_revision: Union[str, Sequence[str], None] = '0018'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('carriers',
    sa.Column('code', sa.String(length=32), nullable=False),
    sa.Column('name', sa.String(length=64), nullable=False),
    sa.Column('website', sa.Text(), nullable=True),
    sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_carriers'))
    )
    op.create_table('carrier_representatives',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('carrier_code', sa.String(length=32), nullable=False),
    sa.Column('granted_by', sa.Uuid(), nullable=True),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), server_default=sa.text('uuidv7()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['carrier_code'], ['carriers.code'], name=op.f('fk_carrier_representatives_carrier_code_carriers')),
    sa.ForeignKeyConstraint(['granted_by'], ['users.id'], name=op.f('fk_carrier_representatives_granted_by_users')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_carrier_representatives_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_carrier_representatives'))
    )
    op.create_index(op.f('ix_carrier_representatives_user_id'), 'carrier_representatives', ['user_id'], unique=False)
    op.create_index('uq_carrier_reps_active', 'carrier_representatives', ['user_id', 'carrier_code'], unique=True, postgresql_where=sa.text('revoked_at IS NULL'))
    op.add_column('claim_types', sa.Column('reporter_roles', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column('claims', sa.Column('carrier_code', sa.String(length=32), nullable=True))
    op.add_column('claims', sa.Column('reporter_role', sa.String(length=8), nullable=True))
    op.add_column('claims', sa.Column('related_claim_id', sa.Uuid(), nullable=True))
    op.add_column('claims', sa.Column('timeline', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.create_foreign_key(op.f('fk_claims_carrier_code_carriers'), 'claims', 'carriers', ['carrier_code'], ['code'])
    op.create_foreign_key(op.f('fk_claims_related_claim_id_claims'), 'claims', 'claims', ['related_claim_id'], ['id'])
    op.add_column('orders', sa.Column('carrier_code', sa.String(length=32), nullable=True))
    op.create_foreign_key(op.f('fk_orders_carrier_code_carriers'), 'orders', 'carriers', ['carrier_code'], ['code'])

    def swap_check(table, name, new_sql):
        op.drop_constraint(op.f(name), table, type_="check")
        op.create_check_constraint(op.f(name), table, new_sql)

    swap_check("claim_types", "ck_claim_types_direction",
               "direction IN ('buyer_to_seller', 'seller_to_buyer', 'either', 'to_delivery')")
    swap_check("claim_outcomes", "ck_claim_outcomes_applies_to",
               "applies_to IN ('buyer_to_seller', 'seller_to_buyer', 'either', 'to_delivery')")
    swap_check("claims", "ck_claims_direction",
               "direction IN ('buyer_to_seller', 'seller_to_buyer', 'to_delivery')")
    swap_check("trust_scores", "ck_trust_scores_side", "side IN ('seller', 'buyer', 'delivery')")
    op.drop_index("uq_claims_active_pair", table_name="claims")
    op.create_index(
        "uq_claims_active_pair", "claims", ["claimant_user_id", "target_identifier_id"],
        unique=True,
        postgresql_where=sa.text(
            "status IN ('submitted', 'awaiting_response', 'disputed') "
            "AND (carrier_code IS NULL OR direction <> 'to_delivery')"
        ),
    )
    op.create_check_constraint(op.f("ck_claims_reporter_role"), "claims",
                               "reporter_role IS NULL OR reporter_role IN ('buyer', 'store')")

    op.bulk_insert(
        sa.table("carriers", sa.column("code"), sa.column("name"), sa.column("website")),
        [
            {"code": "intigo", "name": "Intigo", "website": "https://intigo.net"},
            {"code": "first_delivery", "name": "First Delivery",
             "website": "https://www.firstdeliverygroup.com"},
            {"code": "aramex", "name": "Aramex", "website": "https://www.aramex.com/tn"},
            {"code": "jax", "name": "JAX Delivery", "website": "https://www.jax-delivery.com"},
            {"code": "rapid_poste", "name": "Rapid Poste", "website": "https://www.poste.tn"},
        ],
    )
    op.bulk_insert(
        sa.table("identifier_types", sa.column("code"), sa.column("description"),
                 sa.column("active")),
        [{"code": "carrier", "description": "Delivery company", "active": True}],
    )
    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [{"code": "remittance_statement",
          "description": "Carrier's COD payment statement / dashboard (cash paid back or not)"}],
    )
    types = sa.table(
        "claim_types", sa.column("code"), sa.column("description"), sa.column("direction"),
        sa.column("required_evidence", postgresql.JSONB), sa.column("weight"),
        sa.column("reporter_roles", postgresql.JSONB),
    )
    tracking = ["tracking_screenshot", "delivery_slip", "parcel_label"]
    op.bulk_insert(types, [
        {"code": "cod_not_remitted", "weight": 1.2, "reporter_roles": ["store"], "direction": "to_delivery",
         "description": "Cash on delivery collected, not paid back (or paid very late)",
         "required_evidence": [["remittance_statement", "chat_screenshot"], tracking]},
        {"code": "parcel_lost", "weight": 1.0, "reporter_roles": None, "direction": "to_delivery",
         "description": "Parcel lost by the delivery company",
         "required_evidence": [tracking, ["chat_screenshot", "call_log"]]},
        {"code": "return_lost", "weight": 1.0, "reporter_roles": ["store"], "direction": "to_delivery",
         "description": "Returned parcel never given back to the store",
         "required_evidence": [tracking, ["chat_screenshot", "call_log"]]},
        {"code": "parcel_damaged", "weight": 0.8, "reporter_roles": None, "direction": "to_delivery",
         "description": "Parcel broken / damaged in transit",
         "required_evidence": [["item_photo", "unboxing_video"]]},
        {"code": "parcel_tampered", "weight": 1.0, "reporter_roles": None, "direction": "to_delivery",
         "description": "Parcel opened or item swapped in transit",
         "required_evidence": [["unboxing_video", "item_photo"],
                               ["packing_video", "listing_screenshot", "chat_screenshot"]]},
        {"code": "fake_delivery_attempt", "weight": 1.0, "reporter_roles": ["buyer"], "direction": "to_delivery",
         "description": "Marked refused / unreachable without calling or coming",
         "required_evidence": [["call_log"], ["tracking_screenshot", "chat_screenshot"]]},
        {"code": "extra_fees_demanded", "weight": 0.8, "reporter_roles": ["buyer"], "direction": "to_delivery",
         "description": "Delivery agent asked for extra money",
         "required_evidence": [["chat_screenshot", "call_log", "payment_receipt", "other"]]},
        {"code": "delivery_bad_behavior", "weight": 0.8, "reporter_roles": None, "direction": "to_delivery",
         "description": "Rude or threatening behaviour",
         "required_evidence": [["chat_screenshot", "call_log", "other"]]},
        {"code": "no_communication", "weight": 0.6, "reporter_roles": ["store"], "direction": "to_delivery",
         "description": "Company support never answers about a parcel or payment",
         "required_evidence": [["chat_screenshot", "call_log"]]},
        {"code": "delivery_delay", "weight": 0.5, "reporter_roles": None, "direction": "to_delivery",
         "description": "Very long delivery delay",
         "required_evidence": [["tracking_screenshot", "chat_screenshot"]]},
    ])
    outcomes = sa.table(
        "claim_outcomes", sa.column("code"), sa.column("description"), sa.column("category"),
        sa.column("set_by"), sa.column("applies_to"), sa.column("score_weight"),
    )
    op.bulk_insert(outcomes, [
        {"code": "cash_remitted", "description": "Resolved: cash paid back",
         "category": "resolved", "set_by": "both_parties", "applies_to": "to_delivery",
         "score_weight": 0.3},
        {"code": "parcel_found", "description": "Resolved: parcel found / delivered",
         "category": "resolved", "set_by": "both_parties", "applies_to": "to_delivery",
         "score_weight": 0.2},
    ])


def downgrade() -> None:
    op.execute("DELETE FROM claim_outcomes WHERE code IN ('cash_remitted', 'parcel_found')")
    op.execute("DELETE FROM claim_types WHERE direction = 'to_delivery'")
    op.execute("DELETE FROM evidence_kinds WHERE code = 'remittance_statement'")
    op.execute("DELETE FROM identifier_types WHERE code = 'carrier'")
    op.drop_constraint(op.f("ck_claims_reporter_role"), "claims", type_="check")
    op.drop_index("uq_claims_active_pair", table_name="claims")
    op.create_index(
        "uq_claims_active_pair", "claims", ["claimant_user_id", "target_identifier_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('submitted', 'awaiting_response', 'disputed')"),
    )
    for table, name, sql in [
        ("claim_types", "ck_claim_types_direction",
         "direction IN ('buyer_to_seller', 'seller_to_buyer', 'either')"),
        ("claim_outcomes", "ck_claim_outcomes_applies_to",
         "applies_to IN ('buyer_to_seller', 'seller_to_buyer', 'either')"),
        ("claims", "ck_claims_direction", "direction IN ('buyer_to_seller', 'seller_to_buyer')"),
        ("trust_scores", "ck_trust_scores_side", "side IN ('seller', 'buyer')"),
    ]:
        op.drop_constraint(op.f(name), table, type_="check")
        op.create_check_constraint(op.f(name), table, sql)
    op.drop_constraint(op.f('fk_orders_carrier_code_carriers'), 'orders', type_='foreignkey')
    op.drop_column('orders', 'carrier_code')
    op.drop_constraint(op.f('fk_claims_related_claim_id_claims'), 'claims', type_='foreignkey')
    op.drop_constraint(op.f('fk_claims_carrier_code_carriers'), 'claims', type_='foreignkey')
    op.drop_column('claims', 'timeline')
    op.drop_column('claims', 'related_claim_id')
    op.drop_column('claims', 'reporter_role')
    op.drop_column('claims', 'carrier_code')
    op.drop_column('claim_types', 'reporter_roles')
    op.drop_index('uq_carrier_reps_active', table_name='carrier_representatives', postgresql_where=sa.text('revoked_at IS NULL'))
    op.drop_index(op.f('ix_carrier_representatives_user_id'), table_name='carrier_representatives')
    op.drop_table('carrier_representatives')
    op.drop_table('carriers')
