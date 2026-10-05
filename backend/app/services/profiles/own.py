"""My profile: `GET` / `PATCH /me/profile` (ACC-1).

She writes one line about herself (120 characters), picks one of the six tints, sets her
governorate and flips two switches (show "n commandes terminées", show the governorate). The line
shows next to her nickname everywhere her profile is opened, so it follows the community text
rules, stricter: a phone number is refused (like in a post) and so is a label word, whatever the
setting `community_label_words_action` says (a profile line is not a place for a warning):
`422 phone_number_not_allowed` / `422 accusation_not_allowed` with `field: "bio"` and the spans.
Unknown tint or governorate: `422 invalid_tint` / `422 invalid_governorate`.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.profile_schemas import MyProfileIn, MyProfileOut
from app.core.errors import ValidationFailedError
from app.models.stores import Governorate, StoreTint
from app.models.users import User
from app.services.community.filters import (
    ACCUSATION_BLOCKED,
    ContentBlockedError,
    TextCheck,
    ensure_allowed,
    find_label_words,
)
from app.services.profiles.members import (
    SWITCHES,
    build_core,
    governorate_of,
    profile_prefs,
    store_of,
    switches_of,
)
from app.services.settings import get_setting

_LABEL_MESSAGE = (
    'Describe yourself with facts instead of labels like "{word}". If you were wronged, file a '
    "claim with evidence: the other side gets a fair chance to answer."
)


class OwnProfileService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def get(self, user: User) -> MyProfileOut:
        core = await build_core(self.s, user)
        found = await store_of(self.s, user)
        return MyProfileOut(
            **core.model_dump(),
            switches=await switches_of(self.s, user),
            governorate=await governorate_of(self.s, user),
            public_kind="store" if found.is_store else "buyer",
        )

    async def update(self, user: User, body: MyProfileIn) -> MyProfileOut:
        """Changes the fields sent (null, or an empty line, clears one). The caller commits."""
        changes = body.model_dump(exclude_unset=True)
        if "bio" in changes:
            user.bio = await self._bio(changes["bio"])
        if "tint_code" in changes:
            user.profile_tint_code = await self._tint(changes["tint_code"])
        prefs = profile_prefs(user)
        if "governorate_code" in changes:
            code = await self._governorate(changes["governorate_code"])
            if code is None:
                prefs.pop("governorate_code", None)
            else:
                prefs["governorate_code"] = code
        for key in SWITCHES:
            value = (changes.get("switches") or {}).get(key)
            if value is not None:
                prefs[key] = bool(value)
        if "governorate_code" in changes or changes.get("switches"):
            # a new dict: JSONB change tracking sees the assignment
            user.preferences = {**(user.preferences or {}), "profile": prefs}
        await self.s.flush()
        return await self.get(user)

    # ---------- the fields ----------

    async def _bio(self, raw: str | None) -> str | None:
        text = " ".join((raw or "").split())  # no line breaks, no runs of spaces
        if not text:
            return None
        await ensure_allowed(self.s, bio=text)  # phone numbers (and labels unless "warn")
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        found = find_label_words(text, words)
        if found:
            raise ContentBlockedError(
                TextCheck(
                    blocked_code=ACCUSATION_BLOCKED,
                    message=_LABEL_MESSAGE.format(word=found[0][0]),
                    label_words=list(dict.fromkeys(w for w, _, _ in found)),
                    spans=[(s, e) for _, s, e in found],
                    suggest="file_claim",
                ),
                "bio",
            )
        return text

    async def _tint(self, code: str | None) -> str | None:
        if code is None:
            return None
        row = await self.s.get(StoreTint, code)
        if row is None or not row.active:
            raise ValidationFailedError("unknown tint", code="invalid_tint")
        return code

    async def _governorate(self, code: str | None) -> str | None:
        if code is None:
            return None
        row = await self.s.get(Governorate, code)
        if row is None or not row.active:
            raise ValidationFailedError("unknown governorate", code="invalid_governorate")
        return code
