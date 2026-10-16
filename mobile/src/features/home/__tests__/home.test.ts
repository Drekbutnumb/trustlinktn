/**
 * The phone home's pure rules: the hub's detection, the feed's filter and rows, "À vous"'s links
 * and clock, the reading of lookup words, the bell's sentences and links. (The website's own
 * rules synced in `web/` are tested in frontend/.)
 */
import { describe, expect, it } from "@jest/globals";

import {
  absoluteUrl,
  barHeight,
  clockOf,
  feedRows,
  filterCards,
  NO_FILTER,
  proofPath,
  todoHref,
} from "../data";
import { detect, hubKindOf, parseTunisianPhone } from "../detect";
import { nameIn } from "../names";
import { dayGroup, markRead, notificationHref, notificationRows, viewOf } from "../notifications";
import { cardOf } from "../web/adapters";
import type { DisputeCard } from "../web/api";
import type { FeedCard } from "../web/types";

const NOW = new Date("2026-10-05T13:00:00Z");

function card(extra: Partial<FeedCard> = {}): FeedCard {
  return {
    caseNumber: "TL-2026-0023",
    at: "2026-10-05T12:30:00Z",
    filedAt: "2026-10-05T12:30:00Z",
    typeLabel: null,
    amount: "86.000",
    currency: "TND",
    target: {
      kind: "store",
      name: "Promo Nabeul",
      initials: "PN",
      platform: "Facebook",
      link: "facebook.com/promo.nabeul.demo",
      href: null,
      profileId: "p-1",
      verified: true,
    },
    state: "unverified",
    status: "awaiting",
    mine: null,
    claimant: { since: 2025, entries: 1, proofs: 2 },
    respondent: { entries: 0, proofs: 0 },
    title: [{ kind: "text", text: "Sweat commandé en L, reçu en S" }],
    story: [{ kind: "text", text: "Reçu en S." }],
    proofs: [],
    reply: null,
    deadline: "2026-10-15T12:00:00Z",
    ending: null,
    ...extra,
  };
}

describe("the hub's box", () => {
  it("tells a store link, a number and words apart", () => {
    expect(hubKindOf("instagram.com/chic.store.demo")).toBe("store");
    expect(hubKindOf("vm.tiktok.com/abc")).toBe("store");
    expect(hubKindOf("www.ma-boutique.tn")).toBe("store");
    expect(hubKindOf("+216 22 123 456")).toBe("number");
    expect(hubKindOf("wa.me/21622123456")).toBe("number");
    expect(hubKindOf("robe lin")).toBe("words");
    expect(hubKindOf("   ")).toBeNull();
  });

  it("sends a number as E.164 and shows it grouped", () => {
    expect(detect("22 123 456")).toEqual({
      kind: "phone",
      value: "+21622123456",
      display: "+216 22 123 456",
    });
    expect(parseTunisianPhone("0021622123456")?.e164).toBe("+21622123456");
    expect(parseTunisianPhone("2212345")).toBeNull();
    expect(parseTunisianPhone("+33612345678")).toBeNull();
  });
});

