import { describe, expect, it } from "vitest";

import { cardOf, initialsOf, platformName } from "../adapters";
import type { DisputeCard } from "../api";
import { stepOf } from "../data";
import { agoOf, dayKeyOf, groupByDay, subOf, tunisDay } from "../rules";

// 2026-10-05 14:00 in Tunis (UTC+1).
const NOW = new Date("2026-10-05T13:00:00Z");

describe("days in Tunis", () => {
  it("counts the Tunisian calendar day, not UTC", () => {
    // 23:30 UTC on the 4th is 00:30 on the 5th in Tunis.
    expect(tunisDay(new Date("2026-10-04T23:30:00Z"))).toBe("2026-10-05");
  });

  it("groups today, yesterday, this week, then dates", () => {
    expect(dayKeyOf("2026-10-05T08:00:00Z", NOW)).toBe("today");
    expect(dayKeyOf("2026-10-04T08:00:00Z", NOW)).toBe("yesterday");
    expect(dayKeyOf("2026-10-01T08:00:00Z", NOW)).toBe("week");
    expect(dayKeyOf("2026-09-20T08:00:00Z", NOW)).toBe("date:2026-09-20");
  });

  it("keeps the feed's order and opens a group when the day changes", () => {
    const items = ["2026-10-05T12:00:00Z", "2026-10-05T09:00:00Z", "2026-10-04T09:00:00Z"];
    expect(groupByDay(items, (x) => x, NOW).map((g) => [g.key, g.items.length])).toEqual([
      ["today", 2],
      ["yesterday", 1],
    ]);
  });
});

describe("agoOf", () => {
  it("says minutes, hours, yesterday or a date", () => {
    expect(agoOf("2026-10-05T12:59:40Z", NOW)).toEqual({ key: "now" });
    expect(agoOf("2026-10-05T12:48:00Z", NOW)).toEqual({ key: "minutes", values: { n: 12 } });
    expect(agoOf("2026-10-05T08:00:00Z", NOW)).toEqual({ key: "hours", values: { n: 5 } });
    expect(agoOf("2026-10-04T08:00:00Z", NOW)).toEqual({ key: "yesterday" });
    expect(agoOf("2026-09-20T08:00:00Z", NOW).key).toBe("date");
  });
});

describe("cards", () => {
  const CARD = {
    case_number: "TL-2026-0017",
    title: { text: "Taille différente", masks: [], withheld: false },
    story: {
      text: "Appelez le •••",
      masks: [{ start: 11, end: 14, kind: "phone" }],
      withheld: false,
    },
    respondent: {
      kind: "store",
      name: "Mode Sfax",
      platform: "facebook",
      handle: "mode.sfax.demo",
      url: "https://www.facebook.com/mode.sfax.demo/",
      profile_id: "p-1",
      slug: null,
      carrier_code: null,
      owner_verified: true,
      verification_kind: "social",
    },
    claimant: { kind: "buyer", member_since: 2025 },
    public_state: "verified",
    status: "closed_by_moderation",
    answered: true,
    outcome: {
      code: "contradicted",
      category: "contested",
      set_by: "moderator",
      at: "2026-10-05T01:00:00Z",
      reason: null,
    },
    type: "wrong_variant",
    amount: "65.000",
    currency: "TND",
    incident_date: "2026-09-05",
    platform: "facebook",
    filed_at: "2026-09-06T07:00:00Z",
    published_at: "2026-09-06T12:00:00Z",
    activity_at: "2026-10-05T01:00:00Z",
    response_deadline: null,
    claimant_side: { entries: 1, proofs: 2, last_at: null },
    respondent_side: { entries: 1, proofs: 1, last_at: null },
    last_move: { kind: "outcome", side: null, at: "2026-10-05T01:00:00Z" },
    proofs: [],
    reply: null,
    mine: null,
  } as unknown as DisputeCard;

  it("turns the API card into the feed's model", () => {
    const card = cardOf(
      CARD,
      { kind: (c) => `k:${c}`, type: (c) => `t:${c}` },
      (n, p) => `/p/${n}/${p}`,
    );
    expect(card.target).toMatchObject({
      name: "Mode Sfax",
      initials: "MS",
      platform: "Facebook",
      link: "facebook.com/mode.sfax.demo",
      verified: true,
    });
    expect(card.status).toBe("decided");
    expect(card.ending).toEqual({
      outcome: "contradicted",
      by: "moderator",
      at: "2026-10-05T01:00:00Z",
    });
    expect(card.typeLabel).toBe("t:wrong_variant");
    expect(card.story).toEqual([
      { kind: "text", text: "Appelez le " },
      { kind: "mask", what: "phone" },
    ]);
    expect(card.mine).toBeNull();
  });

  it("writes initials, platform names and the step", () => {
    expect(initialsOf("Chic Store")).toBe("CS");
    expect(initialsOf("montres.sousse.demo")).toBe("MS");
    expect(platformName("tiktok")).toBe("TikTok");
    expect(stepOf("awaiting", false)).toBe(2);
    expect(stepOf("disputed", true)).toBe(4);
    expect(stepOf("resolved", true)).toBe(5);
  });
});

describe("subOf (the agenda's line under an item)", () => {
  it("an order: its first item, its number, its store, as separate pieces", () => {
    expect(
      subOf({
        claim_id: null,
        title: "Ensemble de minis savons",
        order_reference: "ORD-XFMJDU",
        side: "buyer",
        kind: "orders_to_confirm",
        store: { name: "Dar Rayhana" },
      } as never),
    ).toEqual(["Ensemble de minis savons", "#ORD-XFMJDU", "Dar Rayhana"]);
  });
  it("a dispute: its title in quotes", () => {
    expect(subOf({ claim_id: "c1", title: "Colis refusé" } as never)).toEqual(["« Colis refusé »"]);
  });
});
