from typing import Literal

from fastapi import APIRouter, Request, status
from pydantic import BaseModel, Field

from app.api.deps import DbSession, RedisDep
from app.api.v1.auth import client_ip
from app.core.crypto import get_crypto
from app.services.ops import client_errors

router = APIRouter(prefix="/api/v1/client-errors", tags=["client errors"])


class ClientErrorIn(BaseModel):
    """An error the website or the phone app met. Never personal data: the route is a
    template (`/disputes/:id`), numbers, e-mails, tokens and query strings are removed again
    on the server."""

    source: Literal["web", "app"]
    context: str = Field(
        pattern=r"^[a-z_]{2,24}$",
        description="where it was caught: global_error, page_error, boundary, app_global...",
    )
    message: str = Field(min_length=1, max_length=500)
    stack: str | None = Field(default=None, max_length=4000, description="the top of the stack")
    route: str | None = Field(default=None, max_length=200, description="a route template")
    build: str | None = Field(default=None, max_length=64)
    request_id: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z0-9._-]{8,64}$",
        description="the request id of the failed API call, when there was one",
    )


class ClientErrorOut(BaseModel):
    """The report was kept."""

    recorded: bool = True
    id: str


@router.post(
    "",
    response_model=ClientErrorOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Report a client error",
)
async def report_client_error(
    body: ClientErrorIn, request: Request, session: DbSession, redis: RedisDep
) -> ClientErrorOut:
    """Anyone, no sign-in. The website and the phone app report an error they caught (a page
    that crashed, an unhandled error). Kept for `ops_client_errors_keep_days` days and shown in
    Modération > Système > Santé. Rate-limited per IP (`ops_client_errors_per_ip_per_hour`).
    Errors: `422 invalid_input` (a field too long or of the wrong shape), `429 rate_limited`."""
    row = await client_errors.record(
        session,
        redis,
        get_crypto(),
        client_ip(request),
        client_errors.ClientErrorIn(
            source=body.source,
            context=body.context,
            message=body.message,
            stack=body.stack,
            route=body.route,
            build=body.build,
            request_id=body.request_id,
        ),
    )
    await session.commit()
    return ClientErrorOut(id=str(row.id))
