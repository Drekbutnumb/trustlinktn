import { api, unwrap } from "./client";
import { toApiError } from "./errors";
import type { components } from "./schema";

export type HealthReport = components["schemas"]["HealthReport"];

function getHealth(signal?: AbortSignal) {
  return api.GET("/health", { signal });
}

export type Health =
  | { ok: true; report: HealthReport }
  | { ok: false; report: HealthReport | null; reason: "starting" }
  | { ok: false; report: null; reason: "unreachable" };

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

export async function checkLiveness(options: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    await unwrap(api.GET("/health/live", { signal: options.signal }));
    return true;
  } catch {
    return false;
  }
}
