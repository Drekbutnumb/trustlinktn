import type { components } from "./schema";

export type ErrorEnvelope = components["schemas"]["ErrorOut"];
export type ErrorField = components["schemas"]["ErrorField"];

export const ApiErrorCode = {
  unauthorized: "unauthorized",
  tokenExpired: "token_expired",
  authRequired: "auth_required",
  refreshSuperseded: "refresh_superseded",
  otpInvalid: "otp_invalid",
  otpLocked: "otp_locked",
  forbidden: "forbidden",
  accountInactive: "account_inactive",
  lookupsSuspended: "lookups_suspended",
  filingSuspended: "filing_suspended",
  storeRequired: "store_required",
  conflictOfInterest: "conflict_of_interest",
  adminOnly: "admin_only",
  verifiedStoreRequired: "verified_store_required",
  notFound: "not_found",
  conflict: "conflict",
  invalidInput: "invalid_input",
  invalidIdentifier: "invalid_identifier",
  rateLimited: "rate_limited",
  internalError: "internal_error",
  serviceUnavailable: "service_unavailable",
  conversationNotFound: "conversation_not_found",
  messageNotFound: "message_not_found",
  networkError: "network_error",
} as const;

export type KnownApiErrorCode = (typeof ApiErrorCode)[keyof typeof ApiErrorCode];

export const REFRESHABLE_401_CODES: ReadonlySet<string> = new Set([
  ApiErrorCode.unauthorized,
  ApiErrorCode.tokenExpired,
  ApiErrorCode.authRequired,
]);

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
  readonly status: number;
  readonly code: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly fields: readonly ErrorField[];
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

  get isAuthError(): boolean {
    return this.status === 401 && REFRESHABLE_401_CODES.has(this.code);
  }

  get isRateLimited(): boolean {
    return this.code === ApiErrorCode.rateLimited;
  }

  get isNetworkError(): boolean {
    return this.code === ApiErrorCode.networkError;
  }

  get isModuleOff(): boolean {
    return this.status === 404;
  }

  get requestId(): string | null {
    const value = this.details.request_id;
    return typeof value === "string" && value ? value : null;
  }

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

export async function errorFromResponse(response: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = await response.clone().text();
  } catch {
    body = undefined;
  }
  return parseErrorEnvelope(response.status, body, response.headers);
}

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
