"""The words of the lookup rows the pages show in the app's three languages: a short name per
language, and a description per language for the lists that have one (migrations 0044, 0045).

- Worded lists (a name and a description): claim types, claim outcomes, evidence kinds (0044);
  roles, store statuses, identifier types, edge reasons, verification kinds (0045).
- Named lists (a name only; the older `label` / `name` is the English one): content report
  reasons, post kinds, reaction kinds, payment methods, platforms (0045).

The English description is the row's `description` column (the AI prompts read some), so the
API's older `description` field and `descriptions.en` are the same text. A language left NULL is
not worded yet: the pages fall back to the older English field or to the app's own words. An
admin changes the claim lists in /moderation/system > Listes (a new row needs every name and every
description); the other lists have no admin route yet (a migration words a new row).
"""

from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.claims import ClaimOutcome, ClaimType, EvidenceKind
from app.models.commerce import PaymentMethod
from app.models.community import ContentReportReason, PostKind, ReactionKind
from app.models.identity import EdgeReason, IdentifierType, Platform
from app.models.stores import StoreStatus, VerificationKind
from app.models.users import Role

LANGS = ("fr", "ar", "en")


class Named(Protocol):
    name_fr: str | None
    name_ar: str | None
    name_en: str | None


class Worded(Named, Protocol):
    description: str
    description_fr: str | None
    description_ar: str | None


# Every worded list, by its key in GET /reference (`names`, `descriptions`): the model and the
# row's older English field that stands in for a missing English name (None: there was none).
# Adding a list is one line here (and its columns in a migration).
NAMED_LISTS: dict[str, tuple[type, str | None]] = {
    "claim_types": (ClaimType, None),
    "claim_outcomes": (ClaimOutcome, None),
    "evidence_kinds": (EvidenceKind, None),
    "content_report_reasons": (ContentReportReason, "label"),
    "post_kinds": (PostKind, "label"),
    "reaction_kinds": (ReactionKind, "label"),
    "payment_methods": (PaymentMethod, "label"),
    "platforms": (Platform, "name"),
    "roles": (Role, None),
    "store_statuses": (StoreStatus, None),
    "identifier_types": (IdentifierType, None),
    "edge_reasons": (EdgeReason, None),
    "verification_kinds": (VerificationKind, None),
}
# The lists that also have a description per language.
WORDED_LISTS = (
    "claim_types",
    "claim_outcomes",
    "evidence_kinds",
    "roles",
    "store_statuses",
    "identifier_types",
    "edge_reasons",
    "verification_kinds",
)


def _description_attr(lang: str) -> str:
    return "description" if lang == "en" else f"description_{lang}"


def names_of(row: Named, older_en: str | None = None) -> dict[str, str | None]:
    """The row's short name per language (None: not worded yet). `older_en`, the row's older
    English field (`label`, `name`), stands in for a missing English name."""
    names = {lang: getattr(row, f"name_{lang}") for lang in LANGS}
    if not names["en"] and older_en:
        names["en"] = older_en
    return names


def older_english(row: Named, key: str) -> str | None:
    """The older English field of a row of the list `key` (None when the list has none)."""
    attr = NAMED_LISTS[key][1]
    return getattr(row, attr) if attr else None


async def rows_of(session: AsyncSession, key: str) -> list[Any]:
    """Every row of the list `key`, inactive ones too (an older record may carry its code)."""
    model = NAMED_LISTS[key][0]
    return list(await session.scalars(select(model).order_by(model.code)))


def names_by_code(key: str, rows: list[Any]) -> dict[str, dict[str, str | None]]:
    """The name of every code of the list `key` per language."""
    return {r.code: names_of(r, older_english(r, key)) for r in rows}


def descriptions_by_code(rows: list[Any]) -> dict[str, dict[str, str | None]]:
    """The description of every code per language (a worded list)."""
    return {r.code: descriptions_of(r) for r in rows}


def descriptions_of(row: Worded) -> dict[str, str | None]:
    """The row's description per language; English is the `description` column."""
    return {lang: getattr(row, _description_attr(lang)) for lang in LANGS}


def merge_legacy_description(
    descriptions: dict[str, str | None] | None, description: str | None
) -> dict[str, str | None] | None:
    """The older `description` field is the English description: it applies unless
    `descriptions.en` is sent too (then `descriptions.en` wins)."""
    if description is None:
        return descriptions
    merged = dict(descriptions or {})
    if merged.get("en") is None:
        merged["en"] = description
    return merged


def _clean(value: str, where: str) -> str:
    text = value.strip()
    if not text:
        raise ValidationFailedError(f"{where} is blank", code="invalid_input")
    return text


def apply_words(
    row: Worded,
    name: dict[str, str | None] | None,
    descriptions: dict[str, str | None] | None,
    *,
    creating: bool,
) -> dict[str, str]:
    """Set the languages given (a language left out or null stays as it is). A new row needs its
    name and its description in every language. Returns the columns that changed (for the audit).

    Errors: `422 invalid_input` (a blank text, or a new row missing a language)."""
    changes: dict[str, str] = {}
    for lang in LANGS:
        for given, attr, where in (
            (name, f"name_{lang}", f"name.{lang}"),
            (descriptions, _description_attr(lang), f"descriptions.{lang}"),
        ):
            value = (given or {}).get(lang)
            if value is None:
                continue
            text = _clean(value, where)
            if getattr(row, attr, None) != text:
                setattr(row, attr, text)
                changes[attr] = text
    if creating:
        missing = [f"name.{lang}" for lang in LANGS if not getattr(row, f"name_{lang}", None)] + [
            f"descriptions.{lang}"
            for lang in LANGS
            if not getattr(row, _description_attr(lang), None)
        ]
        if missing:
            raise ValidationFailedError(f"missing: {missing}", code="invalid_input")
    return changes


def words_input(data: dict[str, Any]) -> tuple[dict | None, dict | None]:
    """Take the words out of an admin request body (`name`, `descriptions`, the older
    `description`): what is left are the row's other fields."""
    name = data.pop("name", None)
    descriptions = merge_legacy_description(
        data.pop("descriptions", None), data.pop("description", None)
    )
    return name, descriptions
