import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Path, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import AppSettings, DbSession, RedisDep, get_auth_service, require_demo_tools
from app.api.v1.auth import TokenOut, client_ip, respond_with_tokens
from app.core.crypto import get_crypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.demo import attacks
from app.demo.personas import PERSONAS, Persona
from app.demo.staff_accounts import ensure_persona_staff
from app.models.claims import Claim
from app.models.users import User
from app.services import maintenance
from app.services.auth import AuthService
from app.services.claims import ConflictError
from app.services.identity.normalize import normalize_phone
from app.services.identity.service import IdentityService
from app.services.sms import read_dev_messages
from app.services.staff_accounts.common import staff_by_email

router = APIRouter(
    prefix="/api/v1/dev", tags=["dev (demo tools)"], dependencies=[Depends(require_demo_tools)]
)
Auth = Annotated[AuthService, Depends(get_auth_service)]


def _persona(key: str) -> Persona:
    for p in PERSONAS:
        if p.key == key:
            return p
    raise NotFoundError(f"no persona '{key}'", code="persona_not_found")


def _recipient_to_persona() -> dict[str, str]:
    return {(p.email or normalize_phone(p.phone)): p.key for p in PERSONAS if p.email or p.phone}


class AccountOut(BaseModel):
    user_id: str
    role: str
    status: str


class PersonaOut(BaseModel):
    key: str
    label: str
    kind: str
    role: str
    phone: str = Field(description="empty for a staff persona (it has no phone)")
    email: str | None = Field(
        default=None, description="staff personas only: the e-mail they sign in with"
    )
    can_sign_in: bool
    account: AccountOut | None


@router.get("/personas", response_model=list[PersonaOut], summary="Demo personas")
async def list_dev_personas(session: DbSession) -> list[PersonaOut]:
    """Anyone, demo tools only (APP_ENV=dev and DEMO_TOOLS on; otherwise 404). The demo
    accounts, in the order of app/demo/personas.py."""
    identity = IdentityService(session, get_crypto())
    out = []
    for p in PERSONAS:
        phone = normalize_phone(p.phone) if p.phone else ""
        account = None
        user = None
        if p.staff:
            user = await staff_by_email(session, get_crypto(), p.email or "")
        elif phone:
            ident = await identity.find("phone", phone)
            if ident is not None:
                user = await session.scalar(
                    select(User).where(User.phone_identifier_id == ident.id)
                )
        if user is not None:
            account = AccountOut(user_id=str(user.id), role=user.role_code, status=user.status)
        out.append(
            PersonaOut(
                key=p.key,
                label=p.label,
                kind=p.kind,
                role=p.role,
                phone=phone,
                email=p.email,
                can_sign_in=bool(p.role),
                account=account,
            )
        )
    return out


class LoginAsIn(BaseModel):
    key: str = Field(max_length=64, description="a persona key (listDevPersonas)")