describe("the feed", () => {
  const cards = [
    card({ caseNumber: "A", state: "verified", status: "resolved", at: "2026-10-05T12:00:00Z" }),
    card({ caseNumber: "B", state: "unverified", status: "decided", at: "2026-10-04T09:00:00Z" }),
    card({
      caseNumber: "C",
      state: "final_review",
      status: "disputed",
      at: "2026-10-04T08:00:00Z",
    }),
    card({ caseNumber: "D", state: "verified", status: "awaiting", at: "2026-09-20T08:00:00Z" }),
  ];

  it("keeps every card without a filter, and filters by state and edge", () => {
    expect(filterCards(cards, NO_FILTER)).toHaveLength(4);
    expect(
      filterCards(cards, { state: "verified", status: null }).map((c) => c.caseNumber),
    ).toEqual(["A", "D"]);
    // "Contesté" keeps a moderator's decision too, as on the website
    expect(
      filterCards(cards, { state: null, status: "disputed" }).map((c) => c.caseNumber),
    ).toEqual(["B", "C"]);
    expect(filterCards(cards, { state: "verified", status: "disputed" })).toEqual([]);
  });

  it("puts a day row before each day's cards, in the feed's order", () => {
    const rows = feedRows(cards, NOW);
    expect(rows.map((r) => (r.type === "day" ? `${r.day}:${r.count}` : r.key))).toEqual([
      "today:1",
      "A",
      "yesterday:2",
      "B",
      "C",
      "date:2026-09-20:1",
      "D",
    ]);
  });

  it("serves masked copies from the API's origin", () => {
    expect(proofPath("TL-1", 2)).toBe("/api/v1/public/disputes/TL-1/evidence/2");
    expect(absoluteUrl("/api/v1/x")).toMatch(/^https?:\/\/[^/]+\/api\/v1\/x$/);
    expect(absoluteUrl("https://files.example/x.jpg")).toBe("https://files.example/x.jpg");
  });

  it("turns an API card into the home's model with masked parts and proofs", () => {
    const api = {
      case_number: "TL-2026-0001",
      activity_at: "2026-10-05T10:00:00Z",
      filed_at: "2026-10-01T10:00:00Z",
      type: "wrong_size",
      amount: "60.000",
      currency: "TND",
      respondent: {
        kind: "store",
        name: "Chic Store",
        platform: "instagram",
        url: "https://instagram.com/chic.store.demo",
        handle: null,
        slug: "chic-store",
        profile_id: "p-9",
        owner_verified: true,
      },
      public_state: "verified",
      status: "resolved_by_agreement",
      mine: null,
      claimant: { member_since: 2024 },
      claimant_side: { entries: 2, proofs: 3 },
      respondent_side: { entries: 1, proofs: 1 },
      title: { text: "Taille", masks: [] },
      story: { text: "Story", masks: [] },
      proofs: [
        { number: 1, kind: "screenshot", status: "masked", url: null },
        { number: 2, kind: "photo", status: "awaiting_mask", url: null },
      ],
      reply: null,
      response_deadline: null,
      outcome: { code: "refunded", set_by: "both_parties", at: "2026-10-04T10:00:00Z" },
    } as unknown as DisputeCard;
    const c = cardOf(api, { kind: (k) => `kind:${k}`, type: (k) => `type:${k}` }, proofPath);
    expect(c.status).toBe("resolved");
    expect(c.target).toMatchObject({
      initials: "CS",
      platform: "Instagram",
      href: "/stores/chic-store",
    });
    expect(c.typeLabel).toBe("type:wrong_size");
    expect(c.proofs).toEqual([
      {
        number: 1,
        kindLabel: "kind:screenshot",
        src: "/api/v1/public/disputes/TL-2026-0001/evidence/1",
        masked: true,
      },
      { number: 2, kindLabel: "kind:photo", src: null, masked: false },
    ]);
    expect(c.ending).toEqual({
      outcome: "refunded",
      by: "both_parties",
      at: "2026-10-04T10:00:00Z",
    });
  });
});

describe("À vous", () => {
  it("leads each to-do to the page where it is done", () => {
    expect(todoHref({ claim_id: "c-1", order_id: null, kind: "dispute_turn" })).toBe(
      "/disputes/c-1",
    );
    expect(todoHref({ claim_id: null, order_id: "o-1", kind: "order_confirm" })).toBe(
      "/orders/o-1",
    );
    expect(todoHref({ claim_id: null, order_id: null, kind: "orders_to_ship" })).toBe(
      "/dashboard/orders",
    );
    expect(todoHref({ claim_id: null, order_id: null, kind: "rating_unanswered" })).toBe(
      "/dashboard/products",
    );
    expect(todoHref({ claim_id: null, order_id: null, kind: "dispute_late" })).toBe("/disputes");
  });

  it("counts the days and hours left and how much of the time remains", () => {
    const now = Date.parse("2026-10-05T12:00:00Z");
    const clock = clockOf(
      { deadline: "2026-10-07T16:00:00Z", started_at: "2026-10-01T12:00:00Z" },
      now,
    );
    expect(clock).toMatchObject({ d: 2, h: 4 });
    expect(clock!.rest).toBeCloseTo(52 / 148, 5);
    expect(clockOf({ deadline: "2026-10-01T00:00:00Z", started_at: null }, now)).toMatchObject({
      d: 0,
      h: 0,
      rest: 0,
    });
    expect(clockOf({ deadline: null, started_at: null }, now)).toBeNull();
  });

  it("draws the week's bars on the website's scale", () => {
    expect(barHeight(0, 10)).toBe(2);
    expect(barHeight(10, 10)).toBe(38);
    expect(barHeight(5, 0)).toBe(190); // a week with nothing on top: the scale is 1
  });
});

