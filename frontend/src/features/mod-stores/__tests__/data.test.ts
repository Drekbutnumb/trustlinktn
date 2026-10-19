import { describe, expect, it } from "vitest";

import type { OwnershipItem, Score } from "../api";
import {
  breakdownOf,
  canConfirm,
  CHECK_RESULTS,
  isPageBody,
  known,
  looksLikeLink,
  looksLikeUuid,
  OWNERSHIP_FILTERS,
  OWNERSHIP_REASONS,
  partOf,
  scoreKey,
  SHORTCUTS,
  tierRules,
} from "../data";
import {
  ageLevel,
  countBy,
  DAY_MS,
  findCode,
  HOUR_MS,
  matchesQuery,
  moveCursor,
  nextAfter,
  reasonValid,
  secondsLeft,
  shortId,
  splitRanges,
} from "../kit/logic";

const NOW = Date.parse("2026-10-07T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

function item(over: Partial<OwnershipItem> = {}): OwnershipItem {
  return {
    id: "01a1146f-8462-7ef0-86f4-124866a44841",
    code: "TL-CTSCE7",
    status: "pending_review",
    method: "screenshot",
    expires_at: new Date(NOW + 40 * HOUR_MS).toISOString(),
    last_check_result: null,
    last_check_message: null,
    instructions: "",
    store: { platform: "instagram", handle: "nouveau.shop.demo", url: "https://x" },
    requested_by: "u1",
    requested_at: ago(2 * HOUR_MS),
    evidence_id: "e1",
    snapshot_id: null,
    attempts: 0,
    store_currently_verified: false,
    verified_by_requester: false,
    ...over,
  };
}

function score(over: Partial<Score> = {}, breakdown: Record<string, unknown> = {}): Score {
  return {
    cluster_id: "c1",
    side: "seller",
    score: 62.5,
    tier: "multiple_reports",
    proposed_tier: "corroborated",
    score_version: "v1",
    computed_at: ago(HOUR_MS),
    breakdown: {
      independent_groups: 3,
      reviewed: 3,
      under_review: 0,
      claims: [
        { claim_id: "a", group: "g1", weight: 0.4 },
        { claim_id: "b", group: "g2", weight: 0.9 },
      ],
      params: { saturation: 2, half_life_days: 365, min_reporters: 2, enter: 40, stay: 30 },
      ...breakdown,
    },
    ...over,
  };
}

describe("ages", () => {
  const t = { warn: HOUR_MS, late: DAY_MS };
  it("turns amber, then red, after the thresholds", () => {
    expect(ageLevel(ago(10 * 60_000), NOW, t)).toBe("fresh");
    expect(ageLevel(ago(2 * HOUR_MS), NOW, t)).toBe("warn");
    expect(ageLevel(ago(2 * DAY_MS), NOW, t)).toBe("late");
    expect(ageLevel(null, NOW, t)).toBe("fresh");
    expect(ageLevel("not a date", NOW, t)).toBe("fresh");
  });
});

describe("the queue", () => {
  it("opens the next case after a decision, else the one before", () => {
    expect(nextAfter(["a", "b", "c"], "b")).toBe("c");
    expect(nextAfter(["a", "b", "c"], "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(["a", "b"], "zz")).toBe("a");
  });

  it("moves J / K inside the list without wrapping", () => {
    expect(moveCursor(3, -1, 1)).toBe(0);
    expect(moveCursor(3, -1, -1)).toBe(2);
    expect(moveCursor(3, 2, 1)).toBe(2);
    expect(moveCursor(3, 0, -1)).toBe(0);
    expect(moveCursor(0, 0, 1)).toBe(-1);
  });

  it("counts each filter and searches the list", () => {
    const items = [
      item(),
      item({ id: "2", last_check_result: "code_not_found" }),
      item({ id: "3", store_currently_verified: true }),
      item({ id: "4", expires_at: new Date(NOW + HOUR_MS).toISOString() }),
    ];
    expect(countBy(items, OWNERSHIP_FILTERS, NOW)).toEqual({
      all: 4,
      checked: 1,
      ownedElsewhere: 1,
      expiring: 1,
    });
    expect(matchesQuery("NOUVEAU", "nouveau.shop.demo")).toBe(true);
    expect(matchesQuery("", null)).toBe(true);
    expect(matchesQuery("tl-x", "TL-CTSCE7", null)).toBe(false);
  });

  it("checks the written reason against the API's limits", () => {
    expect(reasonValid("   ok  ", { min: 5, max: 10 })).toBe(false);
    expect(reasonValid("assez long", { min: 5, max: 10 })).toBe(true);
    expect(reasonValid("beaucoup trop long", { min: 5, max: 10 })).toBe(false);
  });

  it("shortens ids and counts the seconds of a link", () => {
    // time-ordered ids share their start: the end tells them apart
    expect(shortId("01a1146f-861a-7d43-9a2b-4c2e9b7d5a10")).toBe("9b7d5a10");
    expect(shortId("01a1146f-861a-7d43-9a2b-4c2e9b7d5a11")).not.toBe(
      shortId("01a1146f-861a-7d43-9a2b-4c2e9b7d5a10"),
    );
    expect(shortId(null)).toBe("");
    expect(secondsLeft(NOW, 300, NOW + 100_000)).toBe(200);
    expect(secondsLeft(NOW, 300, NOW + 999_000)).toBe(0);
  });

  it("keeps the part in the URL, ownership by default", () => {
    expect(partOf("tiers")).toBe("tiers");
    expect(partOf("nope")).toBe("ownership");
    expect(partOf(null)).toBe("ownership");
  });

  it("has a key for every decision and a ready reason list for each", () => {
    expect(SHORTCUTS.ownership.map((s) => s.id)).toEqual(["move", "open", "approve", "reject"]);
    expect(OWNERSHIP_REASONS.approve.length).toBeGreaterThan(0);
    expect(OWNERSHIP_REASONS.reject.length).toBeGreaterThan(0);
  });

  it("flags a code the automation read outside the bio, never a screenshot", () => {
    const body = { method: "bio_code", last_check_result: "code_in_page_body" } as const;
    expect(isPageBody(item({ ...body, evidence_id: null }))).toBe(true);
    expect(isPageBody(item({ last_check_result: "code_in_page_body" }))).toBe(false);
    expect(isPageBody(item({ method: "bio_code", last_check_result: "code_found" }))).toBe(false);
    expect(known(CHECK_RESULTS, "code_in_page_body")).toBe("code_in_page_body");
    expect(OWNERSHIP_REASONS.reject).toContain("codeByVisitor");
  });
});

describe("the code on a page", () => {
  it("finds the code like the backend: letters and digits only, any case", () => {
    expect(findCode("TL-CTSCE7", "Vêtements femme | TL-CTSCE7")).toEqual([[18, 27]]);
    expect(findCode("TL-CTSCE7", "bio: tl ctsce7 ok")).toEqual([[5, 14]]);
    expect(findCode("TL-CTSCE7", "nothing here")).toEqual([]);
    expect(findCode("", "x")).toEqual([]);
  });

  it("splits a text around the found places", () => {
    const text = "a TL-AB b";
    expect(splitRanges(text, findCode("TL-AB", text))).toEqual([
      ["a ", false],
      ["TL-AB", true],
      [" b", false],
    ]);
    expect(splitRanges("x", [])).toEqual([["x", false]]);
  });
});

describe("top tiers", () => {
  it("reads the breakdown safely, heaviest claim first", () => {
    const b = breakdownOf(score());
    expect(b.claims.map((c) => c.claim_id)).toEqual(["b", "a"]);
    expect(b.params.enter).toBe(40);
    expect(breakdownOf(score({}, { claims: "junk", params: null })).claims).toEqual([]);
  });

  it("says which facts put the target at the top tier", () => {
    expect(tierRules(score())).toEqual([
      { id: "reporters", value: 3, need: 2, met: true },
      { id: "score", value: 62.5, need: 40, met: true },
    ]);
    // already at the top tier: the lower "stay" threshold applies
    expect(tierRules(score({ tier: "corroborated", score: 35 }))[1]).toMatchObject({
      need: 30,
      met: true,
    });
  });

  it("confirms only what waits for it", () => {
    expect(canConfirm(score())).toBe(true);
    expect(canConfirm(score({ proposed_tier: null }))).toBe(false);
    expect(scoreKey(score())).toBe("c1:seller");
  });

  it("tells ids and links apart, and names known codes only", () => {
    expect(looksLikeUuid("01a1146f-861a-7d43-a279-fa82932ba661")).toBe(true);
    expect(looksLikeUuid("01a1146f")).toBe(false);
    expect(looksLikeLink("instagram.com/shop")).toBe(true);
    expect(looksLikeLink("ab")).toBe(false);
    expect(known(["a", "b"] as const, "b")).toBe("b");
    expect(known(["a", "b"] as const, "c")).toBeNull();
  });
});
