// @vitest-environment node
import { describe, expect, it } from "vitest";

import { PARTS, READ_ONLY_PARTS } from "../data";
import {
  aiLine,
  bars,
  lastMinute,
  latencyOf,
  minutesText,
  ratePerMinute,
  workerTone,
} from "../health-data";

const BUCKETS = [5, 10, 25, 30000];

describe("health panel data", () => {
  it("is a part of Système that moderators can read too", () => {
    expect(PARTS).toContain("health");
    expect(READ_ONLY_PARTS).toContain("health");
  });

  it("averages requests per minute and reads the last minute", () => {
    expect(ratePerMinute(90, 60)).toBe(1.5);
    expect(ratePerMinute(5, 0)).toBe(0);
    expect(lastMinute([{ count: 1 }, { count: 7 }])).toBe(7);
    expect(lastMinute([])).toBe(0);
  });

  it("says a latency as the bucket's upper bound, above the last one, or nothing", () => {
    expect(latencyOf(25, BUCKETS, 3)).toEqual({ kind: "le", ms: 25 });
    expect(latencyOf(null, BUCKETS, 3)).toEqual({ kind: "over", ms: 30000 });
    expect(latencyOf(null, BUCKETS, 0)).toEqual({ kind: "none" });
  });

  it("scales the bars to the busiest minute and keeps errors visible", () => {
    const out = bars([
      { at: "a", count: 0, errors_5xx: 0 },
      { at: "b", count: 50, errors_5xx: 1 },
      { at: "c", count: 100, errors_5xx: 0 },
    ]);
    expect(out.map((b) => b.height)).toEqual([0, 50, 100]);
    expect(out[1]!.errorHeight).toBe(4);
  });

  it("tells a live, a silent and a never-seen worker apart", () => {
    expect(workerTone({ last_seen_at: "2026-10-19T10:00:00Z", silent: false })).toBe("ok");
    expect(workerTone({ last_seen_at: "2026-10-19T10:00:00Z", silent: true })).toBe("silent");
    expect(workerTone({ last_seen_at: null, silent: true })).toBe("never");
  });

  it("names the AI engine and rounds the oldest wait to minutes", () => {
    expect(aiLine({ ai_enabled: false, engine: "internal" })).toBe("off");
    expect(aiLine({ ai_enabled: true, engine: "external" })).toBe("external");
    expect(aiLine({ ai_enabled: true, engine: "internal" })).toBe("internal");
    expect(minutesText(150)).toBe(3);
    expect(minutesText(null)).toBeNull();
  });
});
