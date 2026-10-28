import { describe, expect, it } from "vitest";

import type { Health } from "@/lib/api";

import { HEALTH_TONE, healthState } from "../health";

const report = (worker: { silent: boolean } | null, status: "ok" | "error" = "ok") =>
  ({
    status,
    checks: {},
    worker: worker ? { last_seen_at: null, seconds_ago: null, silent: worker.silent, silent_after_seconds: 60 } : null,
  }) as NonNullable<Extract<Health, { ok: true }>["report"]>;

describe("healthState", () => {
  it("is unknown before the first answer", () => {
    expect(healthState(null)).toBe("unknown");
    expect(HEALTH_TONE.unknown).toBe("muted");
  });
  it("is ok when every check passes and the worker is alive", () => {
    expect(healthState({ ok: true, report: report({ silent: false }) })).toBe("ok");
    expect(healthState({ ok: true, report: report(null) })).toBe("ok");
  });
  it("names a silent worker apart", () => {
    expect(healthState({ ok: true, report: report({ silent: true }) })).toBe("worker");
    expect(HEALTH_TONE.worker).toBe("amber");
  });
  it("is degraded while the services start, down when nothing answers", () => {
    expect(healthState({ ok: false, report: null, reason: "starting" })).toBe("degraded");
    expect(healthState({ ok: false, report: null, reason: "unreachable" })).toBe("down");
    expect(HEALTH_TONE.down).toBe("red");
  });
});
