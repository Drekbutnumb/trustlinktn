"""Admin-only endpoints. Every change is audited."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Path, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.api.deps import DbSession, RedisDep, require_role
from app.api.v1.reference import LookupNameIn, WordedOut
from app.core.crypto import get_crypto
from app.core.errors import AppError
from app.models.claims import ClaimOutcome, ClaimType, EvidenceKind
from app.models.commerce import Carrier, CarrierRepresentative
from app.models.system import AuditLog, OutboxJob
from app.models.users import User, UserSanction
from app.services.admin import AdminService, UserProfile
from app.services.audit import audit
from app.services.identity.normalize import normalize_phone
from app.services.messaging import get_whatsapp_sender

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
Admin = Annotated[User, Depends(require_role("admin"))]


def get_admin_service(session: DbSession, redis: RedisDep) -> AdminService:
    return AdminService(session, redis, get_crypto())


Service = Annotated[AdminService, Depends(get_admin_service)]
# Codes of lookup tables (claim types, evidence kinds): short, lowercase, stable.
Code = Annotated[str, Path(pattern=r"^[a-z0-9_]{2,32}$")]


# ---------- schemas ----------


class SanctionOut(BaseModel):
    id: uuid.UUID
    kind: str
    source: str
    reason: str
    starts_at: datetime
    ends_at: datetime | None
    lifted_at: datetime | None
    lift_reason: str | None

    @classmethod
    def of(cls, s: UserSanction) -> "SanctionOut":
        return cls(
            id=s.id,
            kind=s.kind,
            source=s.source,
            reason=s.reason,
            starts_at=s.starts_at,
            ends_at=s.ends_at,
            lifted_at=s.lifted_at,
            lift_reason=s.lift_reason,
        )


class UserStoreOut(BaseModel):
    platform: str
    handle: str | None
    url: str
    # in the past: verification lapsed; null: never expires (a store born on TrustLinkTN)
    valid_until: datetime | None
    verification_kind: Literal["social", "native"]  # code on its page elsewhere | e-mail


class UserOut(BaseModel):
    id: uuid.UUID
    phone: str  # masked; use reveal-phone for the full number (audited)
    role: str
    status: str
    display_name: str | None
    language: str
    created_at: datetime
    last_active_at: datetime | None
    claims_filed: dict[str, int] = Field(description="by claim status")
    claims_against: int
    active_sanctions: list[str]
    sanctions: list[SanctionOut]
    stores: list[UserStoreOut]
    credibility: float  # 0..1, how well this user's claims have held up
    strikes: int

    @classmethod
    def of(cls, p: UserProfile) -> "UserOut":
        u = p.user
        return cls(
            id=u.id,
            phone=p.phone_display,
            role=u.role_code,
            status=u.status,
            display_name=u.display_name,
            language=u.language,
            created_at=u.created_at,
            last_active_at=u.last_active_at,
            claims_filed=p.claims_filed,
            claims_against=p.claims_against,
            active_sanctions=p.active_sanctions,
            sanctions=[SanctionOut.of(s) for s in p.sanctions],
            stores=p.stores,
            credibility=round(p.credibility, 3),
            strikes=p.strikes,
        )


class FindUserIn(BaseModel):
    phone: str = Field(
        min_length=6,
        max_length=32,
        description="the account's phone number (Tunisian by default)",
        examples=["+216 20 123 456"],
    )


class RoleIn(BaseModel):
    role: Literal["user", "moderator", "admin"]


# A setting's value: the type of its default (number, true/false, text, list or object).
SettingValue = int | float | bool | str | list[Any] | dict[str, Any]


class SettingIn(BaseModel):
    value: SettingValue = Field(
        description=(
            "same shape as the setting's default (GET /admin/settings): a number, true/false, "
            "a text, a list (items like the default's) or an object (e.g. "
            'ai_provider_limits {"gemini": {"per_minute": 8, "per_day": 200}})'
        ),
        examples=[5],
    )


class SettingOut(BaseModel):
    key: str
    value: SettingValue
    default: SettingValue
    overridden: bool  # false: the default applies
    updated_at: datetime | None


def _description_field(max_length: int) -> Any:
    return Field(default=None, min_length=1, max_length=max_length)


class ClaimTypeDescriptionsIn(BaseModel):
    """A claim type's description per language; send only the languages to change."""

    fr: str | None = _description_field(500)
    ar: str | None = _description_field(500)
    en: str | None = _description_field(500)


