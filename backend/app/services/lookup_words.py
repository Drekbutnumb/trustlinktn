import uuid
from dataclasses import dataclass
from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.claims import ClaimOutcome, ClaimType, EvidenceKind
from app.models.commerce import PaymentMethod
from app.models.community import ContentReportReason, PostKind, ReactionKind
from app.models.identity import EdgeReason, IdentifierType, Platform
from app.models.stores import StoreStatus, VerificationKind
from app.models.users import Role
from app.services.audit import audit
from app.services.community.filters import (
    ACCUSATION_BLOCKED,
    PHONE_BLOCKED,
    ContentBlockedError,
    TextCheck,
    find_label_words,
    find_phone_numbers,
)
from app.services.settings import get_setting

LANGS = ("fr", "ar", "en")


class Named(Protocol):
    name_fr: str | None
    name_ar: str | None
    name_en: str | None


class Worded(Named, Protocol):
    description: str
    description_fr: str | None
    description_ar: str | None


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


@dataclass(frozen=True)
class AdminList:
    switchable: bool = True
    keep_active: tuple[str, ...] = ()


ADMIN_LISTS: dict[str, AdminList] = {
    "content_report_reasons": AdminList(keep_active=("other",)),
    "post_kinds": AdminList(),
    "reaction_kinds": AdminList(),
    "payment_methods": AdminList(keep_active=("cod",)),
    "platforms": AdminList(keep_active=("trustlinktn",)),
    "roles": AdminList(switchable=False),
    "store_statuses": AdminList(),
    "identifier_types": AdminList(keep_active=("phone", "profile", "carrier")),
    "edge_reasons": AdminList(),
    "verification_kinds": AdminList(),
}


def has_descriptions(key: str) -> bool:
    return key in WORDED_LISTS


def _has_column(key: str, column: str) -> bool:
    return column in NAMED_LISTS[key][0].__table__.columns


def switchable(key: str) -> bool:
    return ADMIN_LISTS[key].switchable and _has_column(key, "active")


def _description_attr(lang: str) -> str:
    return "description" if lang == "en" else f"description_{lang}"


def names_of(row: Named, older_en: str | None = None) -> dict[str, str | None]:
    names = {lang: getattr(row, f"name_{lang}") for lang in LANGS}
    if not names["en"] and older_en:
        names["en"] = older_en
    return names


def older_english(row: Named, key: str) -> str | None:
    attr = NAMED_LISTS[key][1]
    return getattr(row, attr) if attr else None


async def rows_of(session: AsyncSession, key: str) -> list[Any]:
    model = NAMED_LISTS[key][0]
    return list(await session.scalars(select(model).order_by(model.code)))


def names_by_code(key: str, rows: list[Any]) -> dict[str, dict[str, str | None]]:
    return {r.code: names_of(r, older_english(r, key)) for r in rows}


def descriptions_by_code(rows: list[Any]) -> dict[str, dict[str, str | None]]:
    return {r.code: descriptions_of(r) for r in rows}


def descriptions_of(row: Worded) -> dict[str, str | None]:
    return {lang: getattr(row, _description_attr(lang)) for lang in LANGS}


def merge_legacy_description(
    descriptions: dict[str, str | None] | None, description: str | None
) -> dict[str, str | None] | None:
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
    name = data.pop("name", None)
    descriptions = merge_legacy_description(
        data.pop("descriptions", None), data.pop("description", None)
    )
    return name, descriptions


async def check_words(
    session: AsyncSession,
    name: dict[str, str | None] | None,
    descriptions: dict[str, str | None] | None,
) -> None:
    given = [
        (f"{part}.{lang}", text.strip())
        for part, words in (("name", name), ("descriptions", descriptions))
        for lang in LANGS
        if (text := (words or {}).get(lang))
    ]
    if not given:
        return
    labels = [str(w) for w in await get_setting(session, "label_words")]
    for where, text in given:
        phones = find_phone_numbers(text)
        if phones:
            check = TextCheck(
                blocked_code=PHONE_BLOCKED,
                message=f"{where}: no phone number in the words of a list",
                spans=phones,
            )
            raise ContentBlockedError(check, where)
        found = find_label_words(text, labels)
        if found:
            check = TextCheck(
                blocked_code=ACCUSATION_BLOCKED,
                message=f'{where}: "{found[0][0]}" labels a person; the words describe facts',
                label_words=list(dict.fromkeys(w for w, _, _ in found)),
                spans=[(s, e) for _, s, e in found],
            )
            raise ContentBlockedError(check, where)


def admin_row(key: str, row: Any) -> dict[str, Any]:
    return {
        "code": row.code,
        "name": names_of(row, older_english(row, key)),
        "descriptions": descriptions_of(row) if has_descriptions(key) else None,
        "active": row.active if _has_column(key, "active") else None,
    }


async def admin_list(session: AsyncSession, key: str) -> dict[str, Any]:
    if key not in ADMIN_LISTS:
        raise NotFoundError(f"no list {key}")
    return {
        "key": key,
        "descriptions": has_descriptions(key),
        "switchable": switchable(key),
        "kept_active": list(ADMIN_LISTS[key].keep_active) if switchable(key) else [],
        "rows": [admin_row(key, r) for r in await rows_of(session, key)],
    }


async def update_lookup(
    session: AsyncSession,
    actor_id: uuid.UUID,
    key: str,
    code: str,
    *,
    name: dict[str, str | None] | None = None,
    descriptions: dict[str, str | None] | None = None,
    active: bool | None = None,
) -> Any:
    if key not in ADMIN_LISTS:
        raise NotFoundError(f"no list {key}")
    row = await session.get(NAMED_LISTS[key][0], code)
    if row is None:
        raise NotFoundError(f"no {code} in {key}")
    if descriptions and any(descriptions.values()) and not has_descriptions(key):
        raise ValidationFailedError(f"{key} has no description", code="invalid_input")
    if active is not None and not switchable(key):
        raise ValidationFailedError(f"{key} can't be switched on or off", code="invalid_input")
    if active is False and code in ADMIN_LISTS[key].keep_active:
        raise ValidationFailedError(f"{code} stays on: the app relies on it", code="kept_active")
    await check_words(session, name, descriptions)
    attrs = [f"name_{lang}" for lang in LANGS]
    if has_descriptions(key):
        attrs += [_description_attr(lang) for lang in LANGS]
    if _has_column(key, "active"):
        attrs.append("active")
    before = {attr: getattr(row, attr) for attr in attrs}
    changes: dict[str, Any] = dict(
        apply_words(row, name, descriptions if has_descriptions(key) else None, creating=False)
    )
    if active is not None and row.active != active:
        row.active = active
        changes["active"] = active
    if changes:
        audit(
            session,
            actor_id,
            "lookup.update",
            key,
            code,
            {"from": {attr: before[attr] for attr in changes}, "to": changes},
        )
        await session.flush()
    return row