describe("lookup words", () => {
  const ref = {
    names: { claim_types: { wrong_size: { fr: "Mauvaise taille", ar: " ", en: null } } },
  };
  it("reads the database's word in the app's language, else nothing", () => {
    expect(nameIn(ref, "claim_types", "wrong_size", "fr")).toBe("Mauvaise taille");
    expect(nameIn(ref, "claim_types", "wrong_size", "ar")).toBeNull();
    expect(nameIn(ref, "claim_types", "wrong_size", "en")).toBeNull();
    expect(nameIn(ref, "claim_types", "missing", "fr")).toBeNull();
    expect(nameIn(null, "claim_outcomes", "refunded", "fr")).toBeNull();
  });
});

describe("the bell", () => {
  const note = (
    kind: string,
    payload: Record<string, unknown> = {},
    read = false,
    at = "2026-10-05T09:00:00Z",
  ) => ({
    id: `n-${kind}-${at}`,
    kind,
    payload,
    read,
    created_at: at,
  });

  it("words a kind, marks a fast-tracked approval, and falls back for an unknown kind", () => {
    expect(viewOf(note("claim.response", { claim_id: "c-1" }))).toMatchObject({
      key: "claimResponse",
      icon: "message",
      href: "/disputes/c-1",
      read: false,
    });
    expect(viewOf(note("claim.approved", { fast_tracked: true })).key).toBe("claimApprovedFast");
    expect(viewOf(note("something.new")).key).toBe("unknown");
  });

  it("links by the ids the payload carries, in the website's order", () => {
    expect(notificationHref({ profile_id: "p", claim_id: "c" })).toBe("/setup");
    expect(notificationHref({ conversation_id: "a b" })).toBe("/messages?c=a%20b");
    expect(notificationHref({ search_id: "s" })).toBe("/saved");
    expect(notificationHref({ post_id: "p-1" })).toBe("/posts/p-1");
    expect(notificationHref({ case_number: "TL-1" })).toBe("/disputes/TL-1");
    expect(notificationHref({ order_id: "o-1" })).toBe("/orders/o-1");
    expect(notificationHref({ product_id: "x" })).toBe("/products/x");
    expect(notificationHref({ claim_id: "" })).toBeNull();
  });

  it("groups by the Tunisian day and marks as read", () => {
    expect(dayGroup(new Date("2026-10-05T00:30:00Z"), NOW)).toBe("today");
    expect(dayGroup(new Date("2026-10-04T23:30:00Z"), NOW)).toBe("today"); // 00:30 on the 5th in Tunis (UTC+1)
    expect(dayGroup(new Date("2026-10-04T22:30:00Z"), NOW)).toBe("yesterday"); // 23:30 on the 4th in Tunis
    expect(dayGroup(new Date("2026-10-04T10:00:00Z"), NOW)).toBe("yesterday");
    expect(dayGroup(new Date("2026-09-01T10:00:00Z"), NOW)).toBe("earlier");
    const items = [
      viewOf(note("claim.response", {}, false, "2026-10-05T10:00:00Z")),
      viewOf(note("order.shipped", {}, false, "2026-10-04T10:00:00Z")),
      viewOf(note("order.placed", {}, true, "2026-10-04T09:00:00Z")),
    ];
    expect(
      notificationRows(items, NOW).map((r) => (r.type === "group" ? r.group : "item")),
    ).toEqual(["today", "item", "yesterday", "item", "item"]);
    expect(markRead(items, [items[0].id]).map((n) => n.read)).toEqual([true, false, true]);
    expect(markRead(items, "all").every((n) => n.read)).toBe(true);
  });
});
