import { describe, expect, it } from "vitest";

import {
  cleanCode,
  codeOk,
  DECISIONS,
  FLAG_DECISIONS,
  FLAG_STATUSES,
  known,
  overThreshold,
  partOf,
  ratioOf,
  READY_REASONS,
  statusOf,
  STATUS_DOT,
} from "../data";

describe("parts and states", () => {
  it("opens the flags unless the address names the trace", () => {
    expect(partOf(null)).toBe("flags");
    expect(partOf("trace")).toBe("trace");
    expect(partOf("other")).toBe("flags");
  });
  it("reads a flag state from the address, open by default", () => {
    expect(statusOf(null)).toBe("open");
    expect(statusOf("revoked")).toBe("revoked");
    expect(statusOf("nope")).toBe("open");
    for (const s of FLAG_STATUSES) expect(STATUS_DOT[s]).toBeTruthy();
  });
  it("gives every decision ready reasons, red only for revoking", () => {
    for (const d of DECISIONS) expect(READY_REASONS[d].length).toBeGreaterThan(0);
    expect(FLAG_DECISIONS.filter((d) => d.tone === "primary").map((d) => d.id)).toEqual(["revoke"]);
    const keys = FLAG_DECISIONS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(known(FLAG_STATUSES, "cleared")).toBe("cleared");
    expect(known(FLAG_STATUSES, "x")).toBeNull();
  });
});

describe("a code as typed", () => {
  it("is read the way the report prints it", () => {
    expect(cleanCode(" 7f3a-9c21 ")).toBe("7F3A9C21");
    expect(cleanCode("#7F3A 9C21")).toBe("7F3A9C21");
    expect(cleanCode("7f3a·9c21")).toBe("7F3A9C21");
  });
  it("is worth asking for only with 4 to 16 letters and digits", () => {
    expect(codeOk("7F3A9C21")).toBe(true);
    expect(codeOk("7f3a 9c21")).toBe(true);
    expect(codeOk("abc")).toBe(false);
    expect(codeOk("??????")).toBe(false);
    expect(codeOk("")).toBe(false);
  });
});

describe("checks against orders", () => {
  it("counts at least one order, as the nightly scan does", () => {
    expect(ratioOf({ checks: 28, orders: 0 })).toBe(28);
    expect(ratioOf({ checks: 10, orders: 4 })).toBe(2.5);
  });
  it("follows the scan's rule: a minimum of checks and more than ratio x orders", () => {
    const rule = { min_checks: 20, ratio: 5 };
    expect(overThreshold({ checks: 28, orders: 0 }, rule)).toBe(true);
    expect(overThreshold({ checks: 19, orders: 0 }, rule)).toBe(false);
    expect(overThreshold({ checks: 40, orders: 8 }, rule)).toBe(false);
    expect(overThreshold({ checks: 41, orders: 8 }, rule)).toBe(true);
  });
});
