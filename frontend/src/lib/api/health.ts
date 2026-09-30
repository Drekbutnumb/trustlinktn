/**
 * `GET /health` (api map section 1 "Health", no `/api/v1`): 200 `{status: "ok",
 * checks}` or 503 with the same body while Postgres / Redis / storage start
 * (cold start about 30 s). Use it for a "services starting" banner.
 */
import { api, unwrap } from "./client";
import { toApiError } from "./errors";
import type { components } from "./schema";

export type HealthReport = components["schemas"]["HealthReport"];

function getHealth(signal?: AbortSignal) {
  return api.GET("/health", { signal });
}

export type Health =
  | { ok: true; report: HealthReport }
  /** 503: one of the checks failed (`report.checks[name].error`). */
  | { ok: false; report: HealthReport | null; reason: "starting" }
  /**
   * The API process itself could not be reached: fetch failed, or the Next rewrite
   * answered for it (a plain 500 when nothing listens on `API_ORIGIN`).
   */
  | { ok: false; report: null; reason: "unreachable" };

/** Never throws for a backend that is down (that is an answer); only when aborted. */
export async function checkHealth(options: { signal?: AbortSignal } = {}): Promise<Health> {
  let result: Awaited<ReturnType<typeof getHealth>>;
  try {
    result = await getHealth(options.signal);
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.code === "aborted") throw apiError;
    return { ok: false, report: null, reason: "unreachable" };
  }
  if (result.data) return { ok: true, report: result.data };
  if (result.response.status === 503) {
    const report = (result.error ?? null) as HealthReport | null;
    return { ok: false, report: report && "checks" in report ? report : null, reason: "starting" };
  }
  return { ok: false, report: null, reason: "unreachable" };
}

/** `GET /health/live`: true while the API process answers (checks nothing else). */
export async function checkLiveness(options: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    await unwrap(api.GET("/health/live", { signal: options.signal }));
    return true;
  } catch {
    return false;
  }
}
