"""Admin tools. Every change is written to the audit log.

- users: find by phone, full profile, reveal the full number (audited), roles,
  sign out everywhere
- settings: every threshold, editable live (type-checked against its default,
  with minimums where 0 would break the app)
- configuration tables: claim types, outcomes, evidence kinds
- dashboard stats + charts (per day), audit log, background jobs (retry)
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import delete, func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.tz import TIMEZONE, TUNIS
from app.models.claims import (
    Claim,
    ClaimOutcome,
    ClaimType,
    Evidence,
    EvidenceKind,
    Redaction,
)
from app.models.credibility import ReporterCredibility
from app.models.identity import Identifier
from app.models.ownership import OwnershipChallenge
from app.models.system import AuditLog, Lookup, OutboxJob, Setting
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.credibility import score_of as credibility_score
from app.services.identity.normalize import normalize_phone
from app.services.identity.service import IdentityService
from app.services.lookup_words import (
    apply_words,
    check_words,
    merge_legacy_description,
    words_input,
)
from app.services.native_store import shown_valid_until
from app.services.outbox import HANDLERS
from app.services.ownership import OwnershipService
from app.services.sanctions import SanctionService, active_kinds, revoke_all_sessions
from app.services.settings import DEFAULTS, default_of

ROLES = ("user", "moderator", "admin")

# Settings where a too-small value breaks the app (division by zero, no window at all).
SETTING_MINIMUMS: dict[str, float] = {
    "score_saturation": 0.1,
    "score_half_life_days": 1,
    "corroboration_min_reporters": 1,
    "strikes_to_suspend_filing": 1,
    "strike_suspension_days": 1,
    "default_response_window_days": 1,
    "moderation_assignment_minutes": 1,
    "thread_max_rounds_per_side": 1,
    "thread_turn_window_days": 1,
    "claim_min_photos": 1,
    # claim window: 0 drafts would turn the saving off, a 0 KB draft could hold nothing
    "claim_drafts_max": 1,
    "claim_draft_max_kb": 1,
    "reporter_masks_max_boxes": 1,
    "dispute_moved_notice_hours": 1,
    "home_info_days": 1,
    "home_info_max": 1,
    "home_quote_chars": 20,
    "home_week_cache_seconds": 1,  # 0 would be refused by Redis (an expiry of 0)
    "home_news_max_items": 1,
    "home_following_max_stores": 1,
    "appeal_window_days": 1,
    "ownership_challenge_ttl_hours": 1,
    "ownership_valid_days": 1,
    "evidence_upload_url_ttl_seconds": 60,
    "evidence_max_image_mb": 1,
    "evidence_max_video_mb": 1,
    "evidence_max_pdf_mb": 1,
    "video_keyframes": 1,  # a video keeps a still frame at least
    "video_keyframe_max_side": 64,
    "video_max_seconds_scanned": 1,
    "store_photos_per_snapshot": 1,
    "carrier_stats_min_orders": 1,
    "carrier_stats_min_stores": 1,
    # catalogue: a product needs a photo, a name that can be read, a grid cell, a description
    # line; 0 hashtags stays allowed (= none), 0 for the low-stock mark means "never"
    "product_photos_max": 1,
    "product_name_max": 10,
    "product_description_max": 50,
    "product_facts_max": 1,
    "product_variants_max": 1,
    # Vérifier: 0 rows / 0 checks would empty the page; a share code needs enough characters
    "lookup_report_rows": 1,
    "my_checks_recent_max": 1,
    "my_checks_followed_max": 1,
    "check_share_per_ip_per_hour": 1,
    "check_share_code_length": 6,
    # 0 would lock everyone out of sign-in / the trust card check
    "otp_per_phone_10min": 1,
    "otp_per_phone_day": 1,
    "otp_per_ip_hour": 1,
    "card_checks_per_ip_per_hour": 1,
    # 0 would delete pictures while people are still writing their post
    "community_media_orphan_hours": 1,
    "community_media_unattached_days": 1,
    # community proposals, animateurs, week and subjects (0 stays allowed where it means "off":
    # proposals per week, pins, hides per day)
    "community_proposal_name_min_chars": 1,
    "community_proposal_description_min_chars": 1,
    "community_animateurs_max": 1,
    "community_hidden_lines_max": 1,
    "community_subjects_max": 1,
    "community_subjects_min_posts": 1,
    "community_subjects_max_days": 1,
    "community_subjects_scan_max": 1,
    "community_for_you_max_items": 1,
    # shared disputes, post follows, reply files (files per reply stays free to be 0 = no files)
    "community_dispute_store_replies_pinned": 1,
    "community_post_follows_per_hour": 1,
    "community_media_file_max_mb": 1,
    # the Marché: a page, a strip, a comment that can hold a word, an alert that can be kept
    # (0 stays allowed where it means off: product posts of a store per day, other products, the
    # stores listed in a search, the price-drop mark)
    "market_page_size": 1,
    "market_recent_count": 1,
    "market_comments_page_size": 1,
    "market_search_stores_scan": 1,
    "market_photo_search_max": 1,
    "product_comment_max": 1,
    "product_alerts_max": 1,
    # orders on the Marché: a window of 0 would cancel every order at once or never close it; a
    # basket holds a line, a line holds a unit (0 days of contact access stays allowed: none)
    "order_confirm_hours": 1,
    "order_auto_received_days": 1,
    "pickup_hold_days": 1,
    "order_outcome_days": 1,
    "missed_deliveries_limit": 1,
    "basket_max_lines": 1,
    "basket_line_quantity_max": 1,
    # the store's orders: one order in a go, one confirmed order on the packing list
    "store_orders_bulk_max": 1,
    "store_orders_packing_max": 1,
    # the Commandes board: a column shows a card at least, "Terminées" counts a day at least
    # (0 cards in "Terminées" stays allowed: none shown)
    "orders_board_column_max": 1,
    "orders_board_done_days": 1,
    # the saved page: a member keeps at least one list (the lists exist)
    "saved_lists_max": 1,
    # saved searches: 0 hours would alert a search at every run (0 searches stays allowed: none)
    "saved_search_alert_hours": 1,
    "saved_watch_history_max": 2,
}
# Settings that are fractions (0..1).
SETTING_FRACTIONS = {
    "credibility_start",
    "credibility_min_established",
    "credibility_gain_upheld",
    "credibility_gain_resolved",
    "image_similarity_staff",
    "image_similarity_public",
    "image_face_score_min",
    "image_face_nms_iou",
    # communities
    "community_new_account_limit_factor",
    # AI: confidences, shares and thresholds
    "ai_assistant_intent_threshold",
    "ai_holdout_fraction",
    "ai_activation_tolerance",
    "ai_similar_min_score",
    "ai_silver_label_weight",
    "ai_teacher_trust_agreement",
    "ai_teacher_trust_confidence",
    "ai_teacher_sample_rate",
    "ai_fast_track_threshold",
    "ai_type_confidence_min",
    "ai_min_reporter_credibility",
    "ai_accusation_flag_threshold",
    "ai_watch_ring_concentration",
}
# Text settings with a fixed set of values (for an object: each of its values).
SETTING_CHOICES: dict[str, tuple[str, ...]] = {
    "community_label_words_action": ("block", "warn"),
    "feed_top_default_period": ("day", "week", "month", "all"),
    "ai_task_risk": ("low", "medium", "high"),
    "image_face_detector": ("yunet", "haar"),
}

_KINDS = {"bool": "true or false", "number": "a number", "text": "a text", "list": "a list"}


def _kind(v: Any) -> str:
    if isinstance(v, bool):
        return "bool"
    if isinstance(v, int | float):
        return "number"
    if isinstance(v, str):
        return "text"
    if isinstance(v, list):
        return "list"
    if isinstance(v, dict):
        return "object"
    return type(v).__name__


def shape_problem(value: Any, default: Any, where: str) -> str | None:
    """Why `value` can't replace `default` (None: it can). Same kind at every level
    (number, true/false, text, list, object); texts not blank; a number can't be
    negative where the default isn't. List items are checked against the default's
    first item. Object keys: a known key against its own default, a new key (e.g. a new
    AI provider) against the default's first value; an empty default object takes plain
    values (text, number, true/false)."""
    want, got = _kind(default), _kind(value)
    if want != got:
        return f"{where} expects {_KINDS.get(want, 'an object')}"
    if want == "text" and not value.strip():
        return f"{where} can't be empty"
    if want == "number" and value < 0 <= default:
        return f"{where} can't be negative"
    if want == "list":
        for i, item in enumerate(value):
            problem = (
                shape_problem(item, default[0], f"{where}[{i}]")
                if default
                else _plain_problem(item, f"{where}[{i}]")
            )
            if problem:
                return problem
    if want == "object":
        first = next(iter(default.values()), None)
        for k, item in value.items():
            if not k.strip():
                return f"{where} has an empty key"
            template = default.get(k, first)
            problem = (
                shape_problem(item, template, f"{where}.{k}")
                if k in default or default
                else _plain_problem(item, f"{where}.{k}")
            )
            if problem:
                return problem
    return None


def _plain_problem(value: Any, where: str) -> str | None:
    if _kind(value) not in ("bool", "number", "text"):
        return f"{where} expects a text, a number or true/false"
    if isinstance(value, str) and not value.strip():
        return f"{where} can't be empty"
    return None


@dataclass
class UserProfile:
    user: User
    phone_display: str
    claims_filed: dict[str, int]
    claims_against: int
    active_sanctions: list[str]
    sanctions: list[UserSanction]
    credibility: float = 0.5
    strikes: int = 0
    stores: list[dict] = field(default_factory=list)


class AdminService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    # ---------- users ----------

    async def find_user(self, phone: str) -> User:
        ident = await self.identity.find("phone", normalize_phone(phone))
        user = (
            await self.s.scalar(select(User).where(User.phone_identifier_id == ident.id))
            if ident
            else None
        )
        if user is None:
            raise NotFoundError("no account with this number")
        return user

    async def profile(self, user_id: uuid.UUID) -> UserProfile:
        user = await self.s.get(User, user_id)
        if user is None:
            raise NotFoundError("user not found")
        phone = await self.s.get_one(Identifier, user.phone_identifier_id)
        filed = dict(
            (
                await self.s.execute(
                    select(Claim.status, func.count())
                    .where(Claim.claimant_user_id == user.id)
                    .group_by(Claim.status)
                )
            ).all()
        )
        against = await self.s.scalar(
            select(func.count())
            .select_from(Claim)
            .where(Claim.target_identifier_id == user.phone_identifier_id)
        )
        stores = [
            {
                "platform": v.profile.platform_code,
                "handle": v.profile.current_handle,
                "url": v.profile.url,
                "valid_until": shown_valid_until(v.period.verification_kind, v.period.valid_until),
                "verification_kind": v.period.verification_kind,
            }
            for v in await OwnershipService(self.s, self.crypto).my_stores(user, active_only=False)
        ]
        cred = await self.s.get(ReporterCredibility, user.id)
        return UserProfile(
            user=user,
            phone_display=phone.display_hint,
            claims_filed=filed,
            claims_against=against or 0,
            active_sanctions=sorted(await active_kinds(self.s, user.id)),
            sanctions=await SanctionService(self.s, self.redis).for_user(user.id),
            stores=stores,
            credibility=cred.score if cred else await credibility_score(self.s, user.id),
            strikes=cred.strikes if cred else 0,
        )

    async def reveal_phone(self, admin: User, user_id: uuid.UUID) -> str:
        user = await self.s.get(User, user_id)
        if user is None:
            raise NotFoundError("user not found")
        phone = await self.s.get_one(Identifier, user.phone_identifier_id)
        audit(self.s, admin.id, "user.reveal_phone", "user", user.id)
        await self.s.flush()
        return self.identity.reveal(phone)

    async def set_role(self, admin: User, user_id: uuid.UUID, role: str) -> User:
        if role not in ROLES:
            raise ValidationFailedError(f"unknown role: {role}", code="invalid_role")
        user = await self.s.get(User, user_id, with_for_update=True)
        if user is None:
            raise NotFoundError("user not found")
        if user.role_code == "admin" and role != "admin":
            admins = await self.s.scalar(
                select(func.count())
                .select_from(User)
                .where(User.role_code == "admin", User.status == "active")
            )
            if admins <= 1:
                raise AppError("there must always be at least one admin", code="last_admin")
        old = user.role_code
        user.role_code = role
        # New permissions take effect at next sign-in; revoke so it's immediate.
        await revoke_all_sessions(self.s, self.redis, user.id, "role_changed")
        audit(self.s, admin.id, "user.set_role", "user", user.id, {"from": old, "to": role})
        await self.s.flush()
        return user

    async def sign_out_everywhere(self, admin: User, user_id: uuid.UUID) -> int:
        if await self.s.get(User, user_id) is None:
            raise NotFoundError("user not found")
        n = await revoke_all_sessions(self.s, self.redis, user_id, "admin_signout")
        audit(self.s, admin.id, "user.sign_out_everywhere", "user", user_id, {"sessions": n})
        await self.s.flush()
        return n

    # ---------- settings ----------

    async def list_settings(self) -> list[dict[str, Any]]:
        rows = {r.key: r for r in await self.s.scalars(select(Setting))}
        return [
            {
                "key": key,
                "value": rows[key].value if key in rows else default,
                "default": default,
                "overridden": key in rows,
                "updated_at": rows[key].updated_at if key in rows else None,
            }
            for key, default in sorted((key, default_of(key)) for key in DEFAULTS)
        ]

    async def set_setting(self, admin: User, key: str, value: Any) -> None:
        if key not in DEFAULTS:
            raise NotFoundError(f"unknown setting: {key}")
        default = DEFAULTS[key]
        problem = shape_problem(value, default, key)
        if problem:
            raise ValidationFailedError(problem, code="invalid_setting")
        if isinstance(default, list) and all(isinstance(v, str) for v in value):
            value = list(dict.fromkeys(v.strip().lower() for v in value))
        if isinstance(default, (int, float)) and not isinstance(default, bool):
            low = SETTING_MINIMUMS.get(key, 0)
            if value < low:
                raise ValidationFailedError(f"{key} must be at least {low}", code="invalid_setting")
            if key in SETTING_FRACTIONS and value > 1:
                raise ValidationFailedError(
                    f"{key} must be between 0 and 1", code="invalid_setting"
                )
        if key in SETTING_CHOICES:
            allowed = SETTING_CHOICES[key]
            values = value.values() if isinstance(value, dict) else [value]
            if any(v not in allowed for v in values):
                raise ValidationFailedError(
                    f"{key}: use one of {', '.join(allowed)}", code="invalid_setting"
                )
        row = await self.s.get(Setting, key)
        old = row.value if row else default
        if row is None:
            self.s.add(Setting(key=key, value=value, updated_by=admin.id))
        else:
            row.value, row.updated_by = value, admin.id
        audit(self.s, admin.id, "setting.set", "setting", key, {"from": old, "to": value})
        await self.s.flush()

    async def reset_setting(self, admin: User, key: str) -> None:
        row = await self.s.get(Setting, key)
        if row is None:
            return
        audit(self.s, admin.id, "setting.reset", "setting", key, {"from": row.value})
        await self.s.delete(row)
        await self.s.flush()

    # ---------- configuration tables ----------

    async def upsert_claim_type(self, admin: User, code: str, data: dict[str, Any]) -> ClaimType:
        """`data`: the row's fields plus its words (`name`, `descriptions`, the older
        `description` = English); a new type needs every word (lookup_words)."""
        given = _jsonable(data)
        data = dict(data)
        name, descriptions = words_input(data)
        await check_words(self.s, name, descriptions)
        kinds = set(await self.s.scalars(select(EvidenceKind.code)))
        for group in data.get("required_evidence") or []:
            unknown = set(group) - kinds
            if not group or unknown:
                raise ValidationFailedError(
                    f"unknown evidence kinds: {sorted(unknown) or 'empty group'}",
                    code="invalid_required_evidence",
                )
        ctype = await self.s.get(ClaimType, code)
        created = ctype is None
        if created:
            missing = {"direction", "required_evidence"} - data.keys()
            if missing:
                raise ValidationFailedError(f"missing: {sorted(missing)}", code="invalid_input")
            ctype = ClaimType(code=code)
        for k, v in data.items():
            setattr(ctype, k, v)
        apply_words(ctype, name, descriptions, creating=created)
        if created:
            self.s.add(ctype)
        audit(
            self.s,
            admin.id,
            "claim_type.create" if created else "claim_type.update",
            "claim_type",
            code,
            given,
        )
        await self.s.flush()
        return ctype

    async def update_outcome(self, admin: User, code: str, data: dict[str, Any]) -> ClaimOutcome:
        """`data`: weights, `active` and the words (`name`, `descriptions`, the older
        `description` = English). Outcomes come with the code: none is created here."""
        outcome = await self.s.get(ClaimOutcome, code)
        if outcome is None:
            raise NotFoundError("outcome not found")
        given = _jsonable(data)
        data = dict(data)
        name, descriptions = words_input(data)
        await check_words(self.s, name, descriptions)
        for k, v in data.items():
            setattr(outcome, k, v)
        apply_words(outcome, name, descriptions, creating=False)
        audit(self.s, admin.id, "claim_outcome.update", "claim_outcome", code, given)
        await self.s.flush()
        return outcome

    async def upsert_evidence_kind(
        self,
        admin: User,
        code: str,
        description: str | None,
        active: bool | None,
        *,
        name: dict[str, str | None] | None = None,
        descriptions: dict[str, str | None] | None = None,
    ) -> EvidenceKind:
        """A new kind needs its name and description in every language (lookup_words);
        `description` is the English description (the older field)."""
        descriptions = merge_legacy_description(descriptions, description)
        await check_words(self.s, name, descriptions)
        kind = await self.s.get(EvidenceKind, code)
        created = kind is None
        if kind is None:
            kind = EvidenceKind(code=code)
        apply_words(kind, name, descriptions, creating=created)
        if active is not None:
            kind.active = active
        if created:
            self.s.add(kind)
        detail: dict[str, Any] = {"description": description, "active": active}
        if name is not None:
            detail["name"] = name
        if descriptions is not None:
            detail["descriptions"] = descriptions
        audit(self.s, admin.id, "evidence_kind.upsert", "evidence_kind", code, detail)
        await self.s.flush()
        return kind

    # ---------- dashboard ----------

    async def stats(self) -> dict[str, Any]:
        now = datetime.now(UTC)

        async def count(stmt) -> int:
            return int(await self.s.scalar(stmt) or 0)

        def grouped(col, where=None):
            stmt = select(col, func.count()).group_by(col)
            return stmt.where(where) if where is not None else stmt

        return {
            "users": {
                "total": await count(select(func.count()).select_from(User)),
                "new_7d": await count(
                    select(func.count())
                    .select_from(User)
                    .where(User.created_at > now - timedelta(days=7))
                ),
                "by_role": dict((await self.s.execute(grouped(User.role_code))).all()),
                "suspended": await count(
                    select(func.count()).select_from(User).where(User.status == "suspended")
                ),
            },
            "claims": {
                "by_status": dict((await self.s.execute(grouped(Claim.status))).all()),
                "new_7d": await count(
                    select(func.count())
                    .select_from(Claim)
                    .where(Claim.created_at > now - timedelta(days=7))
                ),
            },
            "queues": {
                "claims_to_review": await count(
                    select(func.count()).select_from(Claim).where(Claim.status == "submitted")
                ),
                "stores_to_review": await count(
                    select(func.count())
                    .select_from(OwnershipChallenge)
                    .where(OwnershipChallenge.status == "pending_review")
                ),
                "claims_waiting_for_evidence": await count(
                    select(func.count())
                    .select_from(Claim)
                    .where(
                        Claim.status == "submitted", Claim.more_evidence_requested_at.is_not(None)
                    )
                ),
                "claims_disputed": await count(
                    select(func.count()).select_from(Claim).where(Claim.status == "disputed")
                ),
                "evidence_failed": await count(
                    select(func.count())
                    .select_from(Evidence)
                    .where(Evidence.processing_status == "failed")
                ),
                # Jobs the worker will run (a handler exists).
                "jobs_waiting": await count(
                    select(func.count())
                    .select_from(OutboxJob)
                    .where(OutboxJob.dispatched_at.is_(None), OutboxJob.job_type.in_(HANDLERS))
                ),
                # No handler registered for their type (yet): they wait, never lost.
                "jobs_parked": await count(
                    select(func.count())
                    .select_from(OutboxJob)
                    .where(OutboxJob.dispatched_at.is_(None), OutboxJob.job_type.not_in(HANDLERS))
                ),
                "jobs_failing": await count(
                    select(func.count())
                    .select_from(OutboxJob)
                    .where(OutboxJob.last_error.is_not(None))
                ),
            },
            "lookups_24h": dict(
                (
                    await self.s.execute(
                        grouped(Lookup.query_type, Lookup.created_at > now - timedelta(days=1))
                    )
                ).all()
            ),
            "active_sanctions": await count(
                select(func.count())
                .select_from(UserSanction)
                .where(UserSanction.lifted_at.is_(None))
            ),
        }

    async def timeseries(self, days: int) -> dict[str, Any]:
        """Charts: per (Tunisian) day over the last `days` days, plus totals for the
        claims filed in that period. Counts only, never people."""
        tz = TUNIS
        first = datetime.now(tz).date() - timedelta(days=days - 1)
        since = datetime.combine(first, time.min, tz)

        def day(col):
            return func.date(func.timezone(literal_column(f"'{TIMEZONE}'"), col))

        async def per_day(col, *where) -> dict[date, int]:
            d = day(col)
            rows = await self.s.execute(
                select(d, func.count()).where(col >= since, *where).group_by(d)
            )
            return dict(rows.all())

        filed = await per_day(Claim.created_at)
        approved = await per_day(AuditLog.created_at, AuditLog.action == "claim.approve")
        lookups = await per_day(Lookup.created_at)
        closed_day = day(Claim.outcome_set_at)
        closed: dict[date, dict[str, int]] = {}
        for d, category, n in await self.s.execute(
            select(closed_day, ClaimOutcome.category, func.count())
            .join(ClaimOutcome, ClaimOutcome.code == Claim.outcome_code)
            .where(Claim.outcome_set_at >= since)
            .group_by(closed_day, ClaimOutcome.category)
        ):
            closed.setdefault(d, {})[category] = n
        categories = ("resolved", "unanswered", "contested", "dismissed")
        series = []
        for i in range(days):
            d = first + timedelta(days=i)
            series.append(
                {
                    "date": d.isoformat(),
                    "claims_filed": filed.get(d, 0),
                    "claims_approved": approved.get(d, 0),
                    "claims_closed": {c: closed.get(d, {}).get(c, 0) for c in categories},
                    "lookups": lookups.get(d, 0),
                }
            )

        async def totals(col, empty: str) -> dict[str, int]:
            rows = await self.s.execute(
                select(col, func.count()).where(Claim.created_at >= since).group_by(col)
            )
            return {(k or empty): n for k, n in rows.all()}

        hours = await self.s.scalar(
            select(
                func.avg(func.extract("epoch", Claim.reviewed_at - Claim.created_at)) / 3600
            ).where(Claim.created_at >= since, Claim.reviewed_at.is_not(None))
        )
        return {
            "days": days,
            "from": first.isoformat(),
            "timezone": TIMEZONE,
            "series": series,
            "totals": {
                "claims_filed": sum(filed.values()),
                "by_type": await totals(Claim.claim_type_code, "unclassified"),
                "by_platform": await totals(Claim.platform_code, "unknown"),
                "by_direction": await totals(Claim.direction, "unknown"),
                "avg_hours_to_first_moderation": round(float(hours), 1)
                if hours is not None
                else None,
            },
        }

    async def audit_log(
        self,
        *,
        actor_id: uuid.UUID | None,
        action_prefix: str | None,
        target_id: str | None,
        before: datetime | None,
        limit: int,
    ) -> list[AuditLog]:
        stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
        if actor_id:
            stmt = stmt.where(AuditLog.actor_id == actor_id)
        if action_prefix:
            stmt = stmt.where(AuditLog.action.startswith(action_prefix))
        if target_id:
            stmt = stmt.where(AuditLog.target_id == target_id)
        if before:
            stmt = stmt.where(AuditLog.created_at < before)
        return list(await self.s.scalars(stmt))

    # ---------- background jobs ----------

    async def jobs(self, state: str, limit: int) -> list[OutboxJob]:
        """waiting: the worker will run them; parked: no handler registered for the type;
        failing: the last enqueue or run failed (see last_error)."""
        stmt = select(OutboxJob).order_by(OutboxJob.created_at.desc()).limit(limit)
        undispatched = OutboxJob.dispatched_at.is_(None)
        if state == "waiting":
            stmt = stmt.where(undispatched, OutboxJob.job_type.in_(HANDLERS))
        elif state == "parked":
            stmt = stmt.where(undispatched, OutboxJob.job_type.not_in(HANDLERS))
        elif state == "failing":
            stmt = stmt.where(OutboxJob.last_error.is_not(None))
        return list(await self.s.scalars(stmt))

    async def retry_job(self, admin: User, job_id: uuid.UUID) -> OutboxJob:
        """Send a failing job again: one that never reached the queue (Redis was down)
        or that failed in the worker (even after its automatic retries)."""
        job = await self.s.get(OutboxJob, job_id, with_for_update=True)
        if job is None:
            raise NotFoundError("job not found")
        if job.dispatched_at is not None:
            raise AppError("already sent to the worker", code="already_dispatched")
        job.last_error = None
        audit(self.s, admin.id, "job.retry", "outbox", job.id, {"job_type": job.job_type})
        await self.s.flush()
        return job

    async def reprocess_evidence(self, admin: User, evidence_id: uuid.UUID) -> Evidence:
        """Run metadata / fingerprint / face suggestions again (e.g. after a failure)."""
        ev = await self.s.get(Evidence, evidence_id, with_for_update=True)
        if ev is None or ev.status != "uploaded":
            raise NotFoundError("evidence not found")
        ev.processing_status = "pending"
        # Undecided detector suggestions would be duplicated by the new run.
        await self.s.execute(
            delete(Redaction).where(
                Redaction.evidence_id == ev.id,
                Redaction.status == "suggested",
                Redaction.source != "moderator",
            )
        )
        self.s.add(OutboxJob(job_type="evidence.uploaded", payload={"evidence_id": str(ev.id)}))
        audit(self.s, admin.id, "evidence.reprocess", "evidence", ev.id)
        await self.s.flush()
        return ev


def _jsonable(data: dict[str, Any]) -> dict[str, Any]:
    return {
        k: (v if isinstance(v, (str, int, float, bool, list, dict, type(None))) else str(v))
        for k, v in data.items()
    }


def require_admin(user: User) -> None:
    if user.role_code != "admin":
        raise ForbiddenError("admin only", code="admin_only")
