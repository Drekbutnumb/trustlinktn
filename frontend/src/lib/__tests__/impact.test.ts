import { describe, expect, it } from "vitest";

import { IMPACT_GROUPS, IMPACT_TILES, type Impact, shareOf, shownValue, tilesOf } from "../impact";

const IMPACT: Impact = {
  since: null,
  until: "2026-10-19",
  min_count: 5,
  claims_filed: 24,
  answers: { asked: 20, answered: null, answered_in_time: 0, median_hours: null, timed: null },
  outcomes: [],
  appeals: { filed: null, decided: 0, overturned: 0, upheld: 0 },
  fast_track: { fast_tracked: 5, confirmed: 0, pulled_back: 0, waiting: 5 },
  public_path: {
    published_unverified: null,
    then_verified: 0,
    pulled_back: 0,
    still_unverified: null,
  },
  abuse: {
    label_words_refused: 25,
    numbers_refused: 11,
    refused_in_messages: 8,
    reused_files: 0,
    edit_signs: null,
    strikes: 0,
    strike_restrictions: 0,
    lookalike_checks: 8,
    pay_first_warnings: null,
  },
  lookups: { store_lookups: 43, orders: 55, checked_before: 41 },
  computed_at: "2026-10-19T19:24:52Z",
};

describe("impact tiles", () => {
  it("every group has tiles and every tile reads a number or null", () => {
    for (const group of IMPACT_GROUPS) expect(tilesOf(group).length).toBeGreaterThan(0);
    for (const tile of IMPACT_TILES) {
      const v = tile.value(IMPACT);
      expect(v === null || typeof v === "number").toBe(true);
    }
  });

  it("a share needs both numbers and a positive base", () => {
    expect(shareOf(41, 55)).toBe(75);
    expect(shareOf(null, 55)).toBeNull();
    expect(shareOf(3, 0)).toBeNull();
    expect(shareOf(3, null)).toBeNull();
  });

  it("a hidden count says 'under the minimum', zero stays zero", () => {
    expect(shownValue(0, 5)).toEqual({ kind: "value", n: 0 });
    expect(shownValue(null, 5)).toEqual({ kind: "hidden", min: 5 });
    expect(shownValue(null, null)).toEqual({ kind: "none" });
  });
});
