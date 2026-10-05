"""What a store says about itself (build map STO-5) and the store lists of the app.

One row per store profile (`store_details`), written only by the store's owner. `PATCH` changes
the fields sent; `null` clears one; every changed field also writes a `store_detail_changes` row
(history over overwrite). Lists (types, categories, governorates, tints, layouts, return rules)
are lookup tables: a code must exist and be active, else `422 unknown_code` with the `field`.

Texts a store writes follow the community rules (no phone number, no label word): the filters of
`services/community/filters.py`, so the answer is the same as in a public post.
"""

import re
import unicodedata
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime
from decimal import Decimal
from itertools import pairwise
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import (
    CategoryRef,
    FaqItem,
    GovernorateRef,
    LabelledRef,
    Labels,
    MediaRef,
    ReturnPolicyRef,
    ShopHours,
    StoreDetailsIn,
    StoreDetailsOut,
    StoreReferenceOut,
    StoreTypeRef,
)
from app.core.crypto import get_crypto
from app.core.errors import ValidationFailedError
from app.models.community import Media
from app.models.ownership import OwnershipPeriod
from app.models.stores import (
    Category,
    DeliveryFeePlan,
    DeliveryMode,
    Governorate,
    ReturnPolicyKind,
    StoreDetailChange,
    StoreDetails,
    StoreLayout,
    StoreTint,
    StoreType,
)
from app.models.users import User
from app.services.community.filters import (
    ContentBlockedError,
    ensure_allowed,
    ensure_one_word_allowed,
)
from app.services.community.present import Presenter
from app.services.my_store import MyStoreRef, StoreNotVerifiedError, require_my_store
from app.services.native_store import NativeStoreService
from app.services.settings import get_setting
from app.services.store_page.slugs import ensure_slug

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
HASHTAG_MIN, HASHTAG_MAX = 2, 40
MAX_SLOTS_PER_DAY = 4
MAPS_URL_MAX = 2000

# The fields of StoreDetailsIn, and the column each one lives in.
COLUMNS = {
    "name": "name",
    "tagline": "tagline",
    "description": "description",
    "store_type": "store_type_code",
    "categories": "category_codes",
    "hashtags": "hashtags",
    "has_shop": "has_shop",
    "shop_address": "shop_address",
    "shop_governorate": "shop_governorate_code",
    "shop_hours": "shop_hours",
    "maps_url": "maps_url",
    "logo_media_id": "logo_media_id",
    "cover_media_id": "cover_media_id",
    "tint": "tint_code",
    "layout": "layout_code",
    "faq": "faq",
    "return_policy": "return_policy_code",
    "return_policy_text": "return_policy_text",
}
LIST_FIELDS = {"categories", "hashtags", "faq"}  # null clears them to an empty list
TEXT_FIELDS = ("name", "tagline", "description", "shop_address", "return_policy_text")
CODE_FIELDS = (  # field, lookup table
    ("store_type", StoreType),
    ("shop_governorate", Governorate),
    ("tint", StoreTint),
    ("layout", StoreLayout),
    ("return_policy", ReturnPolicyKind),
)


class StoreFieldError(ValidationFailedError):
    """422 {"error": {"code", "message", "field"}}: a value of one field is not acceptable."""

    def __init__(self, code: str, message: str, field: str):
        super().__init__(message, code=code)
        self.extra = {"field": field}


def unknown_code(field: str, missing: Iterable[str]) -> StoreFieldError:
    shown = ", ".join(sorted(missing))
    return StoreFieldError("unknown_code", f"unknown or inactive code: {shown}", field)


async def require_codes(session: AsyncSession, model: Any, field: str, codes: Iterable[str]):
    """Every code must be an active row of the lookup table `model` (else 422 unknown_code)."""
    wanted = set(codes)
    if not wanted:
        return
    found = set(
        await session.scalars(
            select(model.code).where(model.code.in_(wanted), model.active.is_(True))
        )
    )
    if wanted - found:
        raise unknown_code(field, wanted - found)


