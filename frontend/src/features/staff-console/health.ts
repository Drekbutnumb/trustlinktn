import type { Health } from "@/lib/api";

export type HealthState = "unknown" | "ok" | "worker" | "degraded" | "down";

export const HEALTH_POLL_MS = 30_000;

export function healthState(health: Health | null): HealthState {
  if (!health) return "unknown";
  if (!health.ok) return health.reason === "unreachable" ? "down" : "degraded";
  if (health.report.worker?.silent) return "worker";
  if (health.report.status !== "ok") return "degraded";
  return "ok";
}

export type HealthTone = "green" | "amber" | "red" | "muted";

export const HEALTH_TONE: Record<HealthState, HealthTone> = {
  unknown: "muted",
  ok: "green",
  worker: "amber",
  degraded: "amber",
  down: "red",
};