class OutcomeDescriptionsIn(BaseModel):
    """An outcome's description per language; send only the languages to change."""

    fr: str | None = _description_field(200)
    ar: str | None = _description_field(200)
    en: str | None = _description_field(200)


class EvidenceKindDescriptionsIn(BaseModel):
    """An evidence kind's description per language; send only the languages to change."""

    fr: str | None = _description_field(300)
    ar: str | None = _description_field(300)
    en: str | None = _description_field(300)


class ClaimTypeIn(BaseModel):
    """Send only the fields to change (all of them to create a type, with its name and
    description in fr / ar / en). `description` is the English description (the older field;
    `descriptions.en` wins when both are sent)."""

    name: LookupNameIn | None = None
    descriptions: ClaimTypeDescriptionsIn | None = None
    description: str | None = Field(default=None, max_length=500)
    direction: Literal["buyer_to_seller", "seller_to_buyer", "either", "to_delivery"] | None = None
    required_evidence: list[list[str]] | None = Field(
        default=None,
        description="groups of evidence kind codes: at least one kind from every group",
        examples=[[["chat_screenshot"], ["payment_receipt"]]],
    )
    # Who may file it ("buyer", "store"), e.g. delivery reports; null or [] = anyone.
    reporter_roles: list[Literal["buyer", "store"]] | None = Field(
        default=None, description="who may file it; null or [] = anyone"
    )
    weight: float | None = Field(default=None, ge=0, le=5, description="weight in the score")
    response_window_days: int | None = Field(
        default=None, ge=1, le=90, description="days the respondent has to answer"
    )
    active: bool | None = Field(default=None, description="false: hidden from new claims")


class ClaimTypeOut(WordedOut):
    code: str
    description: str
    direction: str
    required_evidence: list[list[str]]
    reporter_roles: list[str] | None
    weight: float
    response_window_days: int
    active: bool

    @classmethod
    def of(cls, t: ClaimType) -> "ClaimTypeOut":
        return cls(
            code=t.code,
            description=t.description,
            direction=t.direction,
            required_evidence=t.required_evidence,
            reporter_roles=t.reporter_roles,
            weight=t.weight,
            response_window_days=t.response_window_days,
            active=t.active,
            **WordedOut.words(t),
        )


class OutcomeIn(BaseModel):
    """Send only the fields to change. `description` is the English description (the older
    field; `descriptions.en` wins when both are sent)."""

    name: LookupNameIn | None = None
    descriptions: OutcomeDescriptionsIn | None = None
    description: str | None = Field(default=None, max_length=200)
    score_weight: float | None = Field(
        default=None, ge=0, le=2, description="how much a claim ending this way weighs in the score"
    )
    claimant_credibility_penalty: float | None = Field(
        default=None, ge=0, le=1, description="credibility the claimant loses"
    )
    claimant_strike: bool | None = Field(default=None, description="the claimant gets a strike")
    active: bool | None = None


class AdminClaimOutcomeOut(WordedOut):
    code: str
    description: str
    category: str
    set_by: str
    applies_to: str
    score_weight: float
    claimant_credibility_penalty: float
    claimant_strike: bool
    active: bool

    @classmethod
    def of(cls, o: ClaimOutcome) -> "AdminClaimOutcomeOut":
        return cls(
            code=o.code,
            description=o.description,
            category=o.category,
            set_by=o.set_by,
            applies_to=o.applies_to,
            score_weight=o.score_weight,
            claimant_credibility_penalty=o.claimant_credibility_penalty,
            claimant_strike=o.claimant_strike,
            active=o.active,
            **WordedOut.words(o),
        )


class EvidenceKindIn(BaseModel):
    """Send only the fields to change (a new kind needs its name and description in fr / ar /
    en). `description` is the English description (the older field; `descriptions.en` wins when
    both are sent)."""

    name: LookupNameIn | None = None
    descriptions: EvidenceKindDescriptionsIn | None = None
    description: str | None = Field(default=None, max_length=300)
    active: bool | None = None


