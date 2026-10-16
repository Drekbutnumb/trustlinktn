// SYNCED FROM frontend/src/lib/api/errors.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The backend error envelope, parsed once for the whole app.
 *
 * Every error, whatever raised it, looks like (api map section 2.2):
 *
 *   {"error": {"code": "missing_evidence", "message": "...", "...": "extra"}}
 *
 * - Branch on `code`, never on the HTTP status (many business errors are 400).
 * - Translate by `code` in the UI; `message` is English, for logs and fallback.
 * - 422 `invalid_input` carries `fields: [{loc, msg, type}]` (never the input).
 * - Extras (`retry_after_seconds`, `suggest`, `spans`, `until`...) land in `details`.
 */
import type { components } from "./schema";

export type ErrorEnvelope = components["schemas"]["ErrorOut"];
export type ErrorField = components["schemas"]["ErrorField"];

/**
 * Codes the app branches on (api map 2.1, 2.2, 2.8, 3.1, 5.8, 11.1). Other codes
 * exist per screen; compare them as plain strings (`error.is("duplicate_claim")`).
 */
export const ApiErrorCode = {
  // 401: refresh, else go to sign-in (keep the page to come back)
  unauthorized: "unauthorized",
  tokenExpired: "token_expired",
  authRequired: "auth_required",
  refreshSuperseded: "refresh_superseded",
  otpInvalid: "otp_invalid",
  otpLocked: "otp_locked",
  // 403: explain, hide the action
  forbidden: "forbidden",
  accountInactive: "account_inactive",
  lookupsSuspended: "lookups_suspended",
  filingSuspended: "filing_suspended",
  storeRequired: "store_required",
  conflictOfInterest: "conflict_of_interest",
  adminOnly: "admin_only",
  verifiedStoreRequired: "verified_store_required",
  // 404: also used on purpose to hide that something exists
  notFound: "not_found",
  // 409: reload the object
  conflict: "conflict",
  // 422: field errors
  invalidInput: "invalid_input",
  invalidIdentifier: "invalid_identifier",
  // 429: "try again later", disable the button
  rateLimited: "rate_limited",
  // 500: generic error + retry
  internalError: "internal_error",
  // 503 `/health`: services starting (about 30 s cold start)
  serviceUnavailable: "service_unavailable",
  // assistant (11.1)
  conversationNotFound: "conversation_not_found",
  messageNotFound: "message_not_found",
  // never sent by the backend: the request did not reach it. fetch itself failed
  // (offline: status 0), or the proxy in front answered for it (see `fallbackCode`)
  networkError: "network_error",
} as const;

export type KnownApiErrorCode = (typeof ApiErrorCode)[keyof typeof ApiErrorCode];

/** 401 codes that mean "the session may just need a refresh". */
export const REFRESHABLE_401_CODES: ReadonlySet<string> = new Set([
  ApiErrorCode.unauthorized,
  ApiErrorCode.tokenExpired,
  ApiErrorCode.authRequired,
]);

/** Fallback codes when a response is not the envelope (mirrors the backend's map). */
const CODE_BY_STATUS: Record<number, string> = {
  400: "bad_request",
  401: ApiErrorCode.unauthorized,
  403: ApiErrorCode.forbidden,
  404: ApiErrorCode.notFound,
  405: "method_not_allowed",
  409: ApiErrorCode.conflict,
  413: "too_large",
  415: "unsupported_media_type",
  422: ApiErrorCode.invalidInput,
  429: ApiErrorCode.rateLimited,
  503: ApiErrorCode.serviceUnavailable,
};

/**
 * The code of a response that is not the envelope.
 *
 * The API always answers with the envelope, its own 500 included (`internal_error`).
 * So a 5xx without it was not written by the API but by what stands in front of it:
 * the Next rewrite answers a plain `500 Internal Server Error` when the backend is
 * down or restarting (every browser call goes through it), a gateway answers 502 / 504.
 * That is "the API could not be reached" (`network_error`), not a bug in it. The HTTP
 * status is kept on the error. 503 stays `service_unavailable` (services starting).
 */
export function fallbackCode(status: number): string {
  if (status in CODE_BY_STATUS) return CODE_BY_STATUS[status];
  if (status >= 500 || status === 0) return ApiErrorCode.networkError;
  return "http_error";
}

export interface ApiErrorInit {
  status: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
  retryAfterSeconds?: number | null;
  cause?: unknown;
}

