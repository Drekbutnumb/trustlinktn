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

export type ScanLookup = (url: string, options: ScanLookupOptions) => Promise<StoreLookup>;

export const scanStore: ScanLookup = (url, options) => lookupStore(url, options);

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

export type ScanHealthCheck = (options: { signal?: AbortSignal }) => Promise<Health>;

export const HEALTH_CHECK_TIMEOUT_MS = 4000;

export function needsHealthCheck(error: ScanError): boolean {
  if (error.starting) return false;
  return error.kind === "unreachable" || (error.kind === "generic" && error.status >= 500);
}

export interface RefineScanErrorOptions {
  health?: ScanHealthCheck;
  signal?: AbortSignal;
  timeoutMs?: number;
}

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
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
  return error;
}

export function blockedError(): ScanError {
  return {
    kind: "blocked",
    code: "link_unresolved",
    status: 200,
    retryAfterSeconds: null,
    starting: false,
  };
}
