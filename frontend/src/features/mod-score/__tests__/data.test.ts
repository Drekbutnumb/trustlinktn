import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  curvePath,
  curveSteps,
  explainOf,
  factorFill,
  FACTORS,
  groupLetter,
  invalidFields,
  lettersByGroup,
  LINK_CODES,
  rawOf,
  rawTicks,
  scoreAt,
  scoreY,
  settingsOf,
  WHAT_IF_FIELDS,
} from "../data";

const V2 = {
  score: 45.12,
  raw: 1.2,
  candidate_tier: "corroborated",
  independent_groups: 2,
  reviewed: 4,
  under_review: 0,
  under_final_review: 0,
  claims: [
    {
      claim_id: "c1",
      group: "u1",
      weight: 0.72,
      factors: { type: 1.2, evidence: 0.6, credibility: 1, outcome: 1, decay: 1 },
      strength: 1,
      age_days: 9,
      live: true,
      counted: true,
    },
    { claim_id: "c2", group: "u1", weight: 0.5, factors: null, live: true, counted: false },
    { claim_id: "c3", group: "u4", weight: 0.48, live: false, counted: true },
  ],
  groups: [
    {
      group: "u1",
      claim_ids: ["c1", "c2"],
      reporters: 3,
      weight: 0.72,
      live: true,
      reasons: { similar_photo: 1, created_together: 2 },
      links: [{ code: "created_together", a: "c1", b: "c2", hours: 0.7, accounts: 2 }],
    },
    { group: "u4", claim_ids: ["c3"], reporters: 1, weight: 0.48, live: true, reasons: {} },
  ],
  held_by: [{ alert_id: "a1", kind: "sybil_filing", since: "2026-10-19T08:00:00Z" }],
  params: { saturation: 2, half_life_days: 365, min_reporters: 2, enter: 40, stay: 30 },
};

describe("explainOf", () => {
  it("reads the factors, the groups with their reasons and the held alerts", () => {
    const e = explainOf(V2, 0);
    expect(e.score).toBe(45.12);
    expect(e.claims[0].factors).toEqual({
      type: 1.2,
      evidence: 0.6,
      credibility: 1,
      outcome: 1,
      decay: 1,
    });
    expect(e.claims[1].factors).toBeNull();
    expect(e.claims[2].live).toBe(false);
    expect(e.groups[0].reasons).toEqual([
      { code: "created_together", n: 2 },
      { code: "similar_photo", n: 1 },
    ]);
    expect(e.groups[0].links[0]).toMatchObject({ code: "created_together", hours: 0.7 });
    expect(e.groups[1].links).toEqual([]);
    expect(e.held_by.map((h) => h.kind)).toEqual(["sybil_filing"]);
    expect(rawOf(e)).toBe(1.2);
  });

  it("falls back on a v1 breakdown: groups from the claims, default params", () => {
    const e = explainOf(
      {
        claims: [
          { claim_id: "c1", group: "g", weight: 0.4 },
          { claim_id: "c2", group: "g", weight: 0.6 },
        ],
      },
      12,
    );
    expect(e.score).toBe(12);
    expect(e.groups).toEqual([
      expect.objectContaining({ group: "g", claim_ids: ["c1", "c2"], weight: 0.6, reasons: [] }),
    ]);
    expect(e.params.saturation).toBe(2);
    expect(rawOf(e)).toBe(0.6);
    expect(explainOf(null, 3).claims).toEqual([]);
  });
});

describe("the saturation curve", () => {
  it("follows 100 × (1 − e^(−raw / saturation))", () => {
    expect(scoreAt(0, 2)).toBe(0);
    expect(scoreAt(2, 2)).toBeCloseTo(63.21, 2);
    expect(scoreY(100)).toBeLessThan(scoreY(0));
    expect(curvePath(2, 6).startsWith("M")).toBe(true);
    expect(curvePath(2, 6, undefined, 10).split("L")).toHaveLength(11);
  });

  it("shows that each group adds less than the one before", () => {
    const groups = explainOf(
      {
        groups: [1, 1, 1, 1].map((w, i) => ({ group: `g${i}`, claim_ids: [`c${i}`], weight: w })),
      },
      0,
    ).groups;
    const steps = curveSteps(groups, 2);
    expect(steps.map((s) => s.raw)).toEqual([1, 2, 3, 4]);
    const gains = steps.map((s) => s.gain);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    expect(steps.at(-1)!.score).toBeLessThan(100);
  });

  it("puts ticks along the raw axis", () => {
    expect(rawTicks(2)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(rawTicks(6)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe("helpers", () => {
  it("names groups A, B … Z, AA", () => {
    expect([0, 1, 25, 26, 27].map(groupLetter)).toEqual(["A", "B", "Z", "AA", "AB"]);
    expect(lettersByGroup([{ group: "x" }, { group: "y" }]).get("y")).toBe("B");
  });

  it("fills each factor against its own maximum", () => {
    expect(factorFill("evidence", 0.6)).toBeCloseTo(0.6);
    expect(factorFill("credibility", 1.5)).toBe(1);
    expect(factorFill("type", 3)).toBe(1);
    expect(factorFill("decay", -1)).toBe(0);
  });

  it("sends only filled settings inside their limits", () => {
    const values = {
      score_saturation: "3,5",
      corroborated_score_enter: "",
      image_phash_max_distance: "99",
    };
    expect(settingsOf(values)).toEqual({ score_saturation: 3.5 });
    expect(invalidFields(values)).toEqual(["image_phash_max_distance"]);
  });
});

describe("words", () => {
  const all = { fr, ar, en } as const;
  it.each(Object.keys(all) as (keyof typeof all)[])("has every score word in %s", (locale) => {
    const m = (all[locale] as unknown as { modScore: Record<string, Record<string, unknown>> })
      .modScore;
    for (const f of FACTORS) expect(m.factors[f.key]).toBeTruthy();
    for (const code of LINK_CODES) expect(m.reasons[code]).toBeTruthy();
    const fields = (m.whatIf as { fields: Record<string, string> }).fields;
    for (const f of WHAT_IF_FIELDS) expect(fields[f.key]).toBeTruthy();
  });
});
