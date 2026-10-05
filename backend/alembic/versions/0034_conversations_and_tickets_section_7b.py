"""Conversations and tickets (build map section 7b: MSG-1…6, TKT-1): conversations around a product
question or an order, their messages (append-only, one photo, guarded), a store's ready replies;
question or an order, their messages (append-only, one photo, guarded), the ready replies;
thread with the platform.

Downgrade: the tables and their rows go (photos stay as `media` rows, proofs as `evidence`).

Revision ID: 0034
Revises: 0033
Create Date: 2026-10-05 14:15:06.096458

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# code, fr, ar, en
KINDS = [
    ("question", "Question", "سؤال", "Question"),
    ("order", "Commande", "طلب", "Order"),
]
# code, fr, ar, en, open
STATUSES = [
    ("received", "Reçu", "تمّ الاستلام", "Received", True),
    ("in_progress", "En cours", "قيد المعالجة", "In progress", True),
    ("handled", "Traité", "تمّت المعالجة", "Handled", False),
]
# code, fr, ar, en, target type ("which one"), proof required (drawing settings-desktop)
SUBJECTS = [
    ("product", "Un produit", "منتج", "A product", "product", False),
    ("store", "Une boutique", "متجر", "A store", "store", True),
    ("buyer", "Un acheteur", "مشترٍ", "A buyer", "user", True),
    (
        "post",
        "Une publication ou un commentaire",
        "منشور أو تعليق",
        "A post or a comment",
        "content",
        False,
    ),
    ("review", "Un avis", "تقييم", "A review", "rating", False),
    (
        "message",
        "Un message d'une commande",
        "رسالة في طلب",
        "A message of an order",
        "message",
        False,
    ),
    (
        "delivery",
        "Une société de livraison",
        "شركة توصيل",
        "A delivery company",
        "delivery_company",
        True,
    ),
    ("account", "Mon compte", "حسابي", "My account", None, False),
    ("idea", "Un bug ou une idée", "خلل أو فكرة", "A bug or an idea", None, False),
]
# subject, code, fr, ar, en
REASONS = [
    (
        "product",
        "product_copied_photo",
        "La photo est copiée d'une autre boutique",
        "الصورة منسوخة من متجر آخر",
        "The photo is copied from another store",
    ),
    (
        "product",
        "product_forbidden",
        "Le produit est interdit à la vente",
        "المنتج ممنوع من البيع",
        "The product may not be sold",
    ),
    ("product", "product_counterfeit", "C'est une contrefaçon", "إنه تقليد", "It is a counterfeit"),
    (
        "product",
        "product_misleading",
        "Le prix ou la description trompent",
        "السعر أو الوصف مضلّل",
        "The price or the description misleads",
    ),
    ("product", "product_other", "Autre chose", "شيء آخر", "Something else"),
    (
        "store",
        "store_pay_first",
        "Elle demande de payer avant la livraison",
        "يطلب الدفع قبل التوصيل",
        "It asks to be paid before delivery",
    ),
    (
        "store",
        "store_off_site",
        "Elle demande de continuer hors du site",
        "يطلب المواصلة خارج الموقع",
        "It asks to continue off the site",
    ),
    (
        "store",
        "store_impersonation",
        "Elle se fait passer pour une autre boutique",
        "ينتحل صفة متجر آخر",
        "It pretends to be another store",
    ),
    (
        "store",
        "store_copies",
        "Elle copie mes photos ou mes produits",
        "ينسخ صوري أو منتجاتي",
        "It copies my photos or products",
    ),
    ("store", "store_other", "Autre chose", "شيء آخر", "Something else"),
    ("buyer", "buyer_insults", "Insultes ou menaces", "شتائم أو تهديدات", "Insults or threats"),
    ("buyer", "buyer_fake_profile", "Faux profil", "حساب مزيّف", "Fake profile"),
    (
        "buyer",
        "buyer_spam",
        "Spam dans les commentaires",
        "رسائل مزعجة في التعليقات",
        "Spam in the comments",
    ),
    (
        "buyer",
        "buyer_impersonation",
        "Il se fait passer pour quelqu'un",
        "ينتحل صفة شخص آخر",
        "Pretends to be someone else",
    ),
    ("buyer", "buyer_other", "Autre chose", "شيء آخر", "Something else"),
    ("post", "post_insult", "Une insulte", "شتيمة", "An insult"),
    (
        "post",
        "post_contact",
        "Un numéro de téléphone ou une adresse",
        "رقم هاتف أو عنوان",
        "A phone number or an address",
    ),
    (
        "post",
        "post_accusation",
        "Une accusation contre une personne",
        "اتهام ضد شخص",
        "An accusation against a person",
    ),
    (
        "post",
        "post_spam",
        "Du spam ou une publicité cachée",
        "رسائل مزعجة أو إشهار خفي",
        "Spam or a hidden advert",
    ),
    ("post", "post_other", "Autre chose", "شيء آخر", "Something else"),
    (
        "review",
        "review_no_purchase",
        "Un avis sans achat réel",
        "تقييم دون شراء حقيقي",
        "A review without a real purchase",
    ),
    ("review", "review_insult", "Une insulte", "شتيمة", "An insult"),
    (
        "review",
        "review_private_info",
        "Il donne une information privée",
        "يكشف معلومة خاصة",
        "It gives private information",
    ),
    ("review", "review_other", "Autre chose", "شيء آخر", "Something else"),
    (
        "message",
        "message_pay_first",
        "On me demande de payer avant la livraison",
        "يُطلب منّي الدفع قبل التوصيل",
        "I am asked to pay before delivery",
    ),
    (
        "message",
        "message_insult",
        "Une insulte ou une menace",
        "شتيمة أو تهديد",
        "An insult or a threat",
    ),
    (
        "message",
        "message_contact_elsewhere",
        "On me demande mon numéro ailleurs",
        "يُطلب رقمي للتواصل خارج الموقع",
        "I am asked for my number elsewhere",
    ),
    ("message", "message_other", "Autre chose", "شيء آخر", "Something else"),
    (
        "delivery",
        "delivery_damaged",
        "Un colis ouvert ou abîmé",
        "طرد مفتوح أو تالف",
        "An opened or damaged parcel",
    ),
    ("delivery", "delivery_aggressive", "Un agent agressif", "عون عنيف", "An aggressive agent"),
    (
        "delivery",
        "delivery_extra_money",
        "De l'argent demandé en plus",
        "طُلب مال إضافي",
        "Extra money asked",
    ),
    (
        "delivery",
        "delivery_late_payout",
        "Un reversement en retard",
        "تأخّر في تحويل المبالغ",
        "A late payout",
    ),
    ("delivery", "delivery_other", "Autre chose", "شيء آخر", "Something else"),
    (
        "account",
        "account_sign_in",
        "Je ne peux plus me connecter",
        "لم أعد أستطيع الدخول",
        "I can't sign in any more",
    ),
    (
        "account",
        "account_change_number",
        "Je veux changer de numéro",
        "أريد تغيير رقمي",
        "I want to change my number",
    ),
    (
        "account",
        "account_contest",
        "Je conteste une décision",
        "أعترض على قرار",
        "I contest a decision",
    ),
    (
        "account",
        "account_data",
        "Une question sur mes données",
        "سؤال عن معطياتي",
        "A question about my data",
    ),
    ("account", "account_other", "Autre chose", "شيء آخر", "Something else"),
    ("idea", "idea_bug", "Quelque chose ne marche pas", "شيء لا يعمل", "Something does not work"),
    ("idea", "idea_idea", "J'ai une idée", "لديّ فكرة", "I have an idea"),
    (
        "idea",
        "idea_translation",
        "Un texte est mal traduit",
        "نصّ مترجم بشكل سيّئ",
        "A text is badly translated",
    ),
    ("idea", "idea_other", "Autre chose", "شيء آخر", "Something else"),
]


def _labelled(name: str, *extra: sa.Column) -> sa.Table:
    return sa.table(
        name,
        sa.column("code", sa.String),
        sa.column("sort", sa.SmallInteger),
        sa.column("name_fr", sa.String),
        sa.column("name_ar", sa.String),
        sa.column("name_en", sa.String),
        *extra,
    )


def _seed_lookups() -> None:
    op.bulk_insert(
        _labelled("conversation_kinds"),
        [
            {"code": c, "sort": (i + 1) * 10, "name_fr": fr, "name_ar": ar, "name_en": en}
            for i, (c, fr, ar, en) in enumerate(KINDS)
        ],
    )
    op.bulk_insert(
        _labelled("ticket_statuses", sa.column("open", sa.Boolean)),
        [
            {
                "code": c,
                "sort": (i + 1) * 10,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "open": o,
            }
            for i, (c, fr, ar, en, o) in enumerate(STATUSES)
        ],
    )
    op.bulk_insert(
        _labelled(
            "ticket_subjects",
            sa.column("target_type", sa.String),
            sa.column("proof_required", sa.Boolean),
        ),
        [
            {
                "code": c,
                "sort": (i + 1) * 10,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "target_type": t,
                "proof_required": p,
            }
            for i, (c, fr, ar, en, t, p) in enumerate(SUBJECTS)
        ],
    )
    op.bulk_insert(
        _labelled("ticket_reasons", sa.column("subject_code", sa.String)),
        [
            {
                "code": c,
                "sort": (i + 1) * 10,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "subject_code": s,
            }
            for i, (s, c, fr, ar, en) in enumerate(REASONS)
        ],
    )


# revision identifiers, used by Alembic.
revision: str = "0034"
down_revision: str | Sequence[str] | None = "0033"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # ### commands auto generated by Alembic - please adjust! ###
    op.create_table(
        "conversation_kinds",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_conversation_kinds")),
    )
    op.create_table(
        "ticket_statuses",
        sa.Column("open", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_ticket_statuses")),
    )
    op.create_table(
        "ticket_subjects",
        sa.Column("target_type", sa.String(length=24), nullable=True),
        sa.Column("proof_required", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_ticket_subjects")),
    )
    op.create_table(
        "ticket_reasons",
        sa.Column("subject_code", sa.String(length=32), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.ForeignKeyConstraint(
            ["subject_code"],
            ["ticket_subjects.code"],
            name=op.f("fk_ticket_reasons_subject_code_ticket_subjects"),
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_ticket_reasons")),
    )
    op.create_index(
        op.f("ix_ticket_reasons_subject_code"), "ticket_reasons", ["subject_code"], unique=False
    )
    _seed_lookups()
    op.create_table(
        "ready_replies",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=64), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["profile_id"], ["profiles.id"], name=op.f("fk_ready_replies_profile_id_profiles")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ready_replies")),
    )
    op.create_index(
        op.f("ix_ready_replies_profile_id"), "ready_replies", ["profile_id"], unique=False
    )
    op.create_table(
        "conversations",
        sa.Column("kind_code", sa.String(length=32), nullable=False),
        sa.Column("buyer_user_id", sa.Uuid(), nullable=False),
        sa.Column("store_profile_id", sa.Uuid(), nullable=False),
        sa.Column("store_user_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("buyer_read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("store_read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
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
            "product_id IS NOT NULL OR order_id IS NOT NULL", name=op.f("ck_conversations_about")
        ),
        sa.ForeignKeyConstraint(
            ["buyer_user_id"], ["users.id"], name=op.f("fk_conversations_buyer_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["kind_code"],
            ["conversation_kinds.code"],
            name=op.f("fk_conversations_kind_code_conversation_kinds"),
        ),
        sa.ForeignKeyConstraint(
            ["order_id"], ["orders.id"], name=op.f("fk_conversations_order_id_orders")
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_conversations_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["store_profile_id"],
            ["profiles.id"],
            name=op.f("fk_conversations_store_profile_id_profiles"),
        ),
        sa.ForeignKeyConstraint(
            ["store_user_id"], ["users.id"], name=op.f("fk_conversations_store_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_conversations")),
    )
    op.create_index(
        "ix_conversations_buyer",
        "conversations",
        ["buyer_user_id", "last_message_at"],
        unique=False,
    )
    op.create_index(
        "ix_conversations_store",
        "conversations",
        ["store_profile_id", "last_message_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_conversations_store_user_id"), "conversations", ["store_user_id"], unique=False
    )
    op.create_index(
        "uq_conversations_order",
        "conversations",
        ["order_id"],
        unique=True,
        postgresql_where=sa.text("order_id IS NOT NULL"),
    )
    op.create_index(
        "uq_conversations_question",
        "conversations",
        ["buyer_user_id", "product_id"],
        unique=True,
        postgresql_where=sa.text("order_id IS NULL"),
    )
    op.create_table(
        "tickets",
        sa.Column("number", sa.String(length=16), nullable=False),
        sa.Column("author_user_id", sa.Uuid(), nullable=False),
        sa.Column("subject_code", sa.String(length=32), nullable=False),
        sa.Column("reason_code", sa.String(length=32), nullable=False),
        sa.Column("target_type", sa.String(length=24), nullable=True),
        sa.Column("target_id", sa.Uuid(), nullable=True),
        sa.Column("target_url", sa.Text(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status_code", sa.String(length=32), server_default="received", nullable=False),
        sa.Column("assigned_to", sa.Uuid(), nullable=True),
        sa.Column("handled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("content_report_id", sa.Uuid(), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["assigned_to"], ["users.id"], name=op.f("fk_tickets_assigned_to_users")
        ),
        sa.ForeignKeyConstraint(
            ["author_user_id"], ["users.id"], name=op.f("fk_tickets_author_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["content_report_id"],
            ["content_reports.id"],
            name=op.f("fk_tickets_content_report_id_content_reports"),
        ),
        sa.ForeignKeyConstraint(
            ["reason_code"],
            ["ticket_reasons.code"],
            name=op.f("fk_tickets_reason_code_ticket_reasons"),
        ),
        sa.ForeignKeyConstraint(
            ["status_code"],
            ["ticket_statuses.code"],
            name=op.f("fk_tickets_status_code_ticket_statuses"),
        ),
        sa.ForeignKeyConstraint(
            ["subject_code"],
            ["ticket_subjects.code"],
            name=op.f("fk_tickets_subject_code_ticket_subjects"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tickets")),
        sa.UniqueConstraint("number", name=op.f("uq_tickets_number")),
    )
    op.create_index(op.f("ix_tickets_author_user_id"), "tickets", ["author_user_id"], unique=False)
    op.create_index("ix_tickets_status", "tickets", ["status_code", "created_at"], unique=False)
    op.create_index("ix_tickets_target", "tickets", ["target_type", "target_id"], unique=False)
    op.create_table(
        "conversation_messages",
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("author_user_id", sa.Uuid(), nullable=False),
        sa.Column("side", sa.String(length=8), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("media_id", sa.Uuid(), nullable=True),
        sa.Column("masked", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("pay_first", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "side IN ('buyer', 'store')", name=op.f("ck_conversation_messages_side")
        ),
        sa.CheckConstraint(
            "body IS NOT NULL OR media_id IS NOT NULL",
            name=op.f("ck_conversation_messages_not_empty"),
        ),
        sa.ForeignKeyConstraint(
            ["author_user_id"],
            ["users.id"],
            name=op.f("fk_conversation_messages_author_user_id_users"),
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["conversations.id"],
            name=op.f("fk_conversation_messages_conversation_id_conversations"),
        ),
        sa.ForeignKeyConstraint(
            ["media_id"], ["media.id"], name=op.f("fk_conversation_messages_media_id_media")
        ),
        sa.ForeignKeyConstraint(
            ["removed_by"], ["users.id"], name=op.f("fk_conversation_messages_removed_by_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_conversation_messages")),
        sa.UniqueConstraint("media_id", name=op.f("uq_conversation_messages_media_id")),
    )
    op.create_index(
        "ix_conversation_messages_conv",
        "conversation_messages",
        ["conversation_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "ticket_attachments",
        sa.Column("ticket_id", sa.Uuid(), nullable=False),
        sa.Column("evidence_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["evidence_id"],
            ["evidence.id"],
            name=op.f("fk_ticket_attachments_evidence_id_evidence"),
        ),
        sa.ForeignKeyConstraint(
            ["ticket_id"], ["tickets.id"], name=op.f("fk_ticket_attachments_ticket_id_tickets")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ticket_attachments")),
        sa.UniqueConstraint("evidence_id", name=op.f("uq_ticket_attachments_evidence_id")),
    )
    op.create_index(
        op.f("ix_ticket_attachments_ticket_id"), "ticket_attachments", ["ticket_id"], unique=False
    )
    op.create_table(
        "ticket_messages",
        sa.Column("ticket_id", sa.Uuid(), nullable=False),
        sa.Column("author_user_id", sa.Uuid(), nullable=False),
        sa.Column("from_staff", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["author_user_id"], ["users.id"], name=op.f("fk_ticket_messages_author_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["ticket_id"], ["tickets.id"], name=op.f("fk_ticket_messages_ticket_id_tickets")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ticket_messages")),
    )
    op.create_index(
        op.f("ix_ticket_messages_ticket_id"), "ticket_messages", ["ticket_id"], unique=False
    )
    # ### end Alembic commands ###


def downgrade() -> None:
    """Downgrade schema."""
    # ### commands auto generated by Alembic - please adjust! ###
    op.drop_index(op.f("ix_ticket_messages_ticket_id"), table_name="ticket_messages")
    op.drop_table("ticket_messages")
    op.drop_index(op.f("ix_ticket_attachments_ticket_id"), table_name="ticket_attachments")
    op.drop_table("ticket_attachments")
    op.drop_index("ix_conversation_messages_conv", table_name="conversation_messages")
    op.drop_table("conversation_messages")
    op.drop_index("ix_tickets_target", table_name="tickets")
    op.drop_index("ix_tickets_status", table_name="tickets")
    op.drop_index(op.f("ix_tickets_author_user_id"), table_name="tickets")
    op.drop_table("tickets")
    op.drop_index(
        "uq_conversations_question",
        table_name="conversations",
        postgresql_where=sa.text("order_id IS NULL"),
    )
    op.drop_index(
        "uq_conversations_order",
        table_name="conversations",
        postgresql_where=sa.text("order_id IS NOT NULL"),
    )
    op.drop_index(op.f("ix_conversations_store_user_id"), table_name="conversations")
    op.drop_index("ix_conversations_store", table_name="conversations")
    op.drop_index("ix_conversations_buyer", table_name="conversations")
    op.drop_table("conversations")
    op.drop_index(op.f("ix_ready_replies_profile_id"), table_name="ready_replies")
    op.drop_table("ready_replies")
    op.drop_index(op.f("ix_ticket_reasons_subject_code"), table_name="ticket_reasons")
    op.drop_table("ticket_reasons")
    op.drop_table("ticket_subjects")
    op.drop_table("ticket_statuses")
    op.drop_table("conversation_kinds")
    # ### end Alembic commands ###
