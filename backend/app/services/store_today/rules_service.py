"""`GET` / `PUT /me/store/rules`: what the store's "Règles automatiques" shows and saves (ACC-8).

The four rules live in `store_details.rules` (JSONB, a missing key = off, see `rules.py` for what
each one does); the Monday summary is the column `weekly_summary`. Every change writes a
`store_detail_changes` row (`rules.<name>`, `weekly_summary`): history over overwrite.
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import CodeNameOut
from app.api.v1.store_today_schemas import StoreRulesIn, StoreRulesOut
from app.core.errors import ValidationFailedError
from app.models.catalogue import PreparationDelay
from app.models.stores import Governorate, StoreDetails
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.store_page.common import code_name
from app.services.store_settings.view import details_for_update, log_change
from app.services.store_today.rules import Rules, parse_rules

SWITCHES = ("auto_confirm_in_stock", "message_on_ship", "photo_before_ship", "night_reply")


class InvalidGovernorateError(ValidationFailedError):
    code = "invalid_governorate"


class InvalidPreparationError(ValidationFailedError):
    code = "preparation_invalid"


async def _present(session: AsyncSession, rules: Rules, weekly: bool) -> StoreRulesOut:
    rows = {
        g.code: g
        for g in await session.scalars(
            select(Governorate).where(Governorate.code.in_(rules.call_before))
        )
    }
    # a code that is not a governorate any more is not shown (the rule keeps nothing to call)
    called = [
        CodeNameOut.model_validate(code_name(rows[c])) for c in rules.call_before if c in rows
    ]
    return StoreRulesOut(
        auto_confirm_in_stock=rules.auto_confirm_in_stock,
        message_on_ship=rules.message_on_ship,
        call_before=called,
        photo_before_ship=rules.photo_before_ship,
        weekly_summary=weekly,
        preparation_default=rules.preparation_default,
        night_reply=rules.night_reply,
    )


class StoreRulesService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def get(self, user: User) -> StoreRulesOut:
        """`404 no_store`, `403 store_not_verified`."""
        ref = await require_my_verified_store(self.s, user)
        details = await self.s.get(StoreDetails, ref.profile.id, populate_existing=True)
        if details is None:  # nothing saved yet: the column defaults
            return await _present(self.s, Rules(), True)
        return await _present(self.s, parse_rules(details.rules), bool(details.weekly_summary))

    async def _codes(self, wanted: list[str]) -> list[str]:
        """The governorate codes, trimmed, lower-cased, without doubles, in the order given;
        `422 invalid_governorate` for one that is not an active governorate."""
        codes = list(dict.fromkeys(c.strip().lower() for c in wanted))
        known = set(
            await self.s.scalars(
                select(Governorate.code).where(Governorate.code.in_(codes), Governorate.active)
            )
        )
        unknown = [c for c in codes if c not in known]
        if unknown:
            exc = InvalidGovernorateError(f"unknown governorate: {unknown[0]}")
            exc.extra = {"field": "call_before", "unknown": unknown}
            raise exc
        return codes

    async def update(self, user: User, body: StoreRulesIn) -> StoreRulesOut:
        """Saves the rules sent (one log row per rule that changed). `422 invalid_governorate`."""
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        codes = await self._codes(body.call_before) if body.call_before is not None else None
        details = await details_for_update(self.s, pid, user, create=True)
        assert details is not None  # created above
        old_rules: dict[str, Any] = dict(details.rules or {})
        rules = dict(old_rules)
        for name in SWITCHES:
            new = getattr(body, name)
            if new is None:
                continue
            old = old_rules.get(name) is True
            rules[name] = new
            if new != old:
                log_change(self.s, pid, user, f"rules.{name}", old, new)
        if codes is not None:
            old_codes = list(parse_rules(old_rules).call_before)
            rules["call_before"] = codes
            if codes != old_codes:
                log_change(self.s, pid, user, "rules.call_before", old_codes, codes)
        if body.preparation_default is not None:
            code = body.preparation_default.strip()
            known = await self.s.scalar(
                select(PreparationDelay.code).where(
                    PreparationDelay.code == code, PreparationDelay.active
                )
            )
            if known is None:
                exc = InvalidPreparationError(f"unknown preparation delay: {code}")
                exc.extra = {"field": "preparation_default"}
                raise exc
            old_code = parse_rules(old_rules).preparation_default
            rules["preparation_default"] = code
            if code != old_code:
                log_change(self.s, pid, user, "rules.preparation_default", old_code, code)
        if rules != old_rules:
            details.rules = rules  # a new dict: the column is a plain JSONB (no in-place tracking)
        if body.weekly_summary is not None and body.weekly_summary != details.weekly_summary:
            log_change(
                self.s, pid, user, "weekly_summary", details.weekly_summary, body.weekly_summary
            )
            details.weekly_summary = body.weekly_summary
        await self.s.flush()
        return await _present(self.s, parse_rules(details.rules), bool(details.weekly_summary))
