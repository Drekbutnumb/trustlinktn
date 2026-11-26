import { daysBefore, DEMO_CLAIM } from "../demo";

describe("demo claim", () => {
  it("reads a complete claim from demo-claim.json", () => {
    expect(DEMO_CLAIM.store).toMatch(/^https:\/\//);
    expect(DEMO_CLAIM.title.length).toBeGreaterThan(0);
    expect(DEMO_CLAIM.title.length).toBeLessThanOrEqual(120);
    expect(DEMO_CLAIM.text.length).toBeGreaterThanOrEqual(20);
    expect(typeof DEMO_CLAIM.daysAgo).toBe("number");
  });

  it("dates the incident a few days back, never in the future", () => {
    expect(daysBefore("2026-11-25", 6)).toBe("2026-11-19");
    expect(daysBefore("2026-03-02", 3)).toBe("2026-02-27");
    expect(daysBefore("2026-11-25", -4)).toBe("2026-11-25");
  });
});
