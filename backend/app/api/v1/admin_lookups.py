"""Admin: the words of the other lookup lists in /moderation/system > Listes (the claim lists have
their own routes in admin.py). Every change is audited.

- `GET /admin/lists/{list_key}`: what may change in the list and every row, inactive ones too.
- `PATCH /admin/lists/{list_key}/{code}`: a row's name in fr / ar / en, its description in fr /
  ar / en where the list has one, its `active` flag where the list can be switched. A code is
  never renamed or deleted; a new row comes with a migration that words it.

The lists: report reasons, post kinds, reaction kinds, payment methods, platforms, roles (words
only), store states, identifier types, edge reasons, verification kinds.

Logic: app/services/lookup_words.py (the registry `ADMIN_LISTS`: adding a list is one line).
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path
from pydantic import BaseModel, Field

from app.api.deps import DbSession, require_role
from app.api.v1.reference import LookupNameIn, LookupWords
from app.models.users import User
from app.services.lookup_words import ADMIN_LISTS, admin_list, admin_row, update_lookup

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
Admin = Annotated[User, Depends(require_role("admin"))]
# The lists of the registry (an unknown one is refused before the route runs).
ListKey = Literal[tuple(ADMIN_LISTS)]  # type: ignore[valid-type]
Code = Annotated[str, Path(pattern=r"^[a-z0-9_]{2,32}$")]


class LookupDescriptionsIn(BaseModel):
    """A row's description per language; send only the languages to change (null or left out =
    unchanged). Only in a list whose rows have a description."""

    fr: str | None = Field(default=None, min_length=1, max_length=300)
    ar: str | None = Field(default=None, min_length=1, max_length=300)
    en: str | None = Field(default=None, min_length=1, max_length=300)


class AdminLookupIn(BaseModel):
    """Send only what changes."""

    name: LookupNameIn | None = None
    descriptions: LookupDescriptionsIn | None = None
    active: bool | None = Field(
        default=None, description="only in a list that can be switched (`switchable`)"
    )


class AdminLookupRowOut(BaseModel):
    code: str = Field(description="never changes")
    name: LookupWords = Field(
        description="the short name per language (the older English label stands in for a "
        "missing English name)"
    )
    descriptions: LookupWords | None = Field(
        description="per language; `en` is the older `description`. Null: the list has none"
    )
    active: bool | None = Field(description="null: the list has no on/off flag")


class AdminLookupListOut(BaseModel):
    key: str = Field(description="the list, as in the path")
    descriptions: bool = Field(description="its rows have a description per language")
    switchable: bool = Field(description="an admin may switch its rows on and off")
    kept_active: list[str] = Field(description="codes that can't be switched off (the app needs)")
    rows: list[AdminLookupRowOut] = Field(description="every row, inactive ones too, by code")


@router.get(
    "/lists/{list_key}", response_model=AdminLookupListOut, summary="A lookup list, for admins"
)
async def get_admin_lookup_list(
    list_key: ListKey, _: Admin, session: DbSession
) -> AdminLookupListOut:
    """Admin. Every row of the list with its words in fr / ar / en and, where the list has
    them, its descriptions and its on/off flag; what may change in it.

    Errors: `403 forbidden`, `422 invalid_input` (not one of the lists)."""
    return AdminLookupListOut(**await admin_list(session, list_key))


@router.patch(
    "/lists/{list_key}/{code}",
    response_model=AdminLookupRowOut,
    summary="Change the words of a lookup row",
)
async def update_admin_lookup_row(
    list_key: ListKey, code: Code, body: AdminLookupIn, admin: Admin, session: DbSession
) -> AdminLookupRowOut:
    """Admin. Only the languages sent change; `active` only where the list is `switchable`.
    Logged in the audit log (`lookup.update`, target type: the list, target id: the code,
    detail: each column from / to). Returns the row.

    Errors: `403 forbidden`, `404 not_found` (no such code), `422 invalid_input` (a blank or too
    long word, a description in a list without one, `active` in a list that can't be switched),
    `422 kept_active` (switching off a code the app relies on), `422 accusation_not_allowed` /
    `422 phone_number_not_allowed` (a label on a person or a phone number in a word; `field`
    names it, e.g. `name.fr`)."""
    row = await update_lookup(
        session,
        admin.id,
        list_key,
        code,
        name=body.name.model_dump(exclude_none=True) if body.name else None,
        descriptions=(
            body.descriptions.model_dump(exclude_none=True) if body.descriptions else None
        ),
        active=body.active,
    )
    await session.commit()
    return AdminLookupRowOut(**admin_row(list_key, row))