@router.post("/login-as", response_model=TokenOut, summary="Sign in as a demo persona")
async def dev_login_as(
    body: LoginAsIn,
    request: Request,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    x_client_type: Annotated[
        str | None,
        Header(description='"web": the refresh token comes as an httpOnly cookie'),
    ] = None,
) -> TokenOut:
    """Anyone, demo tools only. Sign in as a persona without OTP (creates the account
    the first time; a staff persona has no phone: it is found by its e-mail and created with
    the demo password). Same response as /auth/otp/verify (web clients sending
    `X-Client-Type: web` get the refresh token as a cookie).
    Errors: `404 persona_not_found`, `422 no_account` (a number without an account),
    `403 account_inactive`."""
    p = _persona(body.key)
    if not p.role:
        raise ValidationFailedError(f"'{p.key}' is a number without an account", code="no_account")
    if p.staff:
        staff = await ensure_persona_staff(auth.s, auth.redis, get_crypto(), p)
        pair = await auth.dev_sign_in_staff(
            staff,
            platform="web",
            user_agent=request.headers.get("user-agent"),
            ip=client_ip(request),
        )
        await auth.s.commit()
        return respond_with_tokens(pair, response, x_client_type == "web", settings)
    pair = await auth.dev_sign_in(
        p.phone,
        role_if_new=p.role,
        platform="web",
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


class DevMessageOut(BaseModel):
    at: datetime
    channel: str
    to: str
    persona: str | None
    text: str


@router.get("/inbox", response_model=list[DevMessageOut], summary="Messages the app sent")
async def read_dev_inbox(
    redis: RedisDep,
    persona: Annotated[str | None, Query(description="only this persona's messages")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
) -> list[DevMessageOut]:
    """Anyone, demo tools only. The last messages the app sent (OTP codes, claim
    notices), newest first.
    Errors: `404 persona_not_found`."""
    to_persona = _recipient_to_persona()
    wanted = None
    if persona:
        chosen = _persona(persona)
        wanted = chosen.email or normalize_phone(chosen.phone)
    out = []
    for m in await read_dev_messages(redis):
        if wanted and m["to"] != wanted:
            continue
        out.append(DevMessageOut(**m, persona=to_persona.get(m["to"])))
        if len(out) >= limit:
            break
    return out


class ExpireIn(BaseModel):
    when: Literal["passed", "soon"] = Field(
        default="passed",
        description='passed: reply window over now ("not answered" job runs); soon: '
        'deadline in 1 day (the "deadline soon" reminder runs)',
    )


class ExpireOut(BaseModel):
    claim_id: str
    response_deadline: datetime
    status: str
    closed_unanswered: int
    reminders_sent: int


@router.post(
    "/claims/{claim_id}/expire-deadline",
    response_model=ExpireOut,
    summary="Skip a claim's reply window",
)
async def dev_expire_deadline(
    claim_id: uuid.UUID, session: DbSession, body: ExpireIn | None = None
) -> ExpireOut:
    """Anyone, demo tools only. Skip the reply window of a claim awaiting a response,
    then run the scheduled jobs now (same code the worker runs; credibility and score
    follow via the outbox).
    Errors: `404 not_found`, `409 not_awaiting_response`."""
    when = body.when if body else "passed"
    claim = await session.get(Claim, claim_id, with_for_update=True)
    if claim is None:
        raise NotFoundError("claim not found")
    if claim.status != "awaiting_response":
        raise ConflictError(
            f"claim is '{claim.status}', not awaiting a response", code="not_awaiting_response"
        )
    now = datetime.now(UTC)
    claim.response_deadline = (
        now - timedelta(minutes=1) if when == "passed" else now + timedelta(days=1)
    )
    await session.flush()
    closed = await maintenance.close_unanswered(session) if when == "passed" else 0
    reminders = await maintenance.remind_deadlines(session) if when == "soon" else 0
    await session.commit()
    await session.refresh(claim)
    return ExpireOut(
        claim_id=str(claim.id),
        response_deadline=claim.response_deadline,
        status=claim.status,
        closed_unanswered=closed,
        reminders_sent=reminders,
    )


AttackKind = Annotated[str, Path(pattern=r"^[a-z_]{3,32}$")]


class AttackFactOut(BaseModel):
    """One fact the real services recorded during the attack (a code and its numbers)."""

    code: str
    params: dict[str, str | int | bool | None]


class AttackOut(BaseModel):
    """What an attack tried, the defence that met it and the facts it left, before the whole
    attack was rolled back."""

    kind: str
    defence: str
    stopped: bool
    facts: list[AttackFactOut]
    test: str = Field(description="the pytest that runs the same scenario")
    rolled_back: bool = Field(description="true: nothing the attack wrote is left")
    ms: int


class AttackKindOut(BaseModel):
    """An attack the lab can run, the defence it meets and its test."""

    kind: str
    defence: str
    test: str


@router.get("/attacks", response_model=list[AttackKindOut], summary="The abuse lab's attacks")
async def list_dev_attacks() -> list[AttackKindOut]:
    """Anyone, demo tools only (APP_ENV=dev and DEMO_TOOLS on; otherwise 404). The attacks of
    the abuse lab, in order, with the defence each one meets and the test that proves it."""
    return [
        AttackKindOut(kind=k, defence=attacks.DEFENCES[k], test=f"{attacks.TEST_FILE}::test_{k}")
        for k in attacks.KINDS
    ]


@router.post("/attacks/{kind}", response_model=AttackOut, summary="Run one attack of the lab")
async def run_dev_attack(
    kind: AttackKind, request: Request, session: DbSession, redis: RedisDep
) -> AttackOut:
    """Anyone, demo tools only. Runs one attack through the real services (sign-ups, claims,
    the automatic checks, the watcher, the community filter, the lookup limit, the brief, the
    thread rules, the database guards) with invented accounts and stores, returns the facts
    each defence recorded, then rolls everything back: the demo world is left as it was.
    Errors: `404 attack_not_found`."""
    if kind not in attacks.SCENARIOS:
        raise NotFoundError(f"no attack '{kind}'", code="attack_not_found")
    operations = request.app.openapi()["paths"].get("/api/v1/claims/{claim_id}", {})
    methods = sorted(m.upper() for m in operations if m in {"get", "put", "patch", "delete"})
    result = await attacks.run(kind, session, redis, get_crypto(), api_methods=methods)
    return AttackOut(
        kind=result.kind,
        defence=result.defence,
        stopped=result.stopped,
        facts=[AttackFactOut(code=f.code, params=f.params) for f in result.facts],
        test=result.test,
        rolled_back=result.rolled_back,
        ms=result.ms,
    )
