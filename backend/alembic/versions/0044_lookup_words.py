"""Lookup words in three languages: claim types, claim outcomes and evidence kinds get a short name
in fr / ar / en and a description in fr / ar (the English description stays in `description`, which
the AI prompts read). Every existing code is worded here; an admin changes them in
/moderation/system > Listes. NULL = not worded yet in that language (the pages fall back to the
app's own words). Downgrade drops the columns.

Revision ID: 0044
Revises: 0043
Create Date: 2026-10-07 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0044"
down_revision: str | Sequence[str] | None = "0043"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("claim_types", "claim_outcomes", "evidence_kinds")
NAME_COLUMNS = ("name_fr", "name_ar", "name_en")
DESCRIPTION_COLUMNS = ("description_fr", "description_ar")

# code: (name fr, name ar, name en, description fr, description ar)
CLAIM_TYPES: dict[str, tuple[str, str, str, str, str]] = {
    "cod_not_remitted": (
        "Paiement à la livraison non reversé",
        "مبلغ الدفع عند الاستلام لم يُحوَّل",
        "Cash on delivery not paid back",
        "Montant du paiement à la livraison encaissé, pas reversé à la boutique (ou reversé très "
        "en retard)",
        "تمّ تحصيل مبلغ الدفع عند الاستلام ولم يُحوَّل إلى المتجر (أو حُوِّل بتأخير كبير)",
    ),
    "delivery_bad_behavior": (
        "Comportement du livreur",
        "سلوك عون التوصيل",
        "Delivery agent's behaviour",
        "Comportement brutal ou menaçant",
        "سلوك فظّ أو مهدِّد",
    ),
    "delivery_delay": (
        "Livraison très en retard",
        "تأخّر كبير في التوصيل",
        "Very late delivery",
        "Délai de livraison très long",
        "مدّة توصيل طويلة جدًا",
    ),
    "different_product": (
        "Produit différent",
        "منتج مختلف",
        "Different product",
        "Produit reçu complètement différent de celui de l'annonce",
        "وصل منتج مختلف تمامًا عن المعروض في الإعلان",
    ),
    "extra_fees_demanded": (
        "Frais en plus demandés",
        "طلب مبالغ إضافية",
        "Extra fees asked",
        "Le livreur a demandé de l'argent en plus",
        "طلب عون التوصيل مبلغًا إضافيًا",
    ),
    "fake_delivery_attempt": (
        "Tentative de livraison non faite",
        "محاولة توصيل لم تتمّ",
        "Delivery attempt not made",
        "Marqué refusé ou injoignable sans appel ni passage",
        "سُجّل مرفوضًا أو لا يُجيب دون اتصال أو مرور",
    ),
    "fake_listing": (
        "Photos prises ailleurs",
        "صور مأخوذة من مكان آخر",
        "Photos taken elsewhere",
        "L'annonce utilise des photos prises ailleurs",
        "الإعلان يستعمل صورًا مأخوذة من مكان آخر",
    ),
    "no_communication": (
        "Aucune réponse du transporteur",
        "لا ردّ من شركة التوصيل",
        "No answer from the carrier",
        "Le service de la société ne répond jamais au sujet d'un colis ou d'un paiement",
        "خدمة حرفاء الشركة لا تُجيب أبدًا بخصوص طرد أو دفعة",
    ),
    "paid_not_received": (
        "Payé, rien reçu",
        "دُفع ولم يُستلم شيء",
        "Paid, nothing received",
        "Acompte ou totalité payé, rien n'est arrivé",
        "دُفع عربون أو المبلغ كاملًا ولم يصل شيء",
    ),
    "parcel_damaged": (
        "Colis abîmé",
        "طرد متضرّر",
        "Parcel damaged",
        "Colis cassé ou abîmé pendant le transport",
        "طرد مكسور أو متضرّر أثناء النقل",
    ),
    "parcel_lost": (
        "Colis perdu",
        "طرد مفقود",
        "Parcel lost",
        "Colis perdu par la société de livraison",
        "طرد ضاع لدى شركة التوصيل",
    ),
    "parcel_tampered": (
        "Colis ouvert ou contenu changé",
        "طرد مفتوح أو محتوى مستبدل",
        "Parcel opened or item swapped",
        "Colis ouvert ou article échangé pendant le transport",
        "طرد فُتح أو استُبدل محتواه أثناء النقل",
    ),
    "preorder_not_delivered": (
        "Précommande jamais livrée",
        "طلب مسبق لم يُسلَّم",
        "Pre-order never delivered",
        "Précommande confirmée, puis le vendeur a cessé de répondre",
        "تأكّد الطلب المسبق ثم توقّف البائع عن الردّ",
    ),
    "refused_on_delivery": (
        "Colis refusé ou acheteur injoignable",
        "طرد مرفوض أو مشترٍ لا يُجيب",
        "Parcel refused or buyer unreachable",
        "Commande confirmée, puis colis refusé ou acheteur injoignable",
        "تأكّدت الطلبية ثم رُفض الطرد أو لم يُجب المشتري",
    ),
    "return_lost": (
        "Retour jamais rendu",
        "مرتجع لم يُعَد",
        "Return never given back",
        "Colis retourné jamais rendu à la boutique",
        "طرد مُرتجع لم يُسلَّم أبدًا إلى المتجر",
    ),
    "return_manipulation": (
        "Retour d'un article différent ou vide",
        "إرجاع منتج مختلف أو فارغ",
        "Different or empty item returned",
        "Article retourné différent, ou colis retourné vide",
        "أُرجع منتج مختلف أو طرد فارغ",
    ),
    "wrong_variant": (
        "Mauvaise taille, couleur ou modèle",
        "مقاس أو لون أو طراز خاطئ",
        "Wrong size, colour or model",
        "Taille, couleur ou modèle autre que celui confirmé",
        "مقاس أو لون أو طراز غير الذي تمّ تأكيده",
    ),
}

CLAIM_OUTCOMES: dict[str, tuple[str, str, str, str, str]] = {
    "cash_remitted": (
        "Montant reversé",
        "أُعيد المبلغ",
        "Amount paid back",
        "Résolu : montant reversé",
        "سُوّي: أُعيد المبلغ",
    ),
    "contradicted": (
        "Réponse avec des preuves contraires",
        "ردّ بأدلّة مخالفة",
        "Answered with contradicting evidence",
        "A répondu avec des preuves contraires",
        "ردّ بأدلّة مخالفة",
    ),
    "delivery_fee_paid": (
        "Frais de livraison payés",
        "دُفعت مصاريف التوصيل",
        "Delivery fee paid",
        "Résolu : frais de livraison payés",
        "سُوّي: دُفعت مصاريف التوصيل",
    ),
    "dismissed": (
        "Classée par la modération",
        "حفظها الإشراف",
        "Dismissed by moderation",
        "Classée par la modération",
        "حفظها الإشراف",
    ),
    "dismissed_insufficient": (
        "Non retenue : preuves insuffisantes",
        "لم تُقبل: أدلّة غير كافية",
        "Not upheld: not enough evidence",
        "Non retenue : les preuves ne suffisent pas",
        "لم تُقبل: الأدلّة غير كافية",
    ),
    "dismissed_manipulated": (
        "Non retenue : preuves modifiées",
        "لم تُقبل: أدلّة معدّلة",
        "Not upheld: altered evidence",
        "Non retenue : preuves modifiées ou fabriquées",
        "لم تُقبل: أدلّة معدّلة أو مصطنعة",
    ),
    "dismissed_out_of_scope": (
        "Non retenue : hors périmètre",
        "لم تُقبل: خارج النطاق",
        "Not upheld: out of scope",
        "Non retenue : hors périmètre, ou pas un vrai litige",
        "لم تُقبل: خارج النطاق أو ليست نزاعًا فعليًا",
    ),
    "misunderstanding": (
        "Malentendu",
        "سوء تفاهم",
        "Misunderstanding",
        "Résolu : malentendu",
        "سُوّي: سوء تفاهم",
    ),
    "not_contradicted": (
        "Réponse sans preuve contraire",
        "ردّ دون دليل مخالف",
        "Answered, not contradicted",
        "A répondu, le litige n'est pas contredit",
        "تمّ الردّ ولم يُدحض النزاع",
    ),
    "parcel_found": (
        "Colis retrouvé ou livré",
        "وُجد الطرد أو سُلّم",
        "Parcel found or delivered",
        "Résolu : colis retrouvé ou livré",
        "سُوّي: وُجد الطرد أو سُلّم",
    ),
    "partially_compensated": (
        "Dédommagement partiel",
        "تعويض جزئي",
        "Partial compensation",
        "Résolu : dédommagement partiel",
        "سُوّي: تعويض جزئي",
    ),
    "refunded": (
        "Remboursement",
        "استرجاع المبلغ",
        "Refund",
        "Résolu : remboursé",
        "سُوّي: استُرجع المبلغ",
    ),
    "replaced": (
        "Remplacé ou renvoyé",
        "استبدال أو إعادة إرسال",
        "Replaced or re-sent",
        "Résolu : remplacé ou renvoyé",
        "سُوّي: استُبدل أو أُعيد إرساله",
    ),
    "returned_refunded": (
        "Retour et remboursement",
        "إرجاع واسترجاع المبلغ",
        "Returned and refunded",
        "Résolu : retourné et remboursé",
        "سُوّي: أُرجع واستُرجع المبلغ",
    ),
    "unanswered": (
        "Sans réponse",
        "دون ردّ",
        "No answer",
        "Pas de réponse",
        "لم يتمّ الردّ",
    ),
}

EVIDENCE_KINDS: dict[str, tuple[str, str, str, str, str]] = {
    "call_log": (
        "Journal d'appels",
        "سجلّ المكالمات",
        "Call log",
        "Capture du journal d'appels (appelé / injoignable)",
        "لقطة شاشة من سجلّ المكالمات (تمّ الاتصال / لا يُجيب)",
    ),
    "chat_screenshot": (
        "Conversation",
        "محادثة",
        "Conversation",
        "Conversation (WhatsApp, Messenger, Instagram...), confirmation de commande comprise",
        "محادثة (واتساب، ماسنجر، إنستغرام...) بما فيها تأكيد الطلبية",
    ),
    "conversation_record": (
        "Relevé de la conversation",
        "سجلّ المحادثة",
        "Conversation record",
        "Le relevé de la conversation d'une commande (messages avec heures et côtés, suivi, "
        "étapes), fait par TrustLinkTN quand un litige est ouvert depuis la commande",
        "سجلّ محادثة طلبية (الرسائل مع أوقاتها وأطرافها، التتبّع، المراحل)، يُعدّه TrustLinkTN "
        "عند فتح نزاع من الطلبية",
    ),
    "delivery_slip": (
        "Bon de livraison",
        "وصل التسليم",
        "Delivery slip",
        "Bon de livraison du colis",
        "وصل تسليم الطرد",
    ),
    "item_photo": (
        "Photo de l'article",
        "صورة المنتج",
        "Photo of the item",
        "Photo de l'article reçu ou retourné",
        "صورة المنتج المُستلَم أو المُرجَع",
    ),
    "listing_screenshot": (
        "Annonce",
        "إعلان",
        "Listing",
        "Annonce, publication ou pub telle que le vendeur l'a montrée",
        "الإعلان أو المنشور كما عرضه البائع",
    ),
    "order_record": (
        "Relevé de la commande",
        "سجلّ الطلبية",
        "Order record",
        "Le relevé d'une commande du Marché (lignes, prix, frais, étapes, suivi), fait par "
        "TrustLinkTN quand un litige est ouvert depuis la commande",
        "سجلّ طلبية من السوق (الأسطر، الأسعار، المصاريف، المراحل، التتبّع)، يُعدّه TrustLinkTN "
        "عند فتح نزاع من الطلبية",
    ),
    "original_photo": (
        "Photo d'origine",
        "صورة أصلية",
        "Original photo",
        "Photo de produit prise par la boutique elle-même, pour le registre des photos d'origine",
        "صورة منتج التقطها المتجر بنفسه، لسجلّ الصور الأصلية",
    ),
    "other": (
        "Autre preuve",
        "دليل آخر",
        "Other proof",
        "Tout autre élément qui appuie le litige",
        "أيّ عنصر آخر يدعم النزاع",
    ),
    "packing_video": (
        "Vidéo de l'emballage",
        "فيديو التغليف",
        "Packing video",
        "Vidéo de l'emballage du colis avant l'envoi",
        "فيديو تغليف الطرد قبل الإرسال",
    ),
    "parcel_label": (
        "Étiquette du colis",
        "ملصق الطرد",
        "Parcel label",
        "Étiquette du colis (expéditeur, destinataire, numéro de suivi)",
        "ملصق الطرد (المُرسِل، المُرسَل إليه، رقم التتبّع)",
    ),
    "payment_receipt": (
        "Preuve de paiement",
        "إثبات الدفع",
        "Payment proof",
        "Preuve de paiement (D17, Flouci, mandat, virement)",
        "إثبات الدفع (D17، Flouci، حوالة بريدية، تحويل)",
    ),
    "profile_screenshot": (
        "Capture du profil",
        "لقطة شاشة للحساب",
        "Profile screenshot",
        "Capture du profil d'une boutique (par ex. la bio qui montre le code de propriété)",
        "لقطة شاشة لحساب متجر (مثلًا النبذة التي تُظهر رمز الملكية)",
    ),
    "promo_screenshot": (
        "Promotion de la boutique",
        "ترويج المتجر",
        "Store promotion",
        "Promotion de la boutique par un influenceur",
        "ترويج للمتجر من طرف مؤثّر",
    ),
    "purchase_receipt": (
        "Reçu d'achat",
        "إيصال شراء",
        "Purchase receipt",
        "Preuve d'achat (reçu, facture, bon de livraison) pour un avis",
        "إثبات شراء (إيصال، فاتورة، وصل تسليم) لتقييم",
    ),
    "remittance_statement": (
        "Relevé de reversement",
        "كشف التحويلات",
        "Remittance statement",
        "Relevé ou tableau de bord du transporteur pour le paiement à la livraison (montant "
        "reversé ou non)",
        "كشف أو لوحة شركة التوصيل لمبالغ الدفع عند الاستلام (حُوِّلت أم لا)",
    ),
    "tracking_screenshot": (
        "Suivi de livraison",
        "تتبّع التوصيل",
        "Delivery tracking",
        "État du suivi de livraison",
        "حالة تتبّع التوصيل",
    ),
    "unboxing_video": (
        "Vidéo du déballage",
        "فيديو فتح الطرد",
        "Unboxing video",
        "Vidéo de l'ouverture du colis",
        "فيديو فتح الطرد",
    ),
}

WORDS = {
    "claim_types": CLAIM_TYPES,
    "claim_outcomes": CLAIM_OUTCOMES,
    "evidence_kinds": EVIDENCE_KINDS,
}


def upgrade() -> None:
    """Upgrade schema."""
    for table in TABLES:
        for column in NAME_COLUMNS:
            op.add_column(table, sa.Column(column, sa.String(length=80), nullable=True))
        for column in DESCRIPTION_COLUMNS:
            op.add_column(table, sa.Column(column, sa.Text(), nullable=True))
    bind = op.get_bind()
    for table, words in WORDS.items():
        # A code a later migration or an admin removed is simply not there: nothing to word.
        bind.execute(
            sa.text(
                f"UPDATE {table} SET name_fr = :name_fr, name_ar = :name_ar, name_en = :name_en, "
                "description_fr = :description_fr, description_ar = :description_ar "
                "WHERE code = :code"
            ),
            [
                {
                    "code": code,
                    "name_fr": w[0],
                    "name_ar": w[1],
                    "name_en": w[2],
                    "description_fr": w[3],
                    "description_ar": w[4],
                }
                for code, w in words.items()
            ],
        )


def downgrade() -> None:
    """Downgrade schema."""
    for table in TABLES:
        for column in (*DESCRIPTION_COLUMNS, *NAME_COLUMNS):
            op.drop_column(table, column)
