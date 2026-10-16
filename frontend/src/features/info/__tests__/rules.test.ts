import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import { FACT_LINKS, OUTCOME_GROUPS, PUBLIC_STATES, RULE_SECTIONS, WHO_SEES } from "../data";
import { disputeNumbers, known, outcomesBySetter } from "../rules";

describe("the numbers of the dispute rules", () => {
  it("are all unknown until the reference answers (never a number of the page's own)", () => {
    expect(disputeNumbers(null)).toEqual({
      answer: null,
      turnDays: null,
      rounds: null,
      appealDays: null,
      minPhotos: null,
      minReporters: null,
      fastTrack: null,
    });
  });

  it("come from the settings and from each claim type's answer window", () => {
    const n = disputeNumbers({
      limits: {
        default_response_window_days: 10,
        thread_turn_window_days: 10,
        thread_max_rounds_per_side: 3,
        appeal_window_days: 7,
        claim_min_photos: 1,
        corroboration_min_reporters: 2,
        ai_fast_track_threshold: 0.9,
      },
      claim_types: [{ response_window_days: 14 }, { response_window_days: 7 }],
    });
    expect(n).toEqual({
      answer: { min: 7, max: 14 },
      turnDays: 10,
      rounds: 3,
      appealDays: 7,
      minPhotos: 1,
      minReporters: 2,
      fastTrack: 90,
    });
  });

  it("leave out odd values", () => {
    const n = disputeNumbers({
      limits: {
        thread_turn_window_days: 0,
        thread_max_rounds_per_side: 2.5,
        appeal_window_days: "7",
        ai_fast_track_threshold: 90,
      },
      claim_types: [{ response_window_days: null }],
    });
    expect(n.answer).toBeNull();
    expect(n.turnDays).toBeNull();
    expect(n.rounds).toBeNull();
    expect(n.appealDays).toBeNull();
    expect(n.fastTrack).toBeNull();
  });

  it("give one answer window when every type has the same", () => {
    expect(
      disputeNumbers({ limits: { default_response_window_days: 10 }, claim_types: [] }).answer,
    ).toEqual({ min: 10, max: 10 });
  });

  it("say whether a sentence carries its number", () => {
    expect(known(3)).toBe("known");
    expect(known(0)).toBe("known");
    expect(known(null)).toBe("unknown");
  });
});

describe("the outcomes", () => {
  it("are grouped by who sets them, an unknown setter left out", () => {
    const out = outcomesBySetter([
      { code: "refunded", set_by: "both_parties" },
      { code: "unanswered", set_by: "system" },
      { code: "contradicted", set_by: "moderator" },
      { code: "dismissed_manipulated", set_by: "moderator" },
      { code: "odd", set_by: "ai" },
    ]);
    expect(out.both_parties.map((o) => o.code)).toEqual(["refunded"]);
    expect(out.system.map((o) => o.code)).toEqual(["unanswered"]);
    expect(out.moderator.map((o) => o.code)).toEqual(["contradicted", "dismissed_manipulated"]);
    expect(outcomesBySetter(null)).toEqual({ both_parties: [], system: [], moderator: [] });
  });
});

describe("the words of the fact pages", () => {
  const info = fr.info;

  it("have a title for every section, state, outcome group and row", () => {
    for (const s of RULE_SECTIONS) expect(info.rules.titles[s]).toBeTruthy();
    for (const s of PUBLIC_STATES) expect(info.rules.public.states[s.key].k).toBeTruthy();
    for (const g of OUTCOME_GROUPS) expect(info.rules.end.groups[g].k).toBeTruthy();
    for (const r of WHO_SEES) {
      expect(info.privacy.rows[r.key].k).toBeTruthy();
      for (const v of r.who) expect(info.privacy.who[v]).toBeTruthy();
    }
    for (const l of FACT_LINKS) expect(info.links[l]).toBeTruthy();
  });

  it("show only masked copies and originals to the parties, as the hard rules say", () => {
    const originals = WHO_SEES.find((r) => r.key === "originals")!;
    expect(originals.who).toEqual(["you", "other", "staff"]);
    expect(WHO_SEES.find((r) => r.key === "phone")!.who).not.toContain("everyone");
    expect(WHO_SEES.find((r) => r.key === "score")!.who).toEqual(["nobody"]);
  });

  it("never write a deadline as a number of their own", () => {
    // the deadlines are ICU arguments ({days}, {n}, {min}…), filled from GET /reference
    const text = JSON.stringify(info.rules);
    expect(text).not.toMatch(/\b\d+\s*jours?\b/);
  });
});
