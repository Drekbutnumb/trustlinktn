"""The words of the lookup rows the pages show (claim types, claim outcomes, evidence kinds) in the
app's three languages: a short name and a description per language (migration 0044).

The English description is the row's `description` column (the AI prompts read it), so the API's
older `description` field and `descriptions.en` are the same text. A language left NULL is not
worded yet: the pages fall back to the app's own words. An admin changes them in
/moderation/system > Listes; a new row needs every name and every description.
"""

from typing import Any, Protocol

from app.core.errors import ValidationFailedError

LANGS = ("fr", "ar", "en")


class Worded(Protocol):
    name_fr: str | None
    name_ar: str | None
    name_en: str | None
    description: str
    description_fr: str | None
    description_ar: str | None


def _description_attr(lang: str) -> str:
    return "description" if lang == "en" else f"description_{lang}"


def names_of(row: Worded) -> dict[str, str | None]:
    """The row's short name per language (None: not worded yet)."""
    return {lang: getattr(row, f"name_{lang}") for lang in LANGS}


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
