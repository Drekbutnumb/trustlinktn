"""store setup: details, delivery, governorates, store types, categories, native stores

Revision ID: 0023
Revises: 0022
Create Date: 2026-10-03 02:49:04.085786

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0023"
down_revision: Union[str, Sequence[str], None] = "0022"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------- reference rows (lookups: adding one later = one row, no code) ----------

GOVERNORATES = [
    # code, fr, ar, en, region, lat, lng (drawing start-desktop: the small map)
    ("tunis", "Tunis", "تونس", "Tunis", "north", 36.8, 10.18),
    ("ariana", "Ariana", "أريانة", "Ariana", "north", 37.0, 10.05),
    ("ben_arous", "Ben Arous", "بن عروس", "Ben Arous", "north", 36.62, 10.32),
    ("manouba", "Manouba", "منوبة", "Manouba", "north", 36.8, 9.86),
    ("nabeul", "Nabeul", "نابل", "Nabeul", "north", 36.45, 10.73),
    ("bizerte", "Bizerte", "بنزرت", "Bizerte", "north", 37.27, 9.87),
    ("zaghouan", "Zaghouan", "زغوان", "Zaghouan", "north", 36.38, 10.1),
    ("beja", "Béja", "باجة", "Beja", "north", 36.73, 9.18),
    ("jendouba", "Jendouba", "جندوبة", "Jendouba", "north", 36.5, 8.78),
    ("kef", "Le Kef", "الكاف", "Kef", "north", 36.17, 8.7),
    ("siliana", "Siliana", "سليانة", "Siliana", "north", 36.08, 9.37),
    ("sousse", "Sousse", "سوسة", "Sousse", "centre", 35.83, 10.6),
    ("monastir", "Monastir", "المنستير", "Monastir", "centre", 35.7, 10.88),
    ("mahdia", "Mahdia", "المهدية", "Mahdia", "centre", 35.42, 10.98),
    ("kairouan", "Kairouan", "القيروان", "Kairouan", "centre", 35.68, 10.1),
    ("kasserine", "Kasserine", "القصرين", "Kasserine", "centre", 35.17, 8.83),
    ("sidi_bouzid", "Sidi Bouzid", "سيدي بوزيد", "Sidi Bouzid", "centre", 35.04, 9.48),
    ("sfax", "Sfax", "صفاقس", "Sfax", "centre", 34.74, 10.72),
    ("gabes", "Gabès", "قابس", "Gabes", "south", 33.88, 10.1),
    ("medenine", "Médenine", "مدنين", "Medenine", "south", 33.35, 10.5),
    ("tataouine", "Tataouine", "تطاوين", "Tataouine", "south", 32.6, 10.2),
    ("gafsa", "Gafsa", "قفصة", "Gafsa", "south", 34.42, 8.78),
    ("tozeur", "Tozeur", "توزر", "Tozeur", "south", 33.92, 8.13),
    ("kebili", "Kébili", "قبلي", "Kebili", "south", 33.7, 8.97),
]

STORE_TYPES = [
    # code, fr, ar, en, hint fr, hint ar, hint en
    (
        "make",
        "Je fabrique",
        "أصنع بنفسي",
        "I make",
        "atelier, fait main, petites séries",
        "ورشة، صنع يدوي، كميات صغيرة",
        "workshop, handmade, small runs",
    ),
    (
        "resell",
        "Je revends",
        "أعيد البيع",
        "I resell",
        "des produits choisis chez d'autres",
        "منتجات أختارها من غيري",
        "products picked from others",
    ),
    (
        "brand",
        "Une marque",
        "علامة تجارية",
        "A brand",
        "votre marque, vos collections",
        "علامتك ومجموعاتك",
        "your brand, your collections",
    ),
    (
        "second",
        "Seconde main",
        "مستعمل",
        "Second hand",
        "déjà porté ou déjà servi, en bon état",
        "مستعمل في حالة جيدة",
        "already worn or used, in good condition",
    ),
]

CATEGORIES = [
    ("fashion", "Fashion", "الموضة", "Fashion"),
    ("beauty", "Beauté et soins", "الجمال والعناية", "Beauty and care"),
    ("home", "Meubles et maison", "الأثاث والمنزل", "Furniture and home"),
    ("electronics", "Électronique", "الإلكترونيات", "Electronics"),
    ("food_craft", "Alimentation et artisanat", "الأغذية والصناعات التقليدية", "Food and crafts"),
    ("other", "Autre", "أخرى", "Other"),
]

RETURN_POLICIES = [
    # code, title fr/ar/en, text fr/ar/en (drawing start-desktop "Les retours")
    (
        "exchange_7d",
        "Échange à 7 jours",
        "استبدال خلال 7 أيام",
        "Exchange within 7 days",
        "Échange sous 7 jours si l'article n'a pas servi. Retour à vos frais si ce n'est pas comme sur la photo.",
        "استبدال خلال 7 أيام إذا لم يُستعمل المنتج. الإرجاع على حسابك إذا لم يكن مطابقًا للصورة.",
        "Exchange within 7 days if the item was not used. Return at your cost if it is not as in the photo.",
    ),
    (
        "refund_7d",
        "Remboursé à 7 jours",
        "استرجاع المبلغ خلال 7 أيام",
        "Refund within 7 days",
        "Retour sous 7 jours : l'acheteur est remboursé. Retour à vos frais si ce n'est pas comme sur la photo.",
        "إرجاع خلال 7 أيام: يُسترجع للمشتري ماله. الإرجاع على حسابك إذا لم يكن مطابقًا للصورة.",
        "Return within 7 days: the buyer is refunded. Return at your cost if it is not as in the photo.",
    ),
    (
        "final_sale",
        "Ni repris ni échangé",
        "لا يُرجع ولا يُستبدل",
        "No returns or exchanges",
        "Produits qui ne se reprennent pas (soins ouverts, sur mesure). Un colis abîmé est remplacé.",
        "منتجات لا تُرجع (مستحضرات مفتوحة، صنع حسب الطلب). الطرد التالف يُعوَّض.",
        "Products that cannot be taken back (opened care products, made to measure). A damaged parcel is replaced.",
    ),
]

DELIVERY_MODES = [
    ("carrier", "Un transporteur", "شركة توصيل", "A carrier"),
    ("own", "Je livre moi-même", "أوصل بنفسي", "I deliver myself"),
    ("pickup", "Retrait en boutique", "الاستلام من المحل", "Pickup at the shop"),
]

FEE_PLANS = [
    ("flat", "Un prix partout", "سعر واحد في كل مكان", "One fee everywhere"),
    (
        "flat_south",
        "Un prix, un autre au Sud",
        "سعر، وآخر للجنوب",
        "One fee, another for the South",
    ),
    ("per_governorate", "Je règle par gouvernorat", "أحدد حسب الولاية", "Per governorate"),
]

TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"]
LAYOUTS = ["vitrine", "journal", "catalogue"]

STORE_STATUSES = [
    ("in_preparation", "Verified, set-up not finished: nobody can order yet."),
    ("open", "Open: buyers can order."),
    ("paused", "Paused by the store: visible, no new orders."),
    ("closed", "Closed by the store: 30 days to reopen."),
]

VERIFICATION_KINDS = [
    (
        "social",
        "A code on the store's outside page (or a screenshot a moderator confirmed); 90 days, renewable.",
    ),
    (
        "native",
        "A store born on TrustLinkTN: number confirmed at sign-up and e-mail confirmed; never expires.",
    ),
]


def _labelled(rows, with_sort=True):
    out = []
    for i, row in enumerate(rows):
        code, fr, ar, en = row[:4]
        item = {"code": code, "name_fr": fr, "name_ar": ar, "name_en": en, "active": True}
        if with_sort:
            item["sort"] = (i + 1) * 10
        out.append(item)
    return out


def seed_reference() -> None:
    meta = sa.MetaData()

    def table(name, *cols):
        return sa.Table(name, meta, *cols)

    lab = lambda: [
        sa.Column("code", sa.String),
        sa.Column("sort", sa.SmallInteger),
        sa.Column("name_fr", sa.String),
        sa.Column("name_ar", sa.String),
        sa.Column("name_en", sa.String),
        sa.Column("active", sa.Boolean),
    ]
    op.bulk_insert(
        table(
            "governorates",
            *lab(),
            sa.Column("region", sa.String),
            sa.Column("lat", sa.Float),
            sa.Column("lng", sa.Float),
        ),
        [
            {**base, "region": g[4], "lat": g[5], "lng": g[6]}
            for base, g in zip(_labelled(GOVERNORATES), GOVERNORATES)
        ],
    )
    op.bulk_insert(
        table(
            "store_types",
            *lab(),
            sa.Column("hint_fr", sa.String),
            sa.Column("hint_ar", sa.String),
            sa.Column("hint_en", sa.String),
        ),
        [
            {**base, "hint_fr": s[4], "hint_ar": s[5], "hint_en": s[6]}
            for base, s in zip(_labelled(STORE_TYPES), STORE_TYPES)
        ],
    )
    op.bulk_insert(table("categories", *lab()), _labelled(CATEGORIES))
    op.bulk_insert(
        table(
            "return_policy_kinds",
            *lab(),
            sa.Column("text_fr", sa.Text),
            sa.Column("text_ar", sa.Text),
            sa.Column("text_en", sa.Text),
        ),
        [
            {**base, "text_fr": r[4], "text_ar": r[5], "text_en": r[6]}
            for base, r in zip(_labelled(RETURN_POLICIES), RETURN_POLICIES)
        ],
    )
    op.bulk_insert(table("delivery_modes", *lab()), _labelled(DELIVERY_MODES))
    op.bulk_insert(table("delivery_fee_plans", *lab()), _labelled(FEE_PLANS))
    simple = lambda: [
        sa.Column("code", sa.String),
        sa.Column("sort", sa.SmallInteger),
        sa.Column("active", sa.Boolean),
    ]
    op.bulk_insert(
        table("store_tints", *simple()),
        [{"code": c, "sort": (i + 1) * 10, "active": True} for i, c in enumerate(TINTS)],
    )
    op.bulk_insert(
        table("store_layouts", *simple()),
        [{"code": c, "sort": (i + 1) * 10, "active": True} for i, c in enumerate(LAYOUTS)],
    )
    op.bulk_insert(
        table("store_statuses", sa.Column("code", sa.String), sa.Column("description", sa.Text)),
        [{"code": c, "description": d} for c, d in STORE_STATUSES],
    )
    # The internal page of a store born here (STO-2).
    op.bulk_insert(
        table(
            "platforms",
            sa.Column("code", sa.String),
            sa.Column("name", sa.String),
            sa.Column("active", sa.Boolean),
        ),
        [{"code": "trustlinktn", "name": "TrustLinkTN", "active": True}],
    )


def seed_verification_kinds() -> None:
    meta = sa.MetaData()
    op.bulk_insert(
        sa.Table(
            "verification_kinds",
            meta,
            sa.Column("code", sa.String),
            sa.Column("description", sa.Text),
        ),
        [{"code": c, "description": d} for c, d in VERIFICATION_KINDS],
    )


def upgrade() -> None:
    """Upgrade schema."""
    # ### commands auto generated by Alembic - please adjust! ###
    op.create_table(
        "categories",
        sa.Column("parent_code", sa.String(length=32), nullable=True),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.ForeignKeyConstraint(
            ["parent_code"], ["categories.code"], name=op.f("fk_categories_parent_code_categories")
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_categories")),
    )
    op.create_table(
        "delivery_fee_plans",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_delivery_fee_plans")),
    )
    op.create_table(
        "delivery_modes",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_delivery_modes")),
    )
    op.create_table(
        "governorates",
        sa.Column("region", sa.String(length=8), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint(
            "region IN ('north', 'centre', 'south')", name=op.f("ck_governorates_region")
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_governorates")),
    )
    op.create_table(
        "return_policy_kinds",
        sa.Column("text_fr", sa.Text(), nullable=False),
        sa.Column("text_ar", sa.Text(), nullable=False),
        sa.Column("text_en", sa.Text(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_return_policy_kinds")),
    )
    op.create_table(
        "store_layouts",
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_store_layouts")),
    )
    op.create_table(
        "store_statuses",
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_store_statuses")),
    )
    op.create_table(
        "store_tints",
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_store_tints")),
    )
    op.create_table(
        "store_types",
        sa.Column("hint_fr", sa.String(length=120), nullable=True),
        sa.Column("hint_ar", sa.String(length=120), nullable=True),
        sa.Column("hint_en", sa.String(length=120), nullable=True),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_store_types")),
    )
    op.create_table(
        "verification_kinds",
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_verification_kinds")),
    )
    op.create_table(
        "store_delivery",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("ships_from_code", sa.String(length=32), nullable=True),
        sa.Column(
            "mode_codes",
            sa.ARRAY(sa.String(length=32)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column("fee_plan_code", sa.String(length=32), nullable=True),
        sa.Column("flat_fee", sa.Numeric(precision=8, scale=3), nullable=True),
        sa.Column("south_fee", sa.Numeric(precision=8, scale=3), nullable=True),
        sa.Column("default_delay_days", sa.SmallInteger(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "flat_fee IS NULL OR flat_fee >= 0", name=op.f("ck_store_delivery_flat_fee")
        ),
        sa.CheckConstraint(
            "south_fee IS NULL OR south_fee >= 0", name=op.f("ck_store_delivery_south_fee")
        ),
        sa.ForeignKeyConstraint(
            ["fee_plan_code"],
            ["delivery_fee_plans.code"],
            name=op.f("fk_store_delivery_fee_plan_code_delivery_fee_plans"),
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"], ["profiles.id"], name=op.f("fk_store_delivery_profile_id_profiles")
        ),
        sa.ForeignKeyConstraint(
            ["ships_from_code"],
            ["governorates.code"],
            name=op.f("fk_store_delivery_ships_from_code_governorates"),
        ),
        sa.PrimaryKeyConstraint("profile_id", name=op.f("pk_store_delivery")),
    )
    op.create_table(
        "store_delivery_zones",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("governorate_code", sa.String(length=32), nullable=False),
        sa.Column("served", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("fee", sa.Numeric(precision=8, scale=3), nullable=True),
        sa.Column("delay_days", sa.SmallInteger(), nullable=True),
        sa.CheckConstraint(
            "delay_days IS NULL OR delay_days >= 0", name=op.f("ck_store_delivery_zones_delay_days")
        ),
        sa.CheckConstraint("fee IS NULL OR fee >= 0", name=op.f("ck_store_delivery_zones_fee")),
        sa.ForeignKeyConstraint(
            ["governorate_code"],
            ["governorates.code"],
            name=op.f("fk_store_delivery_zones_governorate_code_governorates"),
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["profiles.id"],
            name=op.f("fk_store_delivery_zones_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint(
            "profile_id", "governorate_code", name=op.f("pk_store_delivery_zones")
        ),
    )
    op.create_table(
        "store_detail_changes",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("changed_by", sa.Uuid(), nullable=False),
        sa.Column("field", sa.String(length=48), nullable=False),
        sa.Column("old_value", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("new_value", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["changed_by"], ["users.id"], name=op.f("fk_store_detail_changes_changed_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["profiles.id"],
            name=op.f("fk_store_detail_changes_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_store_detail_changes")),
    )
    op.create_index(
        op.f("ix_store_detail_changes_profile_id"),
        "store_detail_changes",
        ["profile_id"],
        unique=False,
    )
    op.create_table(
        "store_details",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=True),
        sa.Column("tagline", sa.String(length=160), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("store_type_code", sa.String(length=32), nullable=True),
        sa.Column(
            "category_codes",
            sa.ARRAY(sa.String(length=32)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            "hashtags",
            sa.ARRAY(sa.String(length=40)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column("has_shop", sa.Boolean(), nullable=True),
        sa.Column("shop_address", sa.String(length=200), nullable=True),
        sa.Column("shop_governorate_code", sa.String(length=32), nullable=True),
        sa.Column("shop_hours", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("maps_url", sa.Text(), nullable=True),
        sa.Column("logo_media_id", sa.Uuid(), nullable=True),
        sa.Column("cover_media_id", sa.Uuid(), nullable=True),
        sa.Column("tint_code", sa.String(length=16), nullable=True),
        sa.Column("layout_code", sa.String(length=16), nullable=True),
        sa.Column(
            "faq",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("return_policy_code", sa.String(length=32), nullable=True),
        sa.Column("return_policy_text", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="in_preparation", nullable=False),
        sa.Column("first_product_skipped_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "cardinality(hashtags) <= 5", name=op.f("ck_store_details_hashtags_max")
        ),
        sa.CheckConstraint(
            "return_policy_code IS NULL OR return_policy_text IS NULL",
            name=op.f("ck_store_details_one_return_policy"),
        ),
        sa.ForeignKeyConstraint(
            ["cover_media_id"], ["media.id"], name=op.f("fk_store_details_cover_media_id_media")
        ),
        sa.ForeignKeyConstraint(
            ["layout_code"],
            ["store_layouts.code"],
            name=op.f("fk_store_details_layout_code_store_layouts"),
        ),
        sa.ForeignKeyConstraint(
            ["logo_media_id"], ["media.id"], name=op.f("fk_store_details_logo_media_id_media")
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"], ["users.id"], name=op.f("fk_store_details_owner_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"], ["profiles.id"], name=op.f("fk_store_details_profile_id_profiles")
        ),
        sa.ForeignKeyConstraint(
            ["return_policy_code"],
            ["return_policy_kinds.code"],
            name=op.f("fk_store_details_return_policy_code_return_policy_kinds"),
        ),
        sa.ForeignKeyConstraint(
            ["shop_governorate_code"],
            ["governorates.code"],
            name=op.f("fk_store_details_shop_governorate_code_governorates"),
        ),
        sa.ForeignKeyConstraint(
            ["status"], ["store_statuses.code"], name=op.f("fk_store_details_status_store_statuses")
        ),
        sa.ForeignKeyConstraint(
            ["store_type_code"],
            ["store_types.code"],
            name=op.f("fk_store_details_store_type_code_store_types"),
        ),
        sa.ForeignKeyConstraint(
            ["tint_code"], ["store_tints.code"], name=op.f("fk_store_details_tint_code_store_tints")
        ),
        sa.PrimaryKeyConstraint("profile_id", name=op.f("pk_store_details")),
    )
    op.create_index(
        op.f("ix_store_details_owner_user_id"), "store_details", ["owner_user_id"], unique=False
    )
    seed_verification_kinds()
    seed_reference()
    op.add_column(
        "ownership_periods",
        sa.Column(
            "verification_kind", sa.String(length=16), server_default="social", nullable=False
        ),
    )
    op.create_foreign_key(
        op.f("fk_ownership_periods_verification_kind_verification_kinds"),
        "ownership_periods",
        "verification_kinds",
        ["verification_kind"],
        ["code"],
    )
    # ### end Alembic commands ###


def downgrade() -> None:
    """Downgrade schema."""
    used = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM profiles WHERE platform_code = 'trustlinktn'"))
        .scalar()
    )
    if used:
        raise RuntimeError(f"{used} store(s) born here still exist: remove them before downgrading")
    op.execute("DELETE FROM platforms WHERE code = 'trustlinktn'")
    # ### commands auto generated by Alembic - please adjust! ###
    op.drop_constraint(
        op.f("fk_ownership_periods_verification_kind_verification_kinds"),
        "ownership_periods",
        type_="foreignkey",
    )
    op.drop_column("ownership_periods", "verification_kind")
    op.drop_index(op.f("ix_store_details_owner_user_id"), table_name="store_details")
    op.drop_table("store_details")
    op.drop_index(op.f("ix_store_detail_changes_profile_id"), table_name="store_detail_changes")
    op.drop_table("store_detail_changes")
    op.drop_table("store_delivery_zones")
    op.drop_table("store_delivery")
    op.drop_table("verification_kinds")
    op.drop_table("store_types")
    op.drop_table("store_tints")
    op.drop_table("store_statuses")
    op.drop_table("store_layouts")
    op.drop_table("return_policy_kinds")
    op.drop_table("governorates")
    op.drop_table("delivery_modes")
    op.drop_table("delivery_fee_plans")
    op.drop_table("categories")
    # ### end Alembic commands ###
