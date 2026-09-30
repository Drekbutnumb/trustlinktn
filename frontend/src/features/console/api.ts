/**
 * The console's API surface: one call (`POST /lookup/store`, api map 3.1),
 * the mapping of its failures to the error states of the drawing, and the
 * `GET /health` check that tells "services starting" from "unreachable".
 */
import {
  ApiErrorCode,
  checkHealth,
  isApiError,
  lookupStore,
  toApiError,
  type Health,
  type StoreLookup,
} from "@/lib/api";

import type { ScanError } from "./types";

export interface ScanLookupOptions {
  signal?: AbortSignal;
}

/** Signature the state machine depends on (injected in tests). */
export type ScanLookup = (url: string, options: ScanLookupOptions) => Promise<StoreLookup>;

/** Store scanner: public, no sign-in, 60 / hour / IP. */
export const scanStore: ScanLookup = (url, options) => lookupStore(url, options);

/**
 * Branch on the backend `code`, never on the status (api map 2.2):
 * - `rate_limited` -> "réessayez dans N s" (retry_after_seconds / Retry-After);
 * - `network_error` / `service_unavailable` -> backend unreachable or starting
 *   (`network_error` is also what a backend that is down looks like through the Next
 *   rewrite: a 5xx without the envelope; `refineScanError` then asks `/health`);
 * - `auth_required` -> a wa.me / phone link: the phone gate;
 * - `invalid_identifier` / `invalid_input` -> not a store link: the unknown state;
 * - anything else -> a generic error with the code shown.
 */
export function toScanError(error: unknown): ScanError {
  const apiError = isApiError(error) ? error : toApiError(error);
  const base = {
    code: apiError.code,
    status: apiError.status,
    retryAfterSeconds: apiError.retryAfterSeconds,
    starting: apiError.code === ApiErrorCode.serviceUnavailable,
  };
  if (apiError.isRateLimited) return { ...base, kind: "rate_limited" };
  if (apiError.isNetworkError || apiError.code === ApiErrorCode.serviceUnavailable) {
    return { ...base, kind: "unreachable" };
  }
  if (apiError.isAuthError) return { ...base, kind: "auth" };
  if (apiError.is(ApiErrorCode.invalidIdentifier, ApiErrorCode.invalidInput)) {
    return { ...base, kind: "invalid" };
  }
  return { ...base, kind: "generic" };
}

/** `GET /health` (api map section 1) by default; tests inject a fake. */
export type ScanHealthCheck = (options: { signal?: AbortSignal }) => Promise<Health>;

/**
 * The health check never holds the console in "scanning" longer than this. The backend
 * bounds its own checks (2 s), and a backend that is down answers at once.
 */
export const HEALTH_CHECK_TIMEOUT_MS = 4000;

/**
 * A failed scan that `/health` can explain:
 * - the API was not reached (`network_error`: fetch failed, or the rewrite answered for it);
 * - the API answered its own 5xx (`internal_error`): it runs, but Postgres / Redis /
 *   storage behind it may still be starting (about 30 s after a cold start).
 */
export function needsHealthCheck(error: ScanError): boolean {
  if (error.starting) return false;
  return error.kind === "unreachable" || (error.kind === "generic" && error.status >= 500);
}

export interface RefineScanErrorOptions {
  health?: ScanHealthCheck;
  /** The scan's own signal: a reset / new scan also stops the check. */
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Ask `/health` what a server-side failure was. 503 with the report = the services are
 * starting: the console says so ("Les services démarrent") instead of "unreachable" or
 * the generic error. Any other answer keeps the scan's own error: healthy again, API
 * down (already "unreachable"), or a check that failed, was aborted or timed out.
 */
export async function refineScanError(
  error: ScanError,
  options: RefineScanErrorOptions = {},
): Promise<ScanError> {
  if (!needsHealthCheck(error)) return error;
  const { health = checkHealth, signal, timeoutMs = HEALTH_CHECK_TIMEOUT_MS } = options;
  if (signal?.aborted) return error;

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      abort();
      resolve(null);
    }, timeoutMs);
  });
  try {
    const report = await Promise.race([health({ signal: controller.signal }), timedOut]);
    if (report && !report.ok && report.reason === "starting") {
      return { ...error, kind: "unreachable", starting: true };
    }
  } catch {
    // The check itself failed or was aborted: the scan's own error stands.
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
  return error;
}

/**
 * `link_unresolved = true` (api map 3.1): nothing matched this link: a share link
 * (vm.tiktok.com, fb.me) or a Tayara listing the backend cannot tie to a store.
 * It does not say the page is private or unreachable, so the copy does not either.
 */
export function blockedError(): ScanError {
  return {
    kind: "blocked",
    code: "link_unresolved",
    status: 200,
    retryAfterSeconds: null,
    starting: false,
  };
}