async def ensure_can_write(session: AsyncSession, user: User) -> MyStoreRef:
    """The account's store, for a change: `403 store_not_verified` unless the account owns it.
    A store with a page elsewhere is the page owner's only once verified (an attempt, even
    pending, rejected or expired, proves nothing: it must never rewrite another store's page);
    a store born here is its account's from birth, so its set-up may start before the e-mail
    is confirmed."""
    ref = await require_my_store(session, user)
    if ref.verified:
        return ref
    if ref.kind == "here":
        taken = await session.scalar(
            select(OwnershipPeriod.id)
            .where(
                OwnershipPeriod.profile_id == ref.profile.id,
                OwnershipPeriod.user_id != user.id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
            .limit(1)
        )
        if taken is None:
            return ref
    raise StoreNotVerifiedError("verify the store first")


def to_json(value: Any) -> Any:
    """A value of the change log: UUID and Decimal as strings, nothing lost."""
    if isinstance(value, uuid.UUID | Decimal):
        return str(value)
    if isinstance(value, dict):
        return {k: to_json(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [to_json(v) for v in value]
    return value


# ---------- the rules of each field ----------


def normalise_hashtag(raw: str) -> str:
    """One shop hashtag as stored: no "#", NFKC, case-folded, letters (Arabic included),
    digits and "_" only. Marks (accents typed apart, Arabic vowels) are dropped."""
    text = unicodedata.normalize("NFKC", raw.strip()).lstrip("#").casefold()
    return "".join(c for c in text if c == "_" or c.isalpha() or unicodedata.category(c) == "Nd")


def clean_hashtags(raw: list[str]) -> list[str]:
    """The hashtags as stored (normalised, duplicates merged), or 422 hashtag_invalid."""
    tags: list[str] = []
    for item in raw:
        tag = normalise_hashtag(item)
        if not HASHTAG_MIN <= len(tag) <= HASHTAG_MAX or not any(c.isalpha() for c in tag):
            raise StoreFieldError(
                "hashtag_invalid",
                f"a hashtag has {HASHTAG_MIN} to {HASHTAG_MAX} letters, digits or _ "
                "and at least one letter",
                "hashtags",
            )
        if tag not in tags:
            tags.append(tag)
    return tags


_GOOGLE_HOST = re.compile(r"^(?:www\.|maps\.)?google\.(?:[a-z]{2,3}\.)?[a-z]{2,3}$")
_MAPS_PATH = re.compile(r"^/maps(?:[/@]|$)")


def is_maps_link(url: str) -> bool:
    """A Google Maps link: https, on maps.app.goo.gl, goo.gl/maps or google.<tld>/maps."""
    if not url or len(url) > MAPS_URL_MAX or re.search(r"\s", url):
        return False
    try:
        parts = urlsplit(url)
        host, port = (parts.hostname or "").lower(), parts.port
    except ValueError:
        return False
    if parts.scheme != "https" or parts.username or parts.password or port not in (None, 443):
        return False
    if host == "maps.app.goo.gl":
        return len(parts.path) > 1
    if host in ("goo.gl", "www.goo.gl") or _GOOGLE_HOST.match(host):
        return bool(_MAPS_PATH.match(parts.path))
    return False


_TIME = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def clean_hours(hours: ShopHours) -> dict[str, Any]:
    """The hours as stored (days at the top, `appointment` when true), or 422
    shop_hours_invalid: "HH:MM" pairs, open before close, no overlap in a day."""

    def invalid(why: str) -> StoreFieldError:
        return StoreFieldError("shop_hours_invalid", why, "shop_hours")

    out: dict[str, Any] = {}
    for day in DAYS:
        if day not in hours.days:
            continue
        slots: list[tuple[str, str]] = []
        for slot in hours.days[day]:
            if len(slot) != 2 or not all(_TIME.match(t) for t in slot):
                raise invalid('each slot is ["HH:MM", "HH:MM"] (24 h)')
            if slot[0] >= slot[1]:
                raise invalid("a slot opens before it closes")
            slots.append((slot[0], slot[1]))
        slots.sort()
        if len(slots) > MAX_SLOTS_PER_DAY:
            raise invalid(f"at most {MAX_SLOTS_PER_DAY} slots a day")
        if any(a[1] > b[0] for a, b in pairwise(slots)):
            raise invalid("the slots of a day do not overlap")
        out[day] = [list(s) for s in slots]
    if hours.appointment:
        out["appointment"] = True
    return out


def hours_out(raw: dict[str, Any] | None) -> ShopHours | None:
    if raw is None:
        return None
    return ShopHours(
        days={day: raw[day] for day in DAYS if day in raw},
        appointment=raw.get("appointment") is True,
    )


def _blank(text: str | None) -> str | None:
    """A text as stored: trimmed, without NUL characters (PostgreSQL refuses them in text),
    and nothing but spaces means nothing."""
    text = (text or "").replace(chr(0), "").strip()
    return text or None


# ---------- the service ----------


class StoreDetailsService:
    def __init__(self, session: AsyncSession, presenter: Presenter):
        self.s = session
        self.presenter = presenter

    async def get(self, user: User) -> StoreDetailsOut:
        ref = await require_my_store(self.s, user)
        row = await self.s.get(StoreDetails, ref.profile.id)
        return await self._out(ref.profile.id, row)

    async def update(self, user: User, body: StoreDetailsIn) -> StoreDetailsOut:
        ref = await ensure_can_write(self.s, user)
        profile_id = ref.profile.id
        row = await self.s.get(StoreDetails, profile_id, with_for_update=True)
        old = self._snapshot(row)
        new = await self._validated(user, body, old)
        if "name" in new and new["name"] != old["name"]:
            new["name"] = await self._renamed(ref, new["name"])
        changes = {f: v for f, v in new.items() if v != old[f]}
        if not changes:
            return await self._out(profile_id, row)

        if row is None:
            row = StoreDetails(profile_id=profile_id, owner_user_id=user.id)
            self.s.add(row)
        row.owner_user_id = user.id
        for field, value in changes.items():
            setattr(row, COLUMNS[field], value)
            self.s.add(
                StoreDetailChange(
                    profile_id=profile_id,
                    changed_by=user.id,
                    field=field,
                    old_value=to_json(old[field]),
                    new_value=to_json(value),
                )
            )
        # A verified store with a name gets its page's short name now if it has none yet (kept for
        # good: shared links, QR codes); a store opened later gets it when it opens (store_setup).
        if ref.verified and row.name and await ensure_slug(self.s, row, ref.profile.current_handle):
            self.s.add(
                StoreDetailChange(
                    profile_id=profile_id,
                    changed_by=user.id,
                    field="slug",
                    old_value=None,
                    new_value=row.slug,
                )
            )
        await self.s.flush()
        await self.s.refresh(row)
        return await self._out(profile_id, row)

    # ---------- validation ----------

    async def _renamed(self, ref: MyStoreRef, name: str | None) -> str:
        """A new name: a store born here passes the sign-up's rule again (not close to a
        verified store, its own names left out); a store with a page elsewhere takes its name
        from that page, so changing it here is refused (`422 name_locked`)."""
        if ref.kind != "here":
            raise StoreFieldError(
                "name_locked", "the name comes from the verified page elsewhere", "name"
            )
        return await NativeStoreService(self.s, get_crypto()).check_name(
            name, field="name", exclude_profile_id=ref.profile.id
        )

    async def _validated(
        self, user: User, body: StoreDetailsIn, old: dict[str, Any]
    ) -> dict[str, Any]:
        """The new value of every field sent, normalised and checked. The form of a value is
        always checked; what needs the lists, the settings or the community rules is checked
        only for what changed, so a form sent whole never fails on a text or a code the store
        saved before the rules moved."""
        sent = body.model_fields_set & COLUMNS.keys()
        values: dict[str, Any] = {}
        for field in sent:
            value = getattr(body, field)
            values[field] = [] if value is None and field in LIST_FIELDS else value

        for field in TEXT_FIELDS:  # trimmed, nothing but spaces = cleared
            if field in values:
                values[field] = _blank(values[field])
        if values.get("name") is not None and len(values["name"]) < 2:
            raise StoreFieldError("invalid_input", "the name has at least 2 letters", "name")
        if "categories" in values:
            values["categories"] = list(dict.fromkeys(values["categories"]))
        if "hashtags" in values:
            values["hashtags"] = clean_hashtags(values["hashtags"])
        if "faq" in values:
            values["faq"] = self._clean_faq(values["faq"])
        if values.get("shop_hours") is not None:
            values["shop_hours"] = clean_hours(values["shop_hours"])
        if "maps_url" in values:
            values["maps_url"] = _blank(values["maps_url"])  # an emptied field clears it
        if values.get("maps_url") is not None:
            url = values["maps_url"]
            if not is_maps_link(url):
                raise StoreFieldError(
                    "maps_link_invalid", "paste a Google Maps link (https)", "maps_url"
                )
            values["maps_url"] = url

        # a ready return rule and the store's own words exclude each other
        code, words = values.get("return_policy"), values.get("return_policy_text")
        if code is not None and words is not None:
            raise StoreFieldError(
                "return_policy_conflict",
                "pick a ready return rule or write your own, not both",
                "return_policy",
            )
        if code is not None:
            values["return_policy_text"] = None
        elif words is not None:
            values["return_policy"] = None

        changed = {f for f, v in values.items() if v != old[f]}
        await self._check_changes(user, values, old, changed)
        return values

    @staticmethod
    def _clean_faq(items: list[FaqItem]) -> list[dict[str, str]]:
        out = []
        for item in items:
            question, answer = _blank(item.question) or "", _blank(item.answer) or ""
            if len(question) < 3 or len(answer) < 3:
                raise StoreFieldError(
                    "invalid_input", "a question and its answer have at least 3 characters", "faq"
                )
            out.append({"question": question, "answer": answer})
        return out

    async def _check_changes(
        self, user: User, values: dict[str, Any], old: dict[str, Any], changed: set[str]
    ) -> None:
        """The checks of what changed: lengths from the settings, codes of the lists, the
        community rules on the texts, the pictures."""
        if "name" in changed and values["name"] is not None:
            max_name = int(await get_setting(self.s, "store_name_max_length"))
            if len(values["name"]) > max_name:
                raise StoreFieldError(
                    "name_too_long", f"the name has at most {max_name} characters", "name"
                )
        if "hashtags" in changed:
            max_tags = int(await get_setting(self.s, "store_hashtags_max"))
            if len(values["hashtags"]) > max_tags:
                raise StoreFieldError(
                    "too_many_hashtags", f"at most {max_tags} hashtags for a shop", "hashtags"
                )
        if "faq" in changed:
            max_items = int(await get_setting(self.s, "store_faq_max"))
            if len(values["faq"]) > max_items:
                raise StoreFieldError(
                    "too_many_faq", f"at most {max_items} questions in the FAQ", "faq"
                )

        for field, model in CODE_FIELDS:
            if field in changed and values[field] is not None:
                await require_codes(self.s, model, field, [values[field]])
        if "categories" in changed:
            new_codes = [c for c in values["categories"] if c not in old["categories"]]
            await require_codes(self.s, Category, "categories", new_codes)

        await self._check_texts(values, old, changed)
        for field in ("logo_media_id", "cover_media_id"):
            if field in changed and values[field] is not None:
                await self._require_my_picture(user, field, values[field])

    async def _check_texts(
        self, values: dict[str, Any], old: dict[str, Any], changed: set[str]
    ) -> None:
        """The community rules on the texts that changed (one call: the rules are read once)."""
        texts: dict[str, str | None] = {}
        where: dict[str, tuple[str, int | None]] = {}
        for field in TEXT_FIELDS:
            if field in changed and values[field]:
                texts[field] = values[field]
                where[field] = (field, None)
        for i, tag in enumerate(values.get("hashtags") or []):
            if "hashtags" in changed and tag not in old["hashtags"]:
                # one glued word: phone numbers and label words hide inside it
                try:
                    await ensure_one_word_allowed(self.s, "hashtags", tag)
                except ContentBlockedError as exc:
                    exc.extra["index"] = i
                    raise
        for i, item in enumerate(values.get("faq") or []):
            if "faq" in changed and item not in old["faq"]:
                for part in ("question", "answer"):
                    texts[f"faq[{i}].{part}"] = item[part]
                    where[f"faq[{i}].{part}"] = ("faq", i)
        if not texts:
            return
        try:
            await ensure_allowed(self.s, **texts)
        except ContentBlockedError as exc:
            field, index = where[exc.extra["field"]]
            exc.extra["field"] = field
            if index is not None:
                exc.extra["index"] = index
            raise

    async def _require_my_picture(self, user: User, field: str, media_id: uuid.UUID) -> None:
        media = await self.s.get(Media, media_id)
        if media is None or media.uploader_user_id != user.id or media.status != "ready":
            raise StoreFieldError(
                "media_not_found",
                "upload the picture first (POST /media/uploads, then complete)",
                field,
            )

    # ---------- reading ----------

    def _snapshot(self, row: StoreDetails | None) -> dict[str, Any]:
        """Every field as the API names it (the empty values while nothing is saved)."""
        if row is None:
            return {f: ([] if f in LIST_FIELDS else None) for f in COLUMNS}
        return {f: getattr(row, column) for f, column in COLUMNS.items()}

    async def _out(self, profile_id: uuid.UUID, row: StoreDetails | None) -> StoreDetailsOut:
        data = self._snapshot(row)
        pictures = await self._pictures(data["logo_media_id"], data["cover_media_id"])
        return StoreDetailsOut(
            profile_id=profile_id,
            name=data["name"],
            tagline=data["tagline"],
            description=data["description"],
            store_type=data["store_type"],
            categories=list(data["categories"]),
            hashtags=list(data["hashtags"]),
            has_shop=data["has_shop"],
            shop_address=data["shop_address"],
            shop_governorate=data["shop_governorate"],
            shop_hours=hours_out(data["shop_hours"]),
            maps_url=data["maps_url"],
            logo=pictures.get(data["logo_media_id"]),
            cover=pictures.get(data["cover_media_id"]),
            tint=data["tint"],
            layout=data["layout"],
            faq=[FaqItem(**item) for item in data["faq"]],
            return_policy=data["return_policy"],
            return_policy_text=data["return_policy_text"],
            updated_at=row.updated_at if row is not None else None,
        )

    async def _pictures(self, *media_ids: uuid.UUID | None) -> dict[uuid.UUID, MediaRef]:
        """The logo / cover as {id, url}: the community's short-lived picture URL."""
        ids = {m for m in media_ids if m is not None}
        if not ids:
            return {}
        rows = list(
            await self.s.scalars(select(Media).where(Media.id.in_(ids), Media.status == "ready"))
        )
        shown = await self.presenter.media(rows)
        return {m.id: MediaRef(id=m.id, url=m.url) for m in shown if m.url}


# ---------- the store lists (GET /reference/stores) ----------


def _labels(row: Any, prefix: str = "name") -> Labels:
    return Labels(
        fr=getattr(row, f"{prefix}_fr"),
        ar=getattr(row, f"{prefix}_ar"),
        en=getattr(row, f"{prefix}_en"),
    )


async def _active(session: AsyncSession, model: Any) -> list[Any]:
    return list(
        await session.scalars(
            select(model).where(model.active.is_(True)).order_by(model.sort, model.code)
        )
    )


async def store_reference(session: AsyncSession) -> StoreReferenceOut:
    """The lists of the set-up and of the store pages: active rows, in their order."""
    types = []
    for t in await _active(session, StoreType):
        hints = (t.hint_fr, t.hint_ar, t.hint_en)
        hint = None
        if any(hints):
            hint = Labels(fr=t.hint_fr or "", ar=t.hint_ar or "", en=t.hint_en or "")
        types.append(StoreTypeRef(code=t.code, name=_labels(t), hint=hint))
    return StoreReferenceOut(
        store_types=types,
        categories=[
            CategoryRef(code=c.code, name=_labels(c), parent=c.parent_code)
            for c in await _active(session, Category)
        ],
        governorates=[
            GovernorateRef(code=g.code, name=_labels(g), region=g.region, lat=g.lat, lng=g.lng)
            for g in await _active(session, Governorate)
        ],
        return_policies=[
            ReturnPolicyRef(code=r.code, title=_labels(r), text=_labels(r, "text"))
            for r in await _active(session, ReturnPolicyKind)
        ],
        delivery_modes=[
            LabelledRef(code=m.code, name=_labels(m)) for m in await _active(session, DeliveryMode)
        ],
        fee_plans=[
            LabelledRef(code=p.code, name=_labels(p))
            for p in await _active(session, DeliveryFeePlan)
        ],
        tints=[t.code for t in await _active(session, StoreTint)],
        layouts=[x.code for x in await _active(session, StoreLayout)],
        limits={
            "hashtags_max": int(await get_setting(session, "store_hashtags_max")),
            "tagline_min_length": int(await get_setting(session, "store_tagline_min_length")),
            "returns_text_min_length": int(
                await get_setting(session, "store_returns_text_min_length")
            ),
            "name_max_length": int(await get_setting(session, "store_name_max_length")),
            "faq_max": int(await get_setting(session, "store_faq_max")),
            "name_min_length": int(await get_setting(session, "store_name_min_length")),
            # the delivery step's ready choices start from these fees (DT)
            "default_flat_fee": int(await get_setting(session, "store_default_flat_fee")),
            "default_south_fee": int(await get_setting(session, "store_default_south_fee")),
            # a store born here starts with a cap on orders (the set-up's note under "Ouvrir")
            "native_open_orders_max": int(
                await get_setting(session, "native_store_open_orders_max")
            ),
            "native_finished_orders_to_unlock": int(
                await get_setting(session, "native_store_finished_orders_to_unlock")
            ),
        },
    )
