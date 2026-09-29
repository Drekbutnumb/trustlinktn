"""Admin-only endpoints. Every change is audited."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Path, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DbSession, RedisDep, require_role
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


class UserOut(BaseModel):
    id: uuid.UUID
    phone: str  # masked; use reveal-phone for the full number (audited)
    role: str
    status: str
    display_name: str | None
    language: str
    created_at: datetime
    last_active_at: datetime | None
    claims_filed: dict[str, int]
    claims_against: int
    active_sanctions: list[str]
    sanctions: list[SanctionOut]
    stores: list[dict[str, Any]]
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
    phone: str = Field(min_length=6, max_length=32)


class RoleIn(BaseModel):
    role: Literal["user", "moderator", "admin"]


class SettingIn(BaseModel):
    value: int | float | bool | str | list[str]


class ClaimTypeIn(BaseModel):
    description: str | None = Field(default=None, max_length=500)
    direction: Literal["buyer_to_seller", "seller_to_buyer", "either", "to_delivery"] | None = None
    required_evidence: list[list[str]] | None = None
    # Who may file it ("buyer", "store"), e.g. delivery reports; null or [] = anyone.
    reporter_roles: list[Literal["buyer", "store"]] | None = None
    weight: float | None = Field(default=None, ge=0, le=5)
    response_window_days: int | None = Field(default=None, ge=1, le=90)
    active: bool | None = None


class ClaimTypeOut(BaseModel):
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
        )


class OutcomeIn(BaseModel):
    description: str | None = Field(default=None, max_length=200)
    score_weight: float | None = Field(default=None, ge=0, le=2)
    claimant_credibility_penalty: float | None = Field(default=None, ge=0, le=1)
    claimant_strike: bool | None = None
    active: bool | None = None


class OutcomeOut(BaseModel):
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
    def of(cls, o: ClaimOutcome) -> "OutcomeOut":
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
        )


class EvidenceKindIn(BaseModel):
    description: str | None = Field(default=None, max_length=300)
    active: bool | None = None


class EvidenceKindOut(BaseModel):
    code: str
    description: str
    active: bool

    @classmethod
    def of(cls, k: EvidenceKind) -> "EvidenceKindOut":
        return cls(code=k.code, description=k.description, active=k.active)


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


# ---------- dashboard ----------


@router.get("/stats")
async def stats(_: Admin, svc: Service) -> dict[str, Any]:
    return await svc.stats()


@router.get("/stats/timeseries")
async def stats_timeseries(
    _: Admin, svc: Service, days: int = Query(default=30, ge=1, le=365)
) -> dict[str, Any]:
    """Charts: per day, claims filed / approved / closed (by outcome category) and
    lookups; totals by claim type, platform and direction; average hours to the
    first moderation decision."""
    return await svc.timeseries(days)


# ---------- users ----------


@router.post("/users/find", response_model=UserOut)
async def find_user(body: FindUserIn, _: Admin, svc: Service) -> UserOut:
    user = await svc.find_user(body.phone)
    return UserOut.of(await svc.profile(user.id))


@router.get("/users/{user_id}", response_model=UserOut)
async def get_user(user_id: uuid.UUID, _: Admin, svc: Service) -> UserOut:
    return UserOut.of(await svc.profile(user_id))


@router.post("/users/{user_id}/reveal-phone")
async def reveal_phone(user_id: uuid.UUID, admin: Admin, svc: Service) -> dict[str, str]:
    """Full number, logged in the audit log."""
    phone = await svc.reveal_phone(admin, user_id)
    await svc.s.commit()
    return {"phone": phone}


@router.post("/users/{user_id}/role", response_model=UserOut)
async def set_role(user_id: uuid.UUID, body: RoleIn, admin: Admin, svc: Service) -> UserOut:
    await svc.set_role(admin, user_id, body.role)
    await svc.s.commit()
    return UserOut.of(await svc.profile(user_id))


@router.post("/users/{user_id}/sign-out-everywhere")
async def sign_out_everywhere(user_id: uuid.UUID, admin: Admin, svc: Service) -> dict[str, int]:
    n = await svc.sign_out_everywhere(admin, user_id)
    await svc.s.commit()
    return {"sessions_revoked": n}


# ---------- settings ----------


@router.get("/settings")
async def list_settings(_: Admin, svc: Service) -> list[dict[str, Any]]:
    return await svc.list_settings()


@router.put("/settings/{key}")
async def set_setting(key: str, body: SettingIn, admin: Admin, svc: Service) -> list[dict]:
    await svc.set_setting(admin, key, body.value)
    await svc.s.commit()
    return await svc.list_settings()


@router.delete("/settings/{key}")
async def reset_setting(key: str, admin: Admin, svc: Service) -> list[dict]:
    """Back to the default value."""
    await svc.reset_setting(admin, key)
    await svc.s.commit()
    return await svc.list_settings()


# ---------- configuration tables ----------


@router.get("/claim-types", response_model=list[ClaimTypeOut])
async def list_claim_types(_: Admin, session: DbSession) -> list[ClaimTypeOut]:
    return [
        ClaimTypeOut.of(t)
        for t in await session.scalars(select(ClaimType).order_by(ClaimType.code))
    ]


@router.put("/claim-types/{code}", response_model=ClaimTypeOut)
async def upsert_claim_type(
    code: Code, body: ClaimTypeIn, admin: Admin, svc: Service
) -> ClaimTypeOut:
    """Create or update. Switching `active` off hides it from new claims.
    reporter_roles: send null or [] to let anyone file it."""
    data = body.model_dump(exclude_unset=True)
    data = {k: v for k, v in data.items() if v is not None or k == "reporter_roles"}
    if "reporter_roles" in data:
        data["reporter_roles"] = sorted(set(data["reporter_roles"] or [])) or None
    ctype = await svc.upsert_claim_type(admin, code, data)
    await svc.s.commit()
    return ClaimTypeOut.of(ctype)


@router.get("/claim-outcomes", response_model=list[OutcomeOut])
async def list_outcomes(_: Admin, session: DbSession) -> list[OutcomeOut]:
    return [
        OutcomeOut.of(o)
        for o in await session.scalars(select(ClaimOutcome).order_by(ClaimOutcome.code))
    ]


@router.patch("/claim-outcomes/{code}", response_model=OutcomeOut)
async def update_outcome(code: str, body: OutcomeIn, admin: Admin, svc: Service) -> OutcomeOut:
    outcome = await svc.update_outcome(admin, code, body.model_dump(exclude_none=True))
    await svc.s.commit()
    return OutcomeOut.of(outcome)


@router.get("/evidence-kinds", response_model=list[EvidenceKindOut])
async def list_evidence_kinds(_: Admin, session: DbSession) -> list[EvidenceKindOut]:
    return [
        EvidenceKindOut.of(k)
        for k in await session.scalars(select(EvidenceKind).order_by(EvidenceKind.code))
    ]


@router.put("/evidence-kinds/{code}", response_model=EvidenceKindOut)
async def upsert_evidence_kind(
    code: Code, body: EvidenceKindIn, admin: Admin, svc: Service
) -> EvidenceKindOut:
    kind = await svc.upsert_evidence_kind(admin, code, body.description, body.active)
    await svc.s.commit()
    return EvidenceKindOut.of(kind)


# ---------- audit log & jobs ----------


@router.get("/audit", response_model=list[AuditOut])
async def audit_log(
    _: Admin,
    svc: Service,
    actor_id: uuid.UUID | None = None,
    action: str | None = Query(default=None, max_length=64, description="prefix, e.g. 'sanction.'"),
    target_id: str | None = Query(default=None, max_length=64),
    before: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[AuditOut]:
    rows = await svc.audit_log(
        actor_id=actor_id, action_prefix=action, target_id=target_id, before=before, limit=limit
    )
    return [AuditOut.of(a) for a in rows]


@router.get("/jobs", response_model=list[JobOut])
async def list_jobs(
    _: Admin,
    svc: Service,
    state: Literal["all", "waiting", "parked", "failing"] = "waiting",
    limit: int = Query(default=50, ge=1, le=200),
) -> list[JobOut]:
    return [JobOut.of(j) for j in await svc.jobs(state, limit)]


@router.post("/jobs/{job_id}/retry", response_model=JobOut)
async def retry_job(job_id: uuid.UUID, admin: Admin, svc: Service) -> JobOut:
    job = await svc.retry_job(admin, job_id)
    await svc.s.commit()
    return JobOut.of(job)


@router.post("/evidence/{evidence_id}/reprocess")
async def reprocess_evidence(evidence_id: uuid.UUID, admin: Admin, svc: Service) -> dict[str, str]:
    ev = await svc.reprocess_evidence(admin, evidence_id)
    await svc.s.commit()
    return {"processing_status": ev.processing_status}


# ---------- WhatsApp setup check ----------


class WhatsAppTestIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32)
    template: str = Field(default="hello_world", max_length=64)
    lang: str = Field(default="en_US", max_length=10)


@router.post("/whatsapp/test")
async def whatsapp_test(body: WhatsAppTestIn, admin: Admin, session: DbSession) -> dict:
    """Send a WhatsApp template to a number (default: Meta's ready-made hello_world).
    In test mode the number must be one of the 5 registered recipients."""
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
    name: str | None = Field(default=None, max_length=64)
    website: str | None = Field(default=None, max_length=300)
    active: bool | None = None


class RepresentativeIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32)


@router.get("/carriers")
async def list_carriers(_: Admin, session: DbSession) -> list[dict]:
    rows = await session.scalars(select(Carrier).order_by(Carrier.code))
    return [
        {"code": c.code, "name": c.name, "website": c.website, "active": c.active} for c in rows
    ]


@router.put("/carriers/{code}")
async def upsert_carrier(code: str, body: CarrierIn, admin: Admin, session: DbSession) -> dict:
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


@router.post("/carriers/{code}/representatives", status_code=201)
async def add_representative(
    code: str, body: RepresentativeIn, admin: Admin, session: DbSession, redis: RedisDep
) -> dict:
    """The company's official account: it can answer claims against the company."""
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


@router.delete("/carriers/{code}/representatives/{user_id}", status_code=204)
async def remove_representative(
    code: str, user_id: uuid.UUID, admin: Admin, session: DbSession
) -> None:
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
