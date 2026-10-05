"""Catalogue and Marché (build map section 6: CAT-1…10, COM-4, the rest of STO-6).

Lookups (product types, conditions, parcel sizes, product statuses, option axes and values, ready
fields of the product sheet), the categories' forms (fashion, furniture, electronics, general;
sensitive and forbidden categories), products with variants, events, alerts and comments, product
photos as media, shared-product posts (post kind "shared_product", big or mini card), the category a
community belongs to, the delivery supplement by parcel size, and the Marché's reactions and reports
(target types "product" and "pcomment").

Downgrade: removes the Marché's reactions and reports and the shared-product posts' kind (those
posts become plain discussions), the categories added here, then the tables and columns.

Revision ID: 0031
Revises: 0030
Create Date: 2026-10-05 10:55:05.960423

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0031"
down_revision: str | Sequence[str] | None = "0030"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _labelled(rows):
    return [
        {
            "code": row[0],
            "name_fr": row[1],
            "name_ar": row[2],
            "name_en": row[3],
            "sort": (i + 1) * 10,
            "active": True,
        }
        for i, row in enumerate(rows)
    ]


def _lab(name, *extra):
    return sa.table(
        name,
        sa.column("code", sa.String),
        sa.column("name_fr", sa.String),
        sa.column("name_ar", sa.String),
        sa.column("name_en", sa.String),
        sa.column("sort", sa.SmallInteger),
        sa.column("active", sa.Boolean),
        *extra,
    )


def _ARR(name):
    return sa.column(name, postgresql.ARRAY(sa.String))


PARCEL_SIZES = [
    ("small", "Petit", "صغير", "Small"),
    ("medium", "Moyen", "متوسط", "Medium"),
    ("large", "Volumineux", "كبير الحجم", "Bulky"),
]
CONDITIONS = [
    ("new", "Neuf", "جديد", "New"),
    ("used", "Occasion", "مستعمل", "Used"),
    ("refurbished", "Reconditionné", "مجدَّد", "Refurbished"),
]
STATUSES = [
    ("draft", "Brouillon", "مسودة", "Draft"),
    ("review", "En vérification", "قيد المراجعة", "In review"),
    ("scheduled", "Programmé", "مبرمج", "Scheduled"),
    ("published", "En ligne", "منشور", "Online"),
    ("paused", "En pause", "متوقف مؤقتًا", "Paused"),
    ("refused", "Refusé", "مرفوض", "Refused"),
    ("removed", "Retiré", "مسحوب", "Removed"),
]
# code, fr, ar, en, kind, categories offered first
AXES = [
    ("colour", "Couleur", "اللون", "Colour", "colour", []),
    ("size_clothes", "Taille", "المقاس", "Size", "size", ["fashion"]),
    ("size_shoes", "Pointure", "مقاس الحذاء", "Shoe size", "size", ["fashion"]),
    ("storage", "Stockage", "سعة التخزين", "Storage", "list", ["electronics"]),
    ("finish", "Finition", "التشطيب", "Finish", "list", ["home"]),
    ("format", "Format", "الحجم", "Format", "list", ["home"]),
]
OPTION_VALUES = {
    "colour": [
        ("black", "Noir", "أسود", "Black", "#111111"),
        ("white", "Blanc", "أبيض", "White", "#F4F4F2"),
        ("beige", "Beige", "بيج", "Beige", "#D8C3A5"),
        ("camel", "Camel", "جملي", "Camel", "#C19A6B"),
        ("brown", "Marron", "بني", "Brown", "#6B4423"),
        ("grey", "Gris", "رمادي", "Grey", "#8A8A8A"),
        ("red", "Rouge", "أحمر", "Red", "#C62828"),
        ("pink", "Rose", "وردي", "Pink", "#E8A0B4"),
        ("blue", "Bleu", "أزرق", "Blue", "#1E4FA3"),
        ("navy", "Bleu marine", "كحلي", "Navy", "#1B2A4A"),
        ("green", "Vert", "أخضر", "Green", "#2E7D32"),
        ("gold", "Doré", "ذهبي", "Gold", "#C9A227"),
    ],
    "size_clothes": [
        ("xs", "XS", "XS", "XS"),
        ("s", "S", "S", "S"),
        ("m", "M", "M", "M"),
        ("l", "L", "L", "L"),
        ("xl", "XL", "XL", "XL"),
        ("xxl", "XXL", "XXL", "XXL"),
    ],
    "size_shoes": [(str(n), str(n), str(n), str(n)) for n in range(36, 46)],
    "storage": [
        ("64", "64 Go", "64 جيغا", "64 GB"),
        ("128", "128 Go", "128 جيغا", "128 GB"),
        ("256", "256 Go", "256 جيغا", "256 GB"),
        ("512", "512 Go", "512 جيغا", "512 GB"),
    ],
    "finish": [
        ("natural", "Naturel", "طبيعي", "Natural"),
        ("oak", "Chêne", "بلوط", "Oak"),
        ("walnut", "Noyer", "جوز", "Walnut"),
        ("white_lacquer", "Laqué blanc", "أبيض لامع", "White lacquer"),
    ],
    "format": [
        ("compact", "Compact", "صغير", "Compact"),
        ("standard", "Standard", "عادي", "Standard"),
        ("large", "Grand", "كبير", "Large"),
    ],
}
# code, fr, ar, en, kind, unit, categories first, forms where it is needed
FIELDS = [
    ("brand", "Marque", "العلامة", "Brand", "text", None, ["electronics"], ["electronics"]),
    ("model", "Modèle", "الطراز", "Model", "text", None, ["electronics"], []),
    ("ram", "Mémoire vive", "الذاكرة العشوائية", "RAM", "text", None, ["electronics"], []),
    (
        "battery",
        "État de la batterie",
        "حالة البطارية",
        "Battery health",
        "number",
        "%",
        ["electronics"],
        [],
    ),
    ("screen", "Écran", "الشاشة", "Screen", "text", None, ["electronics"], []),
    ("material", "Matière", "المادة", "Material", "text", None, ["fashion", "home"], []),
    ("fit", "Coupe", "القصّة", "Fit", "text", None, ["fashion"], []),
    ("care", "Entretien", "العناية", "Care", "text", None, ["fashion"], []),
    ("dimensions", "Dimensions", "الأبعاد", "Dimensions", "text", None, ["home"], []),
    ("weight", "Poids", "الوزن", "Weight", "number", "kg", ["home"], []),
    ("assembly", "Montage", "التركيب", "Assembly", "text", None, ["home"], []),
    (
        "weight_volume",
        "Poids ou volume",
        "الوزن أو الحجم",
        "Weight or volume",
        "text",
        None,
        ["beauty", "food_craft"],
        [],
    ),
    ("origin", "Origine", "المنشأ", "Origin", "text", None, ["food_craft", "beauty"], []),
    (
        "expiry",
        "Date d'expiration",
        "تاريخ انتهاء الصلاحية",
        "Expiry date",
        "date",
        None,
        ["food_craft", "beauty"],
        [],
    ),
    (
        "lot_qty",
        "Quantité par lot",
        "الكمية في الحزمة",
        "Quantity per pack",
        "number",
        None,
        ["food_craft"],
        [],
    ),
    ("age", "Âge conseillé", "السن المناسب", "Recommended age", "text", None, ["kids"], []),
    (
        "accessories",
        "Accessoires fournis",
        "الملحقات المرفقة",
        "Accessories included",
        "text",
        None,
        ["electronics"],
        [],
    ),
    (
        "compatible",
        "Compatible avec",
        "متوافق مع",
        "Compatible with",
        "text",
        None,
        ["electronics", "auto"],
        [],
    ),
]
# code, fr, ar, en, sort, forbidden
NEW_CATEGORIES = [
    ("sport", "Sport et loisirs", "الرياضة والترفيه", "Sport and leisure", 52, False),
    ("kids", "Enfants et jouets", "الأطفال والألعاب", "Kids and toys", 54, False),
    ("auto", "Auto et moto", "السيارات والدراجات النارية", "Cars and motorbikes", 56, False),
    ("books", "Livres et papeterie", "الكتب والأدوات المكتبية", "Books and stationery", 58, False),
    ("medicine", "Médicaments", "الأدوية", "Medicine", 100, True),
    ("weapons", "Armes", "الأسلحة", "Weapons", 101, True),
    ("alcohol", "Alcool", "الكحول", "Alcohol", 102, True),
    ("tobacco", "Tabac", "التبغ", "Tobacco", 103, True),
    ("counterfeit", "Contrefaçons", "المنتجات المقلّدة", "Counterfeits", 104, True),
    ("animals", "Animaux vivants", "الحيوانات الحيّة", "Live animals", 105, True),
]
# code, fr, ar, en, category
TYPES = [
    ("dress", "Robe", "فستان", "Dress", "fashion"),
    ("top", "Haut", "قطعة علوية", "Top", "fashion"),
    ("trousers", "Pantalon", "سروال", "Trousers", "fashion"),
    ("jacket", "Veste", "جاكيت", "Jacket", "fashion"),
    ("shoes", "Chaussures", "أحذية", "Shoes", "fashion"),
    ("bag", "Sac", "حقيبة", "Bag", "fashion"),
    ("sofa", "Canapé", "كنبة", "Sofa", "home"),
    ("table", "Table", "طاولة", "Table", "home"),
    ("bed", "Lit", "سرير", "Bed", "home"),
    ("decor", "Décoration", "ديكور", "Decoration", "home"),
    ("phone", "Téléphone", "هاتف", "Phone", "electronics"),
    ("earphones", "Écouteurs", "سماعات", "Earphones", "electronics"),
    ("computer", "Ordinateur", "حاسوب", "Computer", "electronics"),
    ("accessory", "Accessoire", "إكسسوار", "Accessory", "electronics"),
    ("skincare", "Soin du visage", "العناية بالوجه", "Skincare", "beauty"),
    ("perfume", "Parfum", "عطر", "Perfume", "beauty"),
    ("makeup", "Maquillage", "مكياج", "Make-up", "beauty"),
    ("pastry", "Pâtisserie", "حلويات", "Pastries", "food_craft"),
    ("olive_oil", "Huile d'olive", "زيت الزيتون", "Olive oil", "food_craft"),
    ("craft", "Artisanat", "صناعات تقليدية", "Crafts", "food_craft"),
]


def upgrade() -> None:
    """Upgrade schema."""
    # ### commands auto generated by Alembic - please adjust! ###
    op.create_table(
        "parcel_sizes",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_parcel_sizes")),
    )
    op.create_table(
        "product_conditions",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_product_conditions")),
    )
    op.create_table(
        "product_fields",
        sa.Column("kind", sa.String(length=8), server_default="text", nullable=False),
        sa.Column("unit", sa.String(length=16), nullable=True),
        sa.Column(
            "category_codes",
            sa.ARRAY(sa.String(length=32)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            "required_forms",
            sa.ARRAY(sa.String(length=16)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint(
            "kind IN ('text', 'number', 'date')", name=op.f("ck_product_fields_kind")
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_product_fields")),
    )
    op.create_table(
        "product_option_axes",
        sa.Column("kind", sa.String(length=8), server_default="list", nullable=False),
        sa.Column(
            "category_codes",
            sa.ARRAY(sa.String(length=32)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint(
            "kind IN ('colour', 'size', 'list')", name=op.f("ck_product_option_axes_kind")
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_product_option_axes")),
    )
    op.create_table(
        "product_statuses",
        sa.Column("public", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_product_statuses")),
    )
    op.create_table(
        "product_option_values",
        sa.Column("axis_code", sa.String(length=32), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("hex", sa.String(length=7), nullable=True),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.ForeignKeyConstraint(
            ["axis_code"],
            ["product_option_axes.code"],
            name=op.f("fk_product_option_values_axis_code_product_option_axes"),
        ),
        sa.PrimaryKeyConstraint("axis_code", "code", name=op.f("pk_product_option_values")),
    )
    op.create_table(
        "product_types",
        sa.Column("category_code", sa.String(length=32), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.ForeignKeyConstraint(
            ["category_code"],
            ["categories.code"],
            name=op.f("fk_product_types_category_code_categories"),
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_product_types")),
    )
    op.create_index(
        op.f("ix_product_types_category_code"), "product_types", ["category_code"], unique=False
    )
    op.create_table(
        "products",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column("category_code", sa.String(length=32), nullable=False),
        sa.Column("type_code", sa.String(length=32), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("price", sa.Numeric(precision=10, scale=3), nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="TND", nullable=False),
        sa.Column("promo_price", sa.Numeric(precision=10, scale=3), nullable=True),
        sa.Column("promo_ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("condition_code", sa.String(length=32), server_default="new", nullable=False),
        sa.Column("warranty_months", sa.SmallInteger(), nullable=True),
        sa.Column("warranty_by", sa.String(length=8), nullable=True),
        sa.Column("parcel_size_code", sa.String(length=32), server_default="small", nullable=False),
        sa.Column(
            "option_axes",
            sa.ARRAY(sa.String(length=32)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column("free_option", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "facts",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "extra_lines",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("size_guide", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "excluded_governorates",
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
        sa.Column("status", sa.String(length=32), server_default="draft", nullable=False),
        sa.Column("release_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("reviewed_by", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completeness", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "search",
            postgresql.TSVECTOR(),
            sa.Computed(
                "to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, ''))",
                persisted=True,
            ),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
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
            "warranty_by IS NULL OR warranty_by IN ('store', 'maker')",
            name=op.f("ck_products_w_by"),
        ),
        sa.CheckConstraint("cardinality(hashtags) <= 20", name=op.f("ck_products_hashtags_max")),
        sa.CheckConstraint("completeness BETWEEN 0 AND 100", name=op.f("ck_products_completeness")),
        sa.CheckConstraint("price > 0", name=op.f("ck_products_price")),
        sa.CheckConstraint(
            "promo_price IS NULL OR (promo_price > 0 AND promo_price < price)",
            name=op.f("ck_products_promo_price"),
        ),
        sa.CheckConstraint(
            "warranty_months IS NULL OR warranty_months >= 0", name=op.f("ck_products_w_months")
        ),
        sa.ForeignKeyConstraint(
            ["category_code"],
            ["categories.code"],
            name=op.f("fk_products_category_code_categories"),
        ),
        sa.ForeignKeyConstraint(
            ["condition_code"],
            ["product_conditions.code"],
            name=op.f("fk_products_condition_code_product_conditions"),
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"], ["users.id"], name=op.f("fk_products_owner_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["parcel_size_code"],
            ["parcel_sizes.code"],
            name=op.f("fk_products_parcel_size_code_parcel_sizes"),
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"], ["profiles.id"], name=op.f("fk_products_profile_id_profiles")
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"], ["users.id"], name=op.f("fk_products_reviewed_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["status"], ["product_statuses.code"], name=op.f("fk_products_status_product_statuses")
        ),
        sa.ForeignKeyConstraint(
            ["type_code"], ["product_types.code"], name=op.f("fk_products_type_code_product_types")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_products")),
    )
    op.create_index(op.f("ix_products_category_code"), "products", ["category_code"], unique=False)
    op.create_index(
        "ix_products_hashtags", "products", ["hashtags"], unique=False, postgresql_using="gin"
    )
    op.create_index(op.f("ix_products_owner_user_id"), "products", ["owner_user_id"], unique=False)
    op.create_index(
        "ix_products_profile_status", "products", ["profile_id", "status"], unique=False
    )
    op.create_index("ix_products_published_at", "products", ["published_at"], unique=False)
    op.create_index(
        "ix_products_search", "products", ["search"], unique=False, postgresql_using="gin"
    )
    op.create_table(
        "product_alerts",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("options", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_product_alerts_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_product_alerts_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_alerts")),
    )
    op.create_index(
        op.f("ix_product_alerts_product_id"), "product_alerts", ["product_id"], unique=False
    )
    op.create_index(op.f("ix_product_alerts_user_id"), "product_alerts", ["user_id"], unique=False)
    op.create_index(
        "uq_product_alerts_live",
        "product_alerts",
        ["user_id", "product_id", sa.literal_column("COALESCE(options, '{}'::jsonb)")],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL AND notified_at IS NULL"),
    )
    op.create_table(
        "product_comments",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("author_user_id", sa.Uuid(), nullable=False),
        sa.Column("store_profile_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.String(length=12), server_default="comment", nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "flags",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("upvote_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("reply_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="visible", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.CheckConstraint(
            "kind IN ('comment', 'question')", name=op.f("ck_product_comments_kind")
        ),
        sa.CheckConstraint(
            "status IN ('visible', 'hidden', 'removed')", name=op.f("ck_product_comments_status")
        ),
        sa.ForeignKeyConstraint(
            ["author_user_id"], ["users.id"], name=op.f("fk_product_comments_author_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["product_comments.id"],
            name=op.f("fk_product_comments_parent_id_product_comments"),
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_product_comments_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["store_profile_id"],
            ["profiles.id"],
            name=op.f("fk_product_comments_store_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_comments")),
    )
    op.create_index(
        op.f("ix_product_comments_author_user_id"),
        "product_comments",
        ["author_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_product_comments_parent_id"), "product_comments", ["parent_id"], unique=False
    )
    op.create_index(
        "ix_product_comments_product_created",
        "product_comments",
        ["product_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "product_events",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.Column(
            "data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_product_events_product_id_products")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_events")),
    )
    op.create_index(
        "ix_product_events_product_created",
        "product_events",
        ["product_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "product_variants",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column(
            "options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("stock", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("price", sa.Numeric(precision=10, scale=3), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.CheckConstraint("price IS NULL OR price > 0", name=op.f("ck_product_variants_price")),
        sa.CheckConstraint("stock >= 0", name=op.f("ck_product_variants_stock")),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_product_variants_product_id_products")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_variants")),
    )
    op.create_index(
        op.f("ix_product_variants_product_id"), "product_variants", ["product_id"], unique=False
    )
    op.create_index(
        "uq_product_variants_live",
        "product_variants",
        ["product_id", "options"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.add_column(
        "categories",
        sa.Column("form", sa.String(length=16), server_default="general", nullable=False),
    )
    op.add_column(
        "categories",
        sa.Column("sensitive", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "categories",
        sa.Column("forbidden", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "categories", sa.Column("default_parcel_size_code", sa.String(length=32), nullable=True)
    )
    op.add_column(
        "categories", sa.Column("default_warranty_months", sa.SmallInteger(), nullable=True)
    )
    op.create_foreign_key(
        op.f("fk_categories_default_parcel_size_code_parcel_sizes"),
        "categories",
        "parcel_sizes",
        ["default_parcel_size_code"],
        ["code"],
    )
    op.add_column(
        "communities", sa.Column("product_category_code", sa.String(length=32), nullable=True)
    )
    op.create_foreign_key(
        op.f("fk_communities_product_category_code_categories"),
        "communities",
        "categories",
        ["product_category_code"],
        ["code"],
    )
    op.add_column("media", sa.Column("product_id", sa.Uuid(), nullable=True))
    op.add_column("media", sa.Column("product_comment_id", sa.Uuid(), nullable=True))
    op.create_index("ix_media_product", "media", ["product_id"], unique=False)
    op.create_index("ix_media_product_comment", "media", ["product_comment_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_media_product_comment_id_product_comments"),
        "media",
        "product_comments",
        ["product_comment_id"],
        ["id"],
    )
    op.create_foreign_key(
        op.f("fk_media_product_id_products"), "media", "products", ["product_id"], ["id"]
    )
    op.add_column("posts", sa.Column("shared_product_id", sa.Uuid(), nullable=True))
    op.add_column("posts", sa.Column("product_card", sa.String(length=8), nullable=True))
    op.create_index(
        op.f("ix_posts_shared_product_id"), "posts", ["shared_product_id"], unique=False
    )
    op.create_foreign_key(
        op.f("fk_posts_shared_product_id_products"),
        "posts",
        "products",
        ["shared_product_id"],
        ["id"],
    )
    op.add_column(
        "store_delivery",
        sa.Column(
            "parcel_supplements",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
    )

    # ---------- data and checks (by hand) ----------
    op.create_check_constraint(
        "form", "categories", "form IN ('fashion', 'furniture', 'electronics', 'general')"
    )
    op.create_check_constraint(
        "product_card", "posts", "product_card IS NULL OR product_card IN ('big', 'mini')"
    )
    for table in ("reactions", "content_reports"):
        op.drop_constraint(op.f(f"ck_{table}_target_type"), table, type_="check")
        op.create_check_constraint(
            "target_type", table, "target_type IN ('post', 'comment', 'product', 'pcomment')"
        )

    op.bulk_insert(_lab("parcel_sizes"), _labelled(PARCEL_SIZES))
    op.bulk_insert(_lab("product_conditions"), _labelled(CONDITIONS))
    op.bulk_insert(
        _lab("product_statuses", sa.column("public", sa.Boolean)),
        [
            {**row, "public": code == "published"}
            for row, code in zip(_labelled(STATUSES), [r[0] for r in STATUSES], strict=True)
        ],
    )
    op.bulk_insert(
        _lab("product_option_axes", sa.column("kind", sa.String), _ARR("category_codes")),
        [
            {**row, "kind": kind, "category_codes": cats}
            for row, (_, _, _, _, kind, cats) in zip(_labelled(AXES), AXES, strict=True)
        ],
    )
    values = []
    for axis, rows in OPTION_VALUES.items():
        for i, (code, fr, ar, en, *hex_) in enumerate(rows):
            values.append(
                {
                    "axis_code": axis,
                    "code": code,
                    "sort": (i + 1) * 10,
                    "name_fr": fr,
                    "name_ar": ar,
                    "name_en": en,
                    "hex": hex_[0] if hex_ else None,
                    "active": True,
                }
            )
    op.bulk_insert(
        sa.table(
            "product_option_values",
            sa.column("axis_code", sa.String),
            sa.column("code", sa.String),
            sa.column("sort", sa.SmallInteger),
            sa.column("name_fr", sa.String),
            sa.column("name_ar", sa.String),
            sa.column("name_en", sa.String),
            sa.column("hex", sa.String),
            sa.column("active", sa.Boolean),
        ),
        values,
    )
    op.bulk_insert(
        _lab(
            "product_fields",
            sa.column("kind", sa.String),
            sa.column("unit", sa.String),
            _ARR("category_codes"),
            _ARR("required_forms"),
        ),
        [
            {**row, "kind": kind, "unit": unit, "category_codes": cats, "required_forms": req}
            for row, (_, _, _, _, kind, unit, cats, req) in zip(
                _labelled(FIELDS), FIELDS, strict=True
            )
        ],
    )
    # The categories: forms, sensitive ones, the new general ones and the forbidden ones.
    op.execute("UPDATE categories SET form = 'fashion' WHERE code = 'fashion'")
    op.execute(
        "UPDATE categories SET form = 'furniture', default_parcel_size_code = 'large' "
        "WHERE code = 'home'"
    )
    op.execute(
        "UPDATE categories SET form = 'electronics', default_warranty_months = 12 "
        "WHERE code = 'electronics'"
    )
    op.execute("UPDATE categories SET sensitive = true WHERE code IN ('beauty', 'food_craft')")
    op.execute("UPDATE categories SET sort = 90 WHERE code = 'other'")
    op.bulk_insert(
        _lab("categories", sa.column("forbidden", sa.Boolean)),
        [
            {**row, "sort": sort, "active": not forbidden, "forbidden": forbidden}
            for row, (_, _, _, _, sort, forbidden) in zip(
                _labelled(NEW_CATEGORIES), NEW_CATEGORIES, strict=True
            )
        ],
    )
    op.bulk_insert(
        _lab("product_types", sa.column("category_code", sa.String)),
        [
            {**row, "category_code": cat}
            for row, (_, _, _, _, cat) in zip(_labelled(TYPES), TYPES, strict=True)
        ],
    )
    op.bulk_insert(
        sa.table(
            "post_kinds",
            sa.column("code", sa.String),
            sa.column("label", sa.Text),
            sa.column("store_only", sa.Boolean),
        ),
        [{"code": "shared_product", "label": "A product shared in a post", "store_only": False}],
    )
    # ### end Alembic commands ###


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DELETE FROM reactions WHERE target_type IN ('product', 'pcomment')")
    op.execute("DELETE FROM content_reports WHERE target_type IN ('product', 'pcomment')")
    for table in ("reactions", "content_reports"):
        op.drop_constraint(op.f(f"ck_{table}_target_type"), table, type_="check")
        op.create_check_constraint("target_type", table, "target_type IN ('post', 'comment')")
    op.execute("UPDATE posts SET kind = 'discussion' WHERE kind = 'shared_product'")
    op.execute("DELETE FROM post_kinds WHERE code = 'shared_product'")
    op.drop_constraint(op.f("ck_posts_product_card"), "posts", type_="check")
    op.drop_constraint(op.f("ck_categories_form"), "categories", type_="check")
    op.execute("UPDATE communities SET product_category_code = NULL")
    op.execute("DELETE FROM product_types")
    codes = ", ".join(f"'{row[0]}'" for row in NEW_CATEGORIES)
    op.execute(f"DELETE FROM categories WHERE code IN ({codes})")
    op.execute("UPDATE categories SET sort = 60 WHERE code = 'other'")
    # ### commands auto generated by Alembic - please adjust! ###
    op.drop_column("store_delivery", "parcel_supplements")
    op.drop_constraint(op.f("fk_posts_shared_product_id_products"), "posts", type_="foreignkey")
    op.drop_index(op.f("ix_posts_shared_product_id"), table_name="posts")
    op.drop_column("posts", "product_card")
    op.drop_column("posts", "shared_product_id")
    op.drop_constraint(op.f("fk_media_product_id_products"), "media", type_="foreignkey")
    op.drop_constraint(
        op.f("fk_media_product_comment_id_product_comments"), "media", type_="foreignkey"
    )
    op.drop_index("ix_media_product_comment", table_name="media")
    op.drop_index("ix_media_product", table_name="media")
    op.drop_column("media", "product_comment_id")
    op.drop_column("media", "product_id")
    op.drop_constraint(
        op.f("fk_communities_product_category_code_categories"), "communities", type_="foreignkey"
    )
    op.drop_column("communities", "product_category_code")
    op.drop_constraint(
        op.f("fk_categories_default_parcel_size_code_parcel_sizes"),
        "categories",
        type_="foreignkey",
    )
    op.drop_column("categories", "default_warranty_months")
    op.drop_column("categories", "default_parcel_size_code")
    op.drop_column("categories", "forbidden")
    op.drop_column("categories", "sensitive")
    op.drop_column("categories", "form")
    op.drop_index(
        "uq_product_variants_live",
        table_name="product_variants",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_product_variants_product_id"), table_name="product_variants")
    op.drop_table("product_variants")
    op.drop_index("ix_product_events_product_created", table_name="product_events")
    op.drop_table("product_events")
    op.drop_index("ix_product_comments_product_created", table_name="product_comments")
    op.drop_index(op.f("ix_product_comments_parent_id"), table_name="product_comments")
    op.drop_index(op.f("ix_product_comments_author_user_id"), table_name="product_comments")
    op.drop_table("product_comments")
    op.drop_index(
        "uq_product_alerts_live",
        table_name="product_alerts",
        postgresql_where=sa.text("removed_at IS NULL AND notified_at IS NULL"),
    )
    op.drop_index(op.f("ix_product_alerts_user_id"), table_name="product_alerts")
    op.drop_index(op.f("ix_product_alerts_product_id"), table_name="product_alerts")
    op.drop_table("product_alerts")
    op.drop_index("ix_products_search", table_name="products", postgresql_using="gin")
    op.drop_index("ix_products_published_at", table_name="products")
    op.drop_index("ix_products_profile_status", table_name="products")
    op.drop_index(op.f("ix_products_owner_user_id"), table_name="products")
    op.drop_index("ix_products_hashtags", table_name="products", postgresql_using="gin")
    op.drop_index(op.f("ix_products_category_code"), table_name="products")
    op.drop_table("products")
    op.drop_index(op.f("ix_product_types_category_code"), table_name="product_types")
    op.drop_table("product_types")
    op.drop_table("product_option_values")
    op.drop_table("product_statuses")
    op.drop_table("product_option_axes")
    op.drop_table("product_fields")
    op.drop_table("product_conditions")
    op.drop_table("parcel_sizes")
    # ### end Alembic commands ###
