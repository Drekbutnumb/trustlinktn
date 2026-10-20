import { describe, expect, it } from "vitest";

import {
  ageHours,
  ageLevel,
  ageParts,
  axisTicks,
  briefingFacts,
  countText,
  dayX,
  DETAIL_ROUTE,
  factsOf,
  GROUPS,
  headOf,
  itemHref,
  labelEvery,
  lastWeek,
  linePath,
  niceMax,
  oldestWaiting,
  parsePart,
  PARTS,
  platformName,
  QUEUES,
  type QueueSummary,
  sectionHref,
  shortcutOf,
  SHORTCUTS,
  shortId,
  sortedCounts,
  stepIndex,
  sumOf,
  targetText,
  totalWaiting,
  valueY,
  type WaitingItem,
} from "../data";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-10-07T12:00:00Z");
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR).toISOString();

const item = (id: string, hoursAgo: number): WaitingItem => ({
  id,
  at: iso(hoursAgo),
  title: id,
  href: `/x/${id}`,
});

const summary = (count: number, head: WaitingItem[] = [], more = false): QueueSummary => ({
  count,
  more,
  head,
  facts: [],
});

describe("parts", () => {
  it("reads ?part= and falls back to today", () => {
    expect(parsePart("mine")).toBe("mine");
    expect(parsePart("numbers")).toBe("numbers");
    expect(parsePart("impact")).toBe("impact");
    expect(shortcutOf({ key: "4" })).toBe("partImpact");
    expect(parsePart("nope")).toBe("today");
    expect(parsePart(null)).toBe("today");
    expect(PARTS[0]).toBe("today");
  });
});

describe("links", () => {
  it("opens a section on a part", () => {
    expect(sectionHref("claims")).toBe("/moderation/claims");
    expect(sectionHref("claims", "final_review")).toBe("/moderation/claims?part=final_review");
  });
  it("opens an item by its route or in its list", () => {
    expect(DETAIL_ROUTE.claims).toBe("route");
    expect(itemHref("claims", "abc")).toBe("/moderation/claims/abc");
    expect(itemHref("evidence", "e1")).toBe("/moderation/evidence/e1");
    expect(itemHref("tickets", "t1")).toBe("/moderation/tickets/t1");
    expect(itemHref("stores", "o1", "ownership")).toBe("/moderation/stores?part=ownership&id=o1");
    expect(itemHref("market", "p1", "reports", { t: "product" })).toBe(
      "/moderation/market?part=reports&id=p1&t=product",
    );
    expect(itemHref("stores", "c1:seller", "tiers")).toBe(
      "/moderation/stores?part=tiers&id=c1%3Aseller",
    );
  });
});

describe("queues", () => {
  it("have unique ids, a known group and coherent thresholds", () => {
    const ids = QUEUES.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of QUEUES) {
      expect(GROUPS).toContain(q.group);
      expect(q.warnH).toBeGreaterThan(0);
      expect(q.lateH).toBeGreaterThan(q.warnH);
    }
  });
});

describe("ages", () => {
  it("counts hours since a date, never negative", () => {
    expect(ageHours(iso(5), NOW)).toBeCloseTo(5);
    expect(ageHours(iso(-2), NOW)).toBe(0);
    expect(ageHours("not a date", NOW)).toBe(0);
    expect(ageHours(null, NOW)).toBe(0);
  });
  it("turns amber then red after the thresholds", () => {
    const q = { warnH: 12, lateH: 24 };
    expect(ageLevel(3, q)).toBe("fresh");
    expect(ageLevel(12, q)).toBe("warn");
    expect(ageLevel(30, q)).toBe("late");
  });
  it("is short: minutes, hours, then days", () => {
    expect(ageParts(0.25)).toEqual({ unit: "min", n: 15 });
    expect(ageParts(0)).toEqual({ unit: "min", n: 1 });
    expect(ageParts(21.7)).toEqual({ unit: "h", n: 21 });
    expect(ageParts(24 * 54 + 3)).toEqual({ unit: "d", n: 54 });
  });
});

describe("summaries", () => {
  it("keeps the oldest items first, cut to five", () => {
    const head = headOf([
      item("a", 1),
      item("b", 9),
      item("c", 3),
      item("d", 2),
      item("e", 7),
      item("f", 5),
    ]);
    expect(head.map((i) => i.id)).toEqual(["b", "e", "f", "c", "d"]);
  });
  it("drops the zero facts", () => {
    expect(
      factsOf([
        { key: "overdue", n: 0 },
        { key: "received", n: 2 },
      ]),
    ).toEqual([{ key: "received", n: 2 }]);
  });
  it("says 'at least' when a page was full", () => {
    expect(countText(200, true)).toBe("200+");
    expect(countText(3, false)).toBe("3");
  });
  it("adds what waits on staff only", () => {
    const queues = [
      { id: "a", waitsOn: "staff" as const },
      { id: "b", waitsOn: "member" as const },
      { id: "c", waitsOn: "staff" as const },
    ];
    expect(totalWaiting({ a: summary(2), b: summary(5), c: summary(1, [], true) }, queues)).toEqual(
      {
        n: 3,
        more: true,
      },
    );
  });
  it("finds the item that waits longest on staff", () => {
    const queues = [
      { id: "a", waitsOn: "staff" as const },
      { id: "b", waitsOn: "member" as const },
      { id: "c", waitsOn: "staff" as const },
    ];
    const best = oldestWaiting(
      {
        a: summary(1, [item("a1", 4)]),
        b: summary(1, [item("b1", 90)]),
        c: summary(1, [item("c1", 20)]),
      },
      queues,
    );
    expect(best?.queue.id).toBe("c");
    expect(best?.item.id).toBe("c1");
    expect(oldestWaiting({}, queues)).toBeNull();
  });
});

