"""Errors with machine-readable codes. Clients (web, future mobile) translate the code."""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, code: str | None = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ValidationFailedError(AppError):
    status_code = 422
    code = "invalid_input"


# Framework errors (unknown route, wrong method...) get a code too.
_HTTP_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "too_large",
    415: "unsupported_media_type",
    422: "invalid_input",
    429: "rate_limited",
}


def error_body(code: str, message: str, **extra: Any) -> dict[str, Any]:
    """The one error shape every response uses: {"error": {"code", "message", ...}}."""
    return {"error": {"code": code, "message": message, **extra}}


def install_error_handlers(app: FastAPI) -> None:
    """Every error, whatever raised it, answers with the same JSON envelope."""

    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        extra = getattr(exc, "extra", None) or {}  # e.g. evidence_ids on evidence_not_reviewed
        headers = None
        # Rate limits (429) also say it the HTTP way: `Retry-After: <seconds>`.
        retry_after = getattr(exc, "retry_after_seconds", None)
        if isinstance(retry_after, int) and not isinstance(retry_after, bool):
            headers = {"Retry-After": str(max(retry_after, 0))}
        return JSONResponse(
            status_code=exc.status_code,
            content=error_body(exc.code, exc.message, **extra),
            headers=headers,
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Field paths + messages only: never echo the submitted input back.
        fields = [
            {
                "loc": [str(p) for p in e.get("loc", ())],
                "msg": e.get("msg", ""),
                "type": e.get("type"),
            }
            for e in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content=error_body(
                "invalid_input", "some fields are missing or invalid", fields=fields
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_CODES.get(exc.status_code, "http_error")
        message = exc.detail if isinstance(exc.detail, str) else code.replace("_", " ")
        return JSONResponse(
            status_code=exc.status_code,
            content=error_body(code, message),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(IntegrityError)
    async def _integrity(_: Request, exc: IntegrityError) -> JSONResponse:
        # Mostly a double submit racing a unique index: the first one won.
        logger.warning("integrity error: %s", exc.orig)
        return JSONResponse(
            status_code=409,
            content=error_body(
                "conflict", "this already exists or changed at the same time, reload and retry"
            ),
        )

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled error", exc_info=exc)
        return JSONResponse(
            status_code=500, content=error_body("internal_error", "something went wrong")
        )
