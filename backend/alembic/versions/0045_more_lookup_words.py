"""More lookup words in three languages (after 0044): every other lookup list a person or a
moderator sees with an English label gets a short name in fr / ar / en, and the lists with a
description get it in fr / ar too (the English description stays in `description`).

- Named (a short name per language; the older `label` / `name` stays, it is the English one):
  content report reasons, payment methods, post kinds, reaction kinds, platforms.
- Worded (a short name and a description per language, like 0044): roles, store statuses,
  identifier types, edge reasons, verification kinds.

Every existing code is worded here. NULL = not worded yet in that language (the pages fall back
to the older English field or to the app's own words). The other lists (categories, governorates,
ticket subjects / reasons / statuses, order statuses...) were born with their three names;
delivery companies keep their own company name; store tints and layouts have no label (their
words are the web app's). Downgrade drops the columns.

Revision ID: 0045
Revises: 0044
Create Date: 2026-10-07 15:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0045"
down_revision: str | Sequence[str] | None = "0044"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME_COLUMNS = ("name_fr", "name_ar", "name_en")
DESCRIPTION_COLUMNS = ("description_fr", "description_ar")

# ---------- named lists: code -> (name fr, name ar, name en) ----------

CONTENT_REPORT_REASONS: dict[str, tuple[str, str, str]] = {
    "accusation": ("Accuse quelqu'un", "يتّهم شخصًا", "Accuses someone"),
    "offensive": ("Propos offensants", "كلام مسيء", "Offensive words"),
    "other": ("Autre", "أخرى", "Other"),
    "personal_info": ("Informations personnelles", "معلومات شخصية", "Personal information"),
    "scam_ad": ("Offre à vérifier", "عرض يحتاج تحقّقًا", "Offer to check"),
    "spam": ("Publicité ou spam", "إشهار أو رسائل مزعجة", "Advertising or spam"),
}

PAYMENT_METHODS: dict[str, tuple[str, str, str]] = {
    "cod": ("Paiement à la livraison", "الدفع عند الاستلام", "Cash on delivery"),
    "d17": ("D17 (La Poste)", "D17 (البريد التونسي)", "D17 (La Poste)"),
    "flouci": ("Flouci", "Flouci", "Flouci"),
    "mandat": ("Mandat postal", "حوالة بريدية", "Postal money order"),
    "other": ("Autre", "أخرى", "Other"),
    "transfer": ("Virement bancaire", "تحويل بنكي", "Bank transfer"),
}

POST_KINDS: dict[str, tuple[str, str, str]] = {
    "discussion": ("Discussion", "نقاش", "Discussion"),
    "question": ("Question", "سؤال", "Question"),
    "shared_dispute": ("Litige partagé", "نزاع منشور", "Shared dispute"),
    "shared_product": ("Produit partagé", "منتج منشور", "Shared product"),
    "store_post": ("Publication de boutique", "منشور متجر", "Store post"),
}

REACTION_KINDS: dict[str, tuple[str, str, str]] = {
    "helpful": ("Utile", "مفيد", "Useful"),
    "save": ("Enregistrer", "حفظ", "Save"),
    "share": ("Partager", "مشاركة", "Share"),
    "upvote": ("Vote positif", "تصويت إيجابي", "Upvote"),
}

PLATFORMS: dict[str, tuple[str, str, str]] = {
    "facebook": ("Facebook", "فيسبوك", "Facebook"),
    "instagram": ("Instagram", "إنستغرام", "Instagram"),
    "tayara": ("Tayara", "تيّارة", "Tayara"),
    "tiktok": ("TikTok", "تيك توك", "TikTok"),
    "trustlinktn": ("TrustLinkTN", "TrustLinkTN", "TrustLinkTN"),
}

NAMED: dict[str, dict[str, tuple[str, str, str]]] = {
    "content_report_reasons": CONTENT_REPORT_REASONS,
    "payment_methods": PAYMENT_METHODS,
    "post_kinds": POST_KINDS,
    "reaction_kinds": REACTION_KINDS,
    "platforms": PLATFORMS,
}

# ---------- worded lists: code -> (name fr, name ar, name en, description fr, description ar) ----

ROLES: dict[str, tuple[str, str, str, str, str]] = {
    "admin": (
        "Administrateur",
        "مشرف عام",
        "Admin",
        "Accès complet : gère les modérateurs et les réglages",
        "صلاحيات كاملة: يدير المشرفين والإعدادات",
    ),
    "moderator": (
        "Modérateur",
        "مشرف",
        "Moderator",
        "Examine les litiges, les preuves et les groupes d'identifiants liés",
        "يراجع النزاعات والأدلّة ومجموعات المعرّفات المرتبطة",
    ),
    "user": (
        "Membre",
        "عضو",
        "Member",
        "Compte ordinaire (acheteur, boutique ou les deux)",
        "حساب عادي (مشترٍ أو متجر أو الاثنان معًا)",
    ),
}

STORE_STATUSES: dict[str, tuple[str, str, str, str, str]] = {
    "closed": (
        "Fermée",
        "مغلق",
        "Closed",
        "Fermée par la boutique : 30 jours pour rouvrir.",
        "أغلقه المتجر: 30 يومًا لإعادة فتحه.",
    ),
    "in_preparation": (
        "En préparation",
        "قيد التحضير",
        "Being prepared",
        "Vérifiée, mise en route pas finie : personne ne peut encore commander.",
        "موثَّق والإعداد لم يكتمل: لا يمكن لأحد أن يطلب بعد.",
    ),
    "open": (
        "Ouverte",
        "مفتوح",
        "Open",
        "Ouverte : les acheteurs peuvent commander.",
        "مفتوح: يمكن للمشترين أن يطلبوا.",
    ),
    "paused": (
        "En pause",
        "متوقف مؤقتًا",
        "Paused",
        "En pause par la boutique : visible, pas de nouvelle commande.",
        "أوقفه المتجر مؤقتًا: يبقى ظاهرًا، دون طلبيات جديدة.",
    ),
}

IDENTIFIER_TYPES: dict[str, tuple[str, str, str, str, str]] = {
    "carrier": (
        "Société de livraison",
        "شركة توصيل",
        "Delivery company",
        "Société de livraison",
        "شركة توصيل",
    ),
    "image_hash": (
        "Empreinte d'image",
        "بصمة صورة",
        "Image fingerprint",
        "Empreinte perceptuelle d'une image (la même image retrouvée ailleurs)",
        "بصمة إدراكية لصورة (للعثور على نفس الصورة في مكان آخر)",
    ),
    "name": (
        "Nom",
        "اسم",
        "Name",
        "Nom ; sert seulement à proposer des ressemblances",
        "اسم؛ يُستعمل فقط لاقتراح التشابه",
    ),
    "payment_handle": (
        "Compte de paiement",
        "حساب دفع",
        "Wallet account",
        "Compte de portefeuille (D17, Flouci...)",
        "حساب محفظة إلكترونية (D17، Flouci...)",
    ),
    "phone": (
        "Numéro de téléphone",
        "رقم هاتف",
        "Phone number",
        "Numéro de téléphone, au format E.164",
        "رقم هاتف بصيغة E.164",
    ),
    "profile": (
        "Profil",
        "حساب",
        "Profile",
        "Profil d'une boutique ou d'une personne sur une plateforme",
        "حساب متجر أو شخص على منصّة",
    ),
    "rib": (
        "Compte bancaire",
        "حساب بنكي",
        "Bank account",
        "Compte bancaire (en veille : rarement utilisé en Tunisie)",
        "حساب بنكي (غير مُفعَّل: نادر الاستعمال في تونس)",
    ),
}

EDGE_REASONS: dict[str, tuple[str, str, str, str, str]] = {
    "business_phone": (
        "Numéro professionnel",
        "الرقم المهني",
        "Business number",
        "Numéro que le propriétaire vérifié publie pour la boutique (confirmé par SMS)",
        "رقم ينشره المالك الموثَّق للمتجر (مؤكَّد عبر SMS)",
    ),
    "found_by_agent": (
        "Trouvés ensemble par l'agent",
        "وجدهما الوكيل معًا",
        "Found together by the agent",
        "Trouvés ensemble par l'agent de recherche",
        "وجدهما وكيل البحث معًا",
    ),
    "link_resolved": (
        "Lien qui mène au profil",
        "رابط يؤدّي إلى الحساب",
        "Link leads to the profile",
        "Un lien de partage ou un lien court mène à ce profil",
        "رابط مشاركة أو رابط مختصر يُحيل إلى هذا الحساب",
    ),
    "moderator_link": (
        "Lié par un modérateur",
        "ربطه مشرف",
        "Linked by a moderator",
        "Lié par un modérateur",
        "ربطه مشرف",
    ),
    "name_similarity": (
        "Noms proches",
        "أسماء متشابهة",
        "Similar names",
        "Des noms qui se ressemblent",
        "أسماء تتشابه",
    ),
    "owner_linked": (
        "Même propriétaire vérifié",
        "نفس المالك الموثَّق",
        "Same verified owner",
        "Le même propriétaire vérifié",
        "نفس المالك الموثَّق",
    ),
    "parcel_label": (
        "Étiquette du colis",
        "ملصق الطرد",
        "Parcel label",
        "L'expéditeur sur l'étiquette du colis et le numéro de la conversation",
        "المُرسِل على ملصق الطرد ورقم المحادثة",
    ),
    "payment_handle_phone": (
        "Compte de paiement de ce numéro",
        "حساب الدفع لهذا الرقم",
        "Wallet of this number",
        "Le compte de portefeuille est ce numéro",
        "حساب المحفظة هو هذا الرقم",
    ),
    "phash_match": (
        "Même image",
        "نفس الصورة",
        "Same image",
        "La même image trouvée des deux côtés",
        "وُجدت نفس الصورة لدى الطرفين",
    ),
    "same_account": (
        "Même compte, renommé",
        "نفس الحساب بعد تغيير اسمه",
        "Same account, renamed",
        "Le même identifiant de compte vu sous des noms différents (renommé)",
        "نفس معرّف الحساب ظهر بأسماء مختلفة (تغيّر اسمه)",
    ),
    "same_claim": (
        "Dans le même litige",
        "في نفس النزاع",
        "In the same dispute",
        "Apparaissent ensemble dans les preuves d'un même litige",
        "يظهران معًا في أدلّة نزاع واحد",
    ),
    "same_listing": (
        "Dans la même annonce",
        "في نفس الإعلان",
        "On the same listing",
        "Apparaissent ensemble dans une même annonce",
        "يظهران معًا في إعلان واحد",
    ),
}

VERIFICATION_KINDS: dict[str, tuple[str, str, str, str, str]] = {
    "native": (
        "Vérifiée sur TrustLinkTN",
        "موثَّق على TrustLinkTN",
        "Verified on TrustLinkTN",
        "Une boutique née sur TrustLinkTN : numéro confirmé à l'inscription et e-mail confirmé ; "
        "n'expire jamais.",
        "متجر أُنشئ على TrustLinkTN: رقم مؤكَّد عند التسجيل وبريد إلكتروني مؤكَّد؛ لا ينتهي أبدًا.",
    ),
    "social": (
        "Vérifiée",
        "موثَّق",
        "Verified",
        "Un code sur la page de la boutique ailleurs (ou une capture confirmée par un "
        "modérateur) ; 90 jours, renouvelable.",
        "رمز على صفحة المتجر في مكان آخر (أو لقطة شاشة أكّدها مشرف)؛ 90 يومًا، قابلة للتجديد.",
    ),
}

WORDED: dict[str, dict[str, tuple[str, str, str, str, str]]] = {
    "roles": ROLES,
    "store_statuses": STORE_STATUSES,
    "identifier_types": IDENTIFIER_TYPES,
    "edge_reasons": EDGE_REASONS,
    "verification_kinds": VERIFICATION_KINDS,
}


def upgrade() -> None:
    """Upgrade schema."""
    for table in (*NAMED, *WORDED):
        for column in NAME_COLUMNS:
            op.add_column(table, sa.Column(column, sa.String(length=80), nullable=True))
    for table in WORDED:
        for column in DESCRIPTION_COLUMNS:
            op.add_column(table, sa.Column(column, sa.Text(), nullable=True))
    bind = op.get_bind()
    # A code a later migration or an admin removed is simply not there: nothing to word.
    for table, names in NAMED.items():
        bind.execute(
            sa.text(
                f"UPDATE {table} SET name_fr = :name_fr, name_ar = :name_ar, name_en = :name_en "
                "WHERE code = :code"
            ),
            [
                {"code": code, "name_fr": w[0], "name_ar": w[1], "name_en": w[2]}
                for code, w in names.items()
            ],
        )
    for table, words in WORDED.items():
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
    for table in WORDED:
        for column in DESCRIPTION_COLUMNS:
            op.drop_column(table, column)
    for table in (*NAMED, *WORDED):
        for column in NAME_COLUMNS:
            op.drop_column(table, column)