export class ApiError extends Error {
  override readonly name = "ApiError";
  /** HTTP status; 0 when fetch itself failed (nothing answered). */
  readonly status: number;
  /** Stable machine-readable code: translate and branch on it. */
  readonly code: string;
  /** Every extra key of the envelope (`fields`, `retry_after_seconds`, `suggest`, `spans`...). */
  readonly details: Readonly<Record<string, unknown>>;
  /** 422 `invalid_input`: one entry per bad field (`loc` like `["body", "phone"]`). */
  readonly fields: readonly ErrorField[];
  /** From `retry_after_seconds` or the `Retry-After` header, when the backend said so. */
  readonly retryAfterSeconds: number | null;

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? {};
    this.fields = Array.isArray(this.details.fields) ? (this.details.fields as ErrorField[]) : [];
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  is(...codes: readonly string[]): boolean {
    return codes.includes(this.code);
  }

  /** 401 that means "sign in (again)". */
  get isAuthError(): boolean {
    return this.status === 401 && REFRESHABLE_401_CODES.has(this.code);
  }

  get isRateLimited(): boolean {
    return this.code === ApiErrorCode.rateLimited;
  }

  /**
   * The API could not be reached: fetch failed (offline, status 0), or the proxy in
   * front answered a 5xx without the envelope (backend down, restarting, wrong port).
   * `checkHealth()` tells "down" from "services starting".
   */
  get isNetworkError(): boolean {
    return this.code === ApiErrorCode.networkError;
  }

  /** `not_found` on a module route (`/community/reference`, `/ai/assistant`): hide that module. */
  get isModuleOff(): boolean {
    return this.status === 404;
  }

  /**
   * 422 field errors keyed by field name (the last `loc` segment after `body`), first
   * message wins: `{ phone: "value is not a valid phone number" }`.
   */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const f of this.fields) {
      const loc = f.loc.filter((p) => p !== "body");
      const key = loc.length ? loc.join(".") : "_";
      if (!(key in out)) out[key] = f.msg;
    }
    return out;
  }
}

/** `instanceof` plus duck typing, so it also works across duplicated module instances. */
export function isApiError(value: unknown): value is ApiError {
  if (value instanceof ApiError) return true;
  if (typeof value !== "object" || value === null) return false;
  const v = value as { name?: unknown; code?: unknown; status?: unknown };
  return v.name === "ApiError" && typeof v.code === "string" && typeof v.status === "number";
}

function isEnvelope(body: unknown): body is ErrorEnvelope {
  if (typeof body !== "object" || body === null) return false;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) return false;
  return typeof (error as { code?: unknown }).code === "string";
}

function readRetryAfter(details: Record<string, unknown>, headers?: Headers | null): number | null {
  const fromBody = details.retry_after_seconds;
  if (typeof fromBody === "number" && Number.isFinite(fromBody)) return fromBody;
  const header = headers?.get("retry-after");
  if (header) {
    const n = Number(header);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Build an ApiError from a non-2xx response body. `body` may be the parsed JSON,
 * raw text, or undefined (empty body); anything that is not the envelope falls
 * back to a code derived from the status.
 */
export function parseErrorEnvelope(
  status: number,
  body: unknown,
  headers?: Headers | null,
): ApiError {
  let parsed: unknown = body;
  if (typeof body === "string") {
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = undefined;
    }
  }
  if (isEnvelope(parsed)) {
    const { code, message, ...rest } = parsed.error;
    const details = rest as Record<string, unknown>;
    return new ApiError({
      status,
      code,
      message: typeof message === "string" && message ? message : code,
      details,
      retryAfterSeconds: readRetryAfter(details, headers),
    });
  }
  const code = fallbackCode(status);
  return new ApiError({
    status,
    code,
    message: `HTTP ${status} without the error envelope`,
    retryAfterSeconds: readRetryAfter({}, headers),
  });
}

/** Read the envelope from a Response without consuming it (clones first). */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = await response.clone().text();
  } catch {
    body = undefined;
  }
  return parseErrorEnvelope(response.status, body, response.headers);
}

/** Wrap anything thrown around a call (fetch failures, aborts) into an ApiError. */
export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new ApiError({ status: 0, code: "aborted", message: "request aborted", cause: error });
  }
  const message = error instanceof Error ? error.message : "network error";
  return new ApiError({
    status: 0,
    code: ApiErrorCode.networkError,
    message,
    cause: error,
  });
}