class EvidenceKindOut(WordedOut):
    code: str
    description: str
    active: bool

    @classmethod
    def of(cls, k: EvidenceKind) -> "EvidenceKindOut":
        return cls(code=k.code, description=k.description, active=k.active, **WordedOut.words(k))


class AuditOut(BaseModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None
    action: str
    target_type: str
    target_id: str
    detail: dict | None
    created_at: datetime

    @classmethod
    def of(cls, a: AuditLog) -> "AuditOut":
        return cls(
            id=a.id,
            actor_id=a.actor_id,
            action=a.action,
            target_type=a.target_type,
            target_id=a.target_id,
            detail=a.detail,
            created_at=a.created_at,
        )


class JobOut(BaseModel):
    id: uuid.UUID
    job_type: str
    payload: dict
    created_at: datetime
    dispatched_at: datetime | None
    attempts: int
    last_error: str | None

    @classmethod
    def of(cls, j: OutboxJob) -> "JobOut":
        return cls(
            id=j.id,
            job_type=j.job_type,
            payload=j.payload,
            created_at=j.created_at,
            dispatched_at=j.dispatched_at,
            attempts=j.attempts,
            last_error=j.last_error,
        )


# ---------- dashboard schemas (counts only, never people) ----------
# extra="allow": a counter added to AdminService.stats() still reaches the dashboard.


class _Counts(BaseModel):
    model_config = ConfigDict(extra="allow")


class StatsUsersOut(_Counts):
    total: int
    new_7d: int
    by_role: dict[str, int]
    suspended: int


class StatsClaimsOut(_Counts):
    by_status: dict[str, int]
    new_7d: int


class StatsQueuesOut(_Counts):
    claims_to_review: int
    stores_to_review: int
    claims_waiting_for_evidence: int
    claims_disputed: int
    evidence_failed: int
    jobs_waiting: int  # the worker will run them
    jobs_parked: int  # kept for a later step (no handler yet)
    jobs_failing: int


class StatsOut(_Counts):
    users: StatsUsersOut
    claims: StatsClaimsOut
    queues: StatsQueuesOut
    lookups_24h: dict[str, int] = Field(description="by lookup type")
    active_sanctions: int


class DayOut(_Counts):
    date: str = Field(description="YYYY-MM-DD (Tunisian day)")
    claims_filed: int
    claims_approved: int
    claims_closed: dict[str, int] = Field(description="by outcome category")
    lookups: int


class TotalsOut(_Counts):
    claims_filed: int
    by_type: dict[str, int] = Field(description='"unclassified" = no type yet')
    by_platform: dict[str, int]
    by_direction: dict[str, int]
    avg_hours_to_first_moderation: float | None


class TimeseriesOut(_Counts):
    days: int
    from_: str = Field(alias="from", description="first day, YYYY-MM-DD")
    timezone: str
    series: list[DayOut]
    totals: TotalsOut = Field(description="claims filed in the period")


class RevealPhoneOut(BaseModel):
    phone: str = Field(description="E.164", examples=["+21620123456"])


class SessionsRevokedOut(BaseModel):
    sessions_revoked: int


class ReprocessOut(BaseModel):
    processing_status: str


class WhatsAppTestOut(BaseModel):
    ok: bool
    detail: str | None  # why it failed (or the provider's message id)


class AdminCarrierOut(BaseModel):
    code: str
    name: str
    website: str | None
    active: bool


class RepresentativeOut(BaseModel):
    id: str
    carrier: str
    user_id: str


# ---------- dashboard ----------


@router.get("/stats", response_model=StatsOut, summary="Dashboard counters")
async def get_admin_stats(_: Admin, svc: Service) -> dict[str, Any]:
    """Admin. Users, claims by status, moderation queues, jobs, lookups of the last 24 h,
    active sanctions. Counts only.

    Errors: `403 forbidden`."""
    return await svc.stats()


@router.get("/stats/timeseries", response_model=TimeseriesOut, summary="Dashboard charts")
async def get_admin_timeseries(
    _: Admin, svc: Service, days: int = Query(default=30, ge=1, le=365)
) -> dict[str, Any]:
    """Admin. Charts: per day, claims filed / approved / closed (by outcome category)
    and lookups; totals by claim type, platform and direction; average hours to the
    first moderation decision.

    Errors: `403 forbidden`."""
    return await svc.timeseries(days)


# ---------- users ----------


@router.post("/users/find", response_model=UserOut, summary="Find a user by phone number")
async def find_user_by_phone(body: FindUserIn, _: Admin, svc: Service) -> UserOut:
    """Admin. The account of this number, as in `getAdminUser` (the number goes in the
    body, never in a URL).

    Errors: `403 forbidden`, `404 not_found` (no account), `422 invalid_identifier`."""
    user = await svc.find_user(body.phone)
    return UserOut.of(await svc.profile(user.id))


@router.get("/users/{user_id}", response_model=UserOut, summary="A user, for admins")
async def get_admin_user(user_id: uuid.UUID, _: Admin, svc: Service) -> UserOut:
    """Admin. Profile, claims filed and against, sanctions, stores, credibility.

    Errors: `403 forbidden`, `404 not_found`."""
    return UserOut.of(await svc.profile(user_id))


@router.post(
    "/users/{user_id}/reveal-phone", response_model=RevealPhoneOut, summary="Reveal a phone number"
)
async def reveal_user_phone(user_id: uuid.UUID, admin: Admin, svc: Service) -> dict[str, str]:
    """Admin. The full number, logged in the audit log.

    Errors: `403 forbidden`, `404 not_found`."""
    phone = await svc.reveal_phone(admin, user_id)
    await svc.s.commit()
    return {"phone": phone}


@router.post("/users/{user_id}/role", response_model=UserOut, summary="Change a user's role")
async def set_user_role(user_id: uuid.UUID, body: RoleIn, admin: Admin, svc: Service) -> UserOut:
    """Admin. Returns the updated user.

    Errors: `403 forbidden`, `404 not_found`, `400 last_admin` (the last admin can't be
    demoted), `422 invalid_role`."""
    await svc.set_role(admin, user_id, body.role)
    await svc.s.commit()
    return UserOut.of(await svc.profile(user_id))


@router.post(
    "/users/{user_id}/sign-out-everywhere",
    response_model=SessionsRevokedOut,
    summary="Sign a user out everywhere",
)
async def sign_out_user_everywhere(
    user_id: uuid.UUID, admin: Admin, svc: Service
) -> dict[str, int]:
    """Admin. Revokes every session of the user; returns how many.

    Errors: `403 forbidden`, `404 not_found`."""
    n = await svc.sign_out_everywhere(admin, user_id)
    await svc.s.commit()
    return {"sessions_revoked": n}


# ---------- settings ----------


@router.get("/settings", response_model=list[SettingOut], summary="List settings")
async def list_settings(_: Admin, svc: Service) -> list[dict[str, Any]]:
    """Admin. Every setting (thresholds, limits, words...) with its value and default.

    Errors: `403 forbidden`."""
    return await svc.list_settings()


@router.put("/settings/{key}", response_model=list[SettingOut], summary="Change a setting")
async def set_setting(key: str, body: SettingIn, admin: Admin, svc: Service) -> list[dict]:
    """Admin. Takes effect at once. Returns every setting. Lists and objects are checked
    item by item against the default (lists of words are trimmed, lowercased, deduplicated).

    Errors: `403 forbidden`, `404 not_found` (unknown key), `422 invalid_setting`
    (wrong type, blank text, negative or out of range; the message names the part, e.g.
    `ai_provider_limits.gemini.per_day`)."""
    await svc.set_setting(admin, key, body.value)
    await svc.s.commit()
    return await svc.list_settings()


@router.delete("/settings/{key}", response_model=list[SettingOut], summary="Reset a setting")
async def reset_setting(key: str, admin: Admin, svc: Service) -> list[dict]:
    """Admin. Back to the default value (nothing to do if it wasn't changed). Returns
    every setting.

    Errors: `403 forbidden`."""
    await svc.reset_setting(admin, key)
    await svc.s.commit()
    return await svc.list_settings()


# ---------- configuration tables ----------


@router.get("/claim-types", response_model=list[ClaimTypeOut], summary="List claim types")
async def list_claim_types(_: Admin, session: DbSession) -> list[ClaimTypeOut]:
    """Admin. All claim types, inactive ones included.

    Errors: `403 forbidden`."""
    return [
        ClaimTypeOut.of(t)
        for t in await session.scalars(select(ClaimType).order_by(ClaimType.code))
    ]


@router.put(
    "/claim-types/{code}", response_model=ClaimTypeOut, summary="Create or update a claim type"
)
async def upsert_claim_type(
    code: Code, body: ClaimTypeIn, admin: Admin, svc: Service
) -> ClaimTypeOut:
    """Admin. Create or update. Switching `active` off hides it from new claims.
    reporter_roles: send null or [] to let anyone file it. `name` / `descriptions`: the words
    in fr / ar / en (only the languages to change). Returns the type.

    Errors: `403 forbidden`, `422 invalid_input` (a new type needs its name and description
    in fr / ar / en, direction and required_evidence; a blank word), `422
    invalid_required_evidence` (unknown evidence kind or empty group), `422
    accusation_not_allowed` / `422 phone_number_not_allowed` (a label on a person or a phone
    number in a word; `field` names it)."""
    data = body.model_dump(exclude_unset=True)
    data = {k: v for k, v in data.items() if v is not None or k == "reporter_roles"}
    if "reporter_roles" in data:
        data["reporter_roles"] = sorted(set(data["reporter_roles"] or [])) or None
    ctype = await svc.upsert_claim_type(admin, code, data)
    await svc.s.commit()
    return ClaimTypeOut.of(ctype)


@router.get(
    "/claim-outcomes",
    response_model=list[AdminClaimOutcomeOut],
    summary="List claim outcomes (with weights)",
)
async def list_admin_claim_outcomes(_: Admin, session: DbSession) -> list[AdminClaimOutcomeOut]:
    """Admin. All outcomes, inactive ones included, with their score weight and the
    claimant's penalties.

    Errors: `403 forbidden`."""
    return [
        AdminClaimOutcomeOut.of(o)
        for o in await session.scalars(select(ClaimOutcome).order_by(ClaimOutcome.code))
    ]


@router.patch(
    "/claim-outcomes/{code}", response_model=AdminClaimOutcomeOut, summary="Update a claim outcome"
)
async def update_claim_outcome(
    code: str, body: OutcomeIn, admin: Admin, svc: Service
) -> AdminClaimOutcomeOut:
    """Admin. Changes wording (`name` / `descriptions` in fr / ar / en, only the languages to
    change), weights or `active`. Returns the outcome.

    Errors: `403 forbidden`, `404 not_found`, `422 invalid_input` (a blank word), `422
    accusation_not_allowed` / `422 phone_number_not_allowed` (a label on a person or a phone
    number in a word; `field` names it)."""
    outcome = await svc.update_outcome(admin, code, body.model_dump(exclude_none=True))
    await svc.s.commit()
    return AdminClaimOutcomeOut.of(outcome)


@router.get("/evidence-kinds", response_model=list[EvidenceKindOut], summary="List evidence kinds")
async def list_evidence_kinds(_: Admin, session: DbSession) -> list[EvidenceKindOut]:
    """Admin. All evidence kinds, inactive ones included.

    Errors: `403 forbidden`."""
    return [
        EvidenceKindOut.of(k)
        for k in await session.scalars(select(EvidenceKind).order_by(EvidenceKind.code))
    ]


@router.put(
    "/evidence-kinds/{code}",
    response_model=EvidenceKindOut,
    summary="Create or update an evidence kind",
)
async def upsert_evidence_kind(
    code: Code, body: EvidenceKindIn, admin: Admin, svc: Service
) -> EvidenceKindOut:
    """Admin. `name` / `descriptions`: the words in fr / ar / en (only the languages to change).
    Returns the kind.

    Errors: `403 forbidden`, `422 invalid_input` (a new kind needs its name and description in
    fr / ar / en; a blank word), `422 accusation_not_allowed` / `422 phone_number_not_allowed`
    (a label on a person or a phone number in a word; `field` names it)."""
    kind = await svc.upsert_evidence_kind(
        admin,
        code,
        body.description,
        body.active,
        name=body.name.model_dump(exclude_none=True) if body.name else None,
        descriptions=(
            body.descriptions.model_dump(exclude_none=True) if body.descriptions else None
        ),
    )
    await svc.s.commit()
    return EvidenceKindOut.of(kind)


# ---------- audit log & jobs ----------


@router.get("/audit", response_model=list[AuditOut], summary="Read the audit log")
async def list_audit_log(
    _: Admin,
    svc: Service,
    actor_id: uuid.UUID | None = None,
    action: str | None = Query(default=None, max_length=64, description="prefix, e.g. 'sanction.'"),
    target_id: str | None = Query(default=None, max_length=64),
    before: Annotated[
        datetime | None, Query(description="page: the created_at of the last row you have")
    ] = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[AuditOut]:
    """Admin. Newest first, filtered by actor, action prefix or target.

    Errors: `403 forbidden`."""
    rows = await svc.audit_log(
        actor_id=actor_id, action_prefix=action, target_id=target_id, before=before, limit=limit
    )
    return [AuditOut.of(a) for a in rows]


@router.get("/jobs", response_model=list[JobOut], summary="List background jobs")
async def list_jobs(
    _: Admin,
    svc: Service,
    state: Literal["all", "waiting", "parked", "failing"] = Query(
        default="waiting",
        description="waiting: not sent to the worker yet; parked: no handler yet; "
        "failing: last attempt failed",
    ),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[JobOut]:
    """Admin. Outbox jobs (the background work queue).

    Errors: `403 forbidden`."""
    return [JobOut.of(j) for j in await svc.jobs(state, limit)]


@router.post("/jobs/{job_id}/retry", response_model=JobOut, summary="Retry a job")
async def retry_job(job_id: uuid.UUID, admin: Admin, svc: Service) -> JobOut:
    """Admin. Sends a failing job again (never reached the queue, or failed in the
    worker even after its automatic retries). Returns the job.

    Errors: `403 forbidden`, `404 not_found`, `400 already_dispatched`."""
    job = await svc.retry_job(admin, job_id)
    await svc.s.commit()
    return JobOut.of(job)


@router.post(
    "/evidence/{evidence_id}/reprocess",
    response_model=ReprocessOut,
    summary="Process evidence again",
)
async def reprocess_evidence(evidence_id: uuid.UUID, admin: Admin, svc: Service) -> dict[str, str]:
    """Admin. Runs metadata, fingerprint and blur suggestions again (e.g. after a
    failure). Returns the new processing status (pending).

    Errors: `403 forbidden`, `404 not_found`."""
    ev = await svc.reprocess_evidence(admin, evidence_id)
    await svc.s.commit()
    return {"processing_status": ev.processing_status}


# ---------- WhatsApp setup check ----------


class WhatsAppTestIn(BaseModel):
    phone: str = Field(
        min_length=6, max_length=32, description="recipient", examples=["+216 20 123 456"]
    )
    template: str = Field(
        default="hello_world", max_length=64, description="an approved WhatsApp template name"
    )
    lang: str = Field(default="en_US", max_length=10, description="the template's language")


@router.post("/whatsapp/test", response_model=WhatsAppTestOut, summary="Send a WhatsApp test")
async def send_whatsapp_test(body: WhatsAppTestIn, admin: Admin, session: DbSession) -> dict:
    """Admin. Send a WhatsApp template to a number (default: Meta's ready-made
    hello_world). In test mode the number must be one of the 5 registered recipients.
    Returns whether WhatsApp accepted it.

    Errors: `403 forbidden`, `400 not_configured` (WhatsApp keys missing in .env), `422
    invalid_identifier`."""
    sender = get_whatsapp_sender()
    if sender is None:
        raise AppError(
            "set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env", code="not_configured"
        )
    delivery = await sender.send_template(normalize_phone(body.phone), body.template, body.lang)
    audit(
        session,
        admin.id,
        "whatsapp.test",
        "whatsapp",
        body.template,
        {"ok": delivery.ok, "detail": delivery.detail},
    )
    await session.commit()
    return {"ok": delivery.ok, "detail": delivery.detail}


# ---------- delivery companies ----------


class CarrierIn(BaseModel):
    """Send only the fields to change (a new company needs a name)."""

    name: str | None = Field(default=None, max_length=64, examples=["Intigo"])
    website: str | None = Field(default=None, max_length=300)
    active: bool | None = Field(default=None, description="false: hidden from new reports")


class RepresentativeIn(BaseModel):
    phone: str = Field(
        min_length=6,
        max_length=32,
        description="the phone number of the company's account (it must exist)",
        examples=["+216 20 123 456"],
    )


@router.get("/carriers", response_model=list[AdminCarrierOut], summary="List delivery companies")
async def list_admin_carriers(_: Admin, session: DbSession) -> list[dict]:
    """Admin. All delivery companies, inactive ones included.

    Errors: `403 forbidden`."""
    rows = await session.scalars(select(Carrier).order_by(Carrier.code))
    return [
        {"code": c.code, "name": c.name, "website": c.website, "active": c.active} for c in rows
    ]


@router.put(
    "/carriers/{code}",
    response_model=AdminCarrierOut,
    summary="Create or update a delivery company",
)
async def upsert_carrier(code: str, body: CarrierIn, admin: Admin, session: DbSession) -> dict:
    """Admin. The code is lowercased. Returns the company.

    Errors: `403 forbidden`, `400 invalid_input` (a new company needs a name)."""
    code = code.strip().lower()
    carrier = await session.get(Carrier, code)
    if carrier is None:
        if not body.name:
            raise AppError("name required", code="invalid_input")
        carrier = Carrier(code=code, name=body.name)
        session.add(carrier)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(carrier, k, v)
    audit(session, admin.id, "carrier.upsert", "carrier", code, body.model_dump(exclude_none=True))
    await session.commit()
    return {
        "code": carrier.code,
        "name": carrier.name,
        "website": carrier.website,
        "active": carrier.active,
    }


@router.post(
    "/carriers/{code}/representatives",
    status_code=201,
    response_model=RepresentativeOut,
    summary="Add a delivery company representative",
)
async def add_carrier_representative(
    code: str, body: RepresentativeIn, admin: Admin, session: DbSession, redis: RedisDep
) -> dict:
    """Admin. The company's official account: it can answer claims against the company.
    Returns the link (the existing one if already granted).

    Errors: `403 forbidden`, `400 invalid_carrier`, `404 not_found` (no account with
    this number), `422 invalid_identifier`."""
    if await session.get(Carrier, code) is None:
        raise AppError("unknown delivery company", code="invalid_carrier")
    user = await AdminService(session, redis, get_crypto()).find_user(body.phone)
    rep = await session.scalar(
        select(CarrierRepresentative).where(
            CarrierRepresentative.user_id == user.id,
            CarrierRepresentative.carrier_code == code,
            CarrierRepresentative.revoked_at.is_(None),
        )
    )
    if rep is None:
        rep = CarrierRepresentative(user_id=user.id, carrier_code=code, granted_by=admin.id)
        session.add(rep)
        audit(session, admin.id, "carrier.add_representative", "user", user.id, {"carrier": code})
        await session.commit()
    return {"id": str(rep.id), "carrier": code, "user_id": str(user.id)}


@router.delete(
    "/carriers/{code}/representatives/{user_id}",
    status_code=204,
    summary="Remove a delivery company representative",
)
async def remove_carrier_representative(
    code: str, user_id: uuid.UUID, admin: Admin, session: DbSession
) -> None:
    """Admin. Revokes the link (kept in history); nothing to do if there is none. No
    body.

    Errors: `403 forbidden`."""
    rep = await session.scalar(
        select(CarrierRepresentative).where(
            CarrierRepresentative.user_id == user_id,
            CarrierRepresentative.carrier_code == code,
            CarrierRepresentative.revoked_at.is_(None),
        )
    )
    if rep is not None:
        rep.revoked_at = datetime.now(UTC)
        audit(
            session, admin.id, "carrier.remove_representative", "user", user_id, {"carrier": code}
        )
        await session.commit()