describe("keyboard", () => {
  it("maps keys to actions, never with a modifier", () => {
    expect(shortcutOf({ key: "j" })).toBe("next");
    expect(shortcutOf({ key: "K" })).toBe("prev");
    expect(shortcutOf({ key: "Enter" })).toBe("open");
    expect(shortcutOf({ key: "2" })).toBe("partMine");
    expect(shortcutOf({ key: "r", ctrlKey: true })).toBeNull();
    expect(shortcutOf({ key: "x" })).toBeNull();
    expect(new Set(SHORTCUTS.map((s) => s.key)).size).toBe(SHORTCUTS.length);
  });
  it("steps through a list and wraps around", () => {
    expect(stepIndex(-1, 1, 4)).toBe(0);
    expect(stepIndex(-1, -1, 4)).toBe(3);
    expect(stepIndex(3, 1, 4)).toBe(0);
    expect(stepIndex(0, -1, 4)).toBe(3);
    expect(stepIndex(0, 1, 0)).toBe(-1);
  });
});

describe("chart geometry", () => {
  it("rounds the axis top", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(12)).toBe(20);
    expect(niceMax(23)).toBe(25);
    expect(niceMax(100)).toBe(100);
  });
  it("labels fewer days as the period grows", () => {
    expect(labelEvery(7)).toBe(1);
    expect(labelEvery(30)).toBe(5);
    expect(labelEvery(90)).toBe(15);
  });
  it("places days and values inside the box", () => {
    const box = { width: 130, height: 100, padStart: 30, padBottom: 20, padTop: 0 };
    expect(dayX(0, 4, box)).toEqual({ x: 42.5, slot: 25 });
    expect(dayX(3, 4, box).x).toBe(117.5);
    expect(valueY(0, 10, box)).toBe(80);
    expect(valueY(10, 10, box)).toBe(0);
    expect(valueY(5, 10, box)).toBe(40);
  });
  it("writes a path and the axis numbers", () => {
    expect(linePath([])).toBe("");
    expect(
      linePath([
        [0, 1],
        [2.25, 3],
      ]),
    ).toBe("M0 1 L2.3 3");
    expect(axisTicks(10)).toEqual([0, 5, 10]);
    expect(axisTicks(25)).toEqual([0, 25]);
  });
});

describe("counts", () => {
  it("sorts the biggest first and drops zeros", () => {
    expect(sortedCounts({ b: 2, a: 2, c: 0, d: 5 })).toEqual([
      ["d", 5],
      ["a", 2],
      ["b", 2],
    ]);
    expect(sumOf({ a: 1, b: 4 })).toBe(5);
    expect(sumOf(null)).toBe(0);
  });
  it("shortens an id to eight characters", () => {
    expect(shortId("01a1146f-cb85-78ab-ad4b-77882a28597a")).toBe("2a28597a");
  });
  it("names a platform, and leaves an unknown one to the page", () => {
    expect(platformName("tiktok")).toBe("TikTok");
    expect(platformName("facebook")).toBe("Facebook");
    expect(platformName("whatsapp")).toBe("Whatsapp");
    expect(platformName("unknown")).toBeNull();
    expect(platformName(null)).toBeNull();
  });
  it("writes a watcher target in the app's form", () => {
    expect(targetText("facebook: @electro.bizerte.demo")).toBe("Facebook · @electro.bizerte.demo");
    expect(targetText("+216 •• ••• 107")).toBe("+216 •• ••• 107");
    expect(targetText("https://shop.tn")).toBe("https://shop.tn");
  });
});

describe("the briefing's facts", () => {
  it("writes the rules' facts, in their order, from the numbers", () => {
    const facts = briefingFacts({
      claims_filed_24h: 7,
      fast_tracked_24h: 1,
      claims_waiting_review: 3,
      oldest_waiting_hours: 21,
      waiting_final_review: 1,
      posts_24h: 11,
      comments_24h: 22,
      open_content_reports: { user: 1, ai: 1 },
      open_alerts: { "claim_spike:attention": 1, "vote_ring:info": 2 },
      open_attention_alerts: 1,
    });
    expect(facts.map((f) => f.key)).toEqual(["alerts", "waiting", "finalReview", "reports", "day"]);
    expect(facts[0]?.values).toEqual({ n: 1, kinds: "claim_spike" });
    expect(facts[1]?.values).toEqual({ n: 3, h: 21 });
    expect(facts[3]?.values).toEqual({ n: 2, ai: 1 });
    expect(facts[4]?.values).toEqual({ filed: 7, fast: 1, posts: 11, comments: 22 });
  });
  it("keeps only the day when nothing waits", () => {
    const facts = briefingFacts({ claims_filed_24h: 0, open_attention_alerts: 0 });
    expect(facts.map((f) => f.key)).toEqual(["day"]);
    expect(briefingFacts(null).map((f) => f.key)).toEqual(["day"]);
  });
  it("says when the oldest age is unknown", () => {
    const facts = briefingFacts({ claims_waiting_review: 2, oldest_waiting_hours: null });
    expect(facts[0]?.values).toEqual({ n: 2, h: -1 });
  });
});

describe("lastWeek", () => {
  it("adds up the days for the strip that replaces an empty last 24 hours", () => {
    const day = (filed: number, approved: number, lookups: number) => ({
      claims_filed: filed,
      claims_approved: approved,
      lookups,
    });
    expect(lastWeek([day(1, 0, 4), day(2, 1, 0), day(0, 0, 3)])).toEqual([
      { key: "claims_filed", n: 3 },
      { key: "claims_approved", n: 1 },
      { key: "lookups", n: 7 },
    ]);
    expect(lastWeek([]).every((x) => x.n === 0)).toBe(true);
  });
});
