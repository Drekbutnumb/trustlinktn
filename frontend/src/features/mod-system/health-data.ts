export const HEALTH_REFRESH_MS = 10_000;

export const HEALTH_TILES = ["rate", "errors", "p95", "client", "worker", "outbox", "ai"] as const;
export type HealthTile = (typeof HEALTH_TILES)[number];

export const CLIENT_ERROR_SOURCES = ["web", "app"] as const;

export const WORKER_COMMAND = "uv run arq app.workers.main.WorkerSettings";

export function ratePerMinute(total: number, minutes: number): number {
  if (minutes <= 0) return 0;
  return Math.round((total / minutes) * 10) / 10;
}

export function lastMinute(perMinute: readonly { count: number }[]): number {
  return perMinute.length ? perMinute[perMinute.length - 1]!.count : 0;
}

export type Latency = { kind: "le"; ms: number } | { kind: "over"; ms: number } | { kind: "none" };

export function latencyOf(
  ms: number | null | undefined,
  buckets: readonly number[],
  seen: number,
): Latency {
  if (!seen) return { kind: "none" };
  if (ms === null || ms === undefined)
    return { kind: "over", ms: buckets[buckets.length - 1] ?? 0 };
  return { kind: "le", ms };
}

export interface Bar {
  at: string;
  count: number;
  errors: number;
  height: number;
  errorHeight: number;
}

export function bars(
  perMinute: readonly { at: string; count: number; errors_5xx: number }[],
): Bar[] {
  const max = Math.max(1, ...perMinute.map((m) => m.count));
  return perMinute.map((m) => ({
    at: m.at,
    count: m.count,
    errors: m.errors_5xx,
    height: m.count ? Math.max(4, Math.round((m.count / max) * 100)) : 0,
    errorHeight: m.errors_5xx ? Math.max(4, Math.round((m.errors_5xx / max) * 100)) : 0,
  }));
}

export type WorkerTone = "ok" | "silent" | "never";

export function workerTone(worker: { last_seen_at: string | null; silent: boolean }): WorkerTone {
  if (!worker.last_seen_at) return "never";
  return worker.silent ? "silent" : "ok";
}

export type AiLine = "off" | "internal" | "external";

export function aiLine(ai: { ai_enabled: boolean; engine: string }): AiLine {
  if (!ai.ai_enabled) return "off";
  return ai.engine === "external" ? "external" : "internal";
}

export function minutesText(seconds: number | null | undefined): number | null {
  if (seconds === null || seconds === undefined) return null;
  return Math.max(0, Math.round(seconds / 60));
}

export const API_PREFIX = "/api/v1";

export function shortRoute(route: string): { method: string; path: string } {
  const at = route.indexOf(" ");
  if (at < 0) return { method: "", path: route };
  const path = route.slice(at + 1);
  return {
    method: route.slice(0, at),
    path: path.startsWith(API_PREFIX) ? path.slice(API_PREFIX.length) || "/" : path,
  };
}
