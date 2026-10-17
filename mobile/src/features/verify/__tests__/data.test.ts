import fs from "node:fs";
import path from "node:path";

import type { PhoneLookup, StoreLookup } from "@/lib/api";

import {
  BAR_MAX,
  NO_MARKS,
  PRIVATE_ROWS,
  RECEIPT_KINDS_FALLBACK,
  absoluteUrl,
  agentItems,
  barIcon,
  barText,
  briefLines,
  buyerItems,
  chosenKind,
  countChips,
  countsOf,
  detectedPlatform,
  dropsUpload,
  followedOf,
  followsStore,
  humanize,
  initialsOf,
  isClaimStatus,
  linkMeta,
  matchCarriers,
  monoFit,
  monthDate,
  ownSides,
  pastedText,
  phoneAction,
  photoSummary,
  ratedCriteria,
  ratio,
  receiptErrorWord,
  receiptKinds,
  receiptReady,
  recentStores,
  reportCounts,
  rowOpens,
  searchFolded,
  shareFacts,
  shareLinkOf,
  shownRows,
  storeName,
  stripOf,
  suggest,
  targetOf,
  ticketLink,
  ticketReady,
  watermarkOf,
  watermarkText,
  whatsappShareHref,
} from "../data";

function result(extra: Partial<StoreLookup> = {}): StoreLookup {
  return {
    kind: "store",
    display: "tiktok.com/@bestdeals.tn.demo",
    is_self: false,
    link_unresolved: false,
    claims_by_buyers: {
      under_review: 1,
      under_review_by_type: {},
      under_final_review: 1,
      under_final_review_by_type: {},
      reviewed_total: 3,
      by_type: {},
      by_status: {},
      by_outcome: {},
      tier: "corroborated",
    },
    store: {
      owner_verified: false,
      verification_kind: null,
      verified_since: null,
      first_seen: "2026-03-01T10:00:00Z",
      current_handle: "bestdeals.tn.demo",
      previous_handles: [],
      name_changes: 0,
      business_phone: null,
      reviewed_claims: 3,
      answered: 1,
      settled: 0,
    },
    photos: { photos_indexed: 6, also_on_other_stores: 4, originals_registered: 0, examples: [] },
    commerce: null,
    claims_by_sellers: null,
    buyer_report: null,
    claims_as_delivery: null,
    delivery_agent_report: null,
    delivery_stats: null,
    reports: [],
    timeline: [],
    ...extra,
  } as StoreLookup;
}

const side = {
  under_review: 0,
  under_review_by_type: {},
  under_final_review: 0,
  under_final_review_by_type: {},
  reviewed_total: 0,
  by_type: {},
  by_status: {},
  by_outcome: {},
  tier: "none",
} as unknown as PhoneLookup["claims_by_buyers"];

function phone(extra: Partial<PhoneLookup> = {}): PhoneLookup {
  return {
    kind: "phone",
    display: "+216 29 510 107",
    is_self: false,
    link_unresolved: false,
    claims_by_buyers: side,
    claims_by_sellers: null,
    claims_as_delivery: null,
    buyer_report: null,
    delivery_agent_report: null,
    photos: null,
    commerce: null,
    store: null,
    delivery_stats: null,
    reports: [],
    timeline: [],
    ...extra,
  } as PhoneLookup;
}

const buyerReport = {
  reported: true,
  total: 2,
  distinct_stores: 2,
  tier: "several",
  orders_delivered_confirmed: 1,
  stores_delivered: 1,
  watermark: "LK-7F3A",
  items: [
    {
      month: "2026-09",
      type: "refused_parcel",
      status: "unanswered",
      outcome: null,
      buyer_replied: false,
    },
    {
      month: "2026-07",
      type: "refused_parcel",
      status: "disputed",
      outcome: null,
      buyer_replied: true,
    },
  ],
} as unknown as NonNullable<PhoneLookup["buyer_report"]>;

describe("what the box holds", () => {
  it("checks store links and numbers, never words", () => {
    expect(targetOf("")).toBeNull();
    expect(targetOf("   ")).toBeNull();
    expect(targetOf("robe rouge")).toBe("words");
    expect(targetOf("tiktok.com/@bestdeals.tn.demo")).toEqual({
      kind: "store",
      value: "tiktok.com/@bestdeals.tn.demo",
    });
    expect(targetOf("+216 22 123 456")).toEqual({ kind: "phone", value: "+21622123456" });
    expect(targetOf("22123456")).toEqual({ kind: "phone", value: "+21622123456" });
    // a WhatsApp link carries a number, not a store
    expect(targetOf("https://wa.me/21622123456")).toEqual({ kind: "phone", value: "+21622123456" });
  });

  it("shows a pasted number as +216 XX XXX XXX, anything else trimmed", () => {
    expect(pastedText(" 0021622123456 ")).toBe("+216 22 123 456");
    expect(pastedText("  instagram.com/chic.store.demo\n")).toBe("instagram.com/chic.store.demo");
  });

  it("names what it detected", () => {
    expect(detectedPlatform("instagram.com/chic.store.demo")).toBe("instagram");
    expect(detectedPlatform("vm.tiktok.com/abc")).toBe("tiktokShare");
    expect(detectedPlatform("22 123 456")).toBe("phone");
    expect(detectedPlatform("hello")).toBeNull();
    expect(detectedPlatform("")).toBeNull();
  });
});

describe("the suggestion list (the website's suggest.ts, synced)", () => {
  const carriers = [{ code: "colisexpress", name: "ColisExpress" }];
  const checks = {
    followed: [
      {
        store: { url: "instagram.com/chic.store.demo", name: "Chic", handle: "chic" },
        tier: "resolved",
      },
    ],
    recent: [
      {
        store: { url: "instagram.com/chic.store.demo", name: "Chic", handle: "chic" },
        tier: "resolved",
      },
      {
        store: { url: "tiktok.com/@bestdeals.tn.demo", name: "Best", handle: null },
        tier: "corroborated",
      },
    ],
  };

  it("lists the reader's stores once, followed first", () => {
    expect(recentStores(null)).toEqual([]);
    expect(recentStores(checks).map((s) => s.url)).toEqual([
      "instagram.com/chic.store.demo",
      "tiktok.com/@bestdeals.tn.demo",
    ]);
  });

  it("offers the check, a delivery company, 'not here' or the tip, then the reader's stores", () => {
    const recent = recentStores(checks);
    expect(suggest("", recent, carriers).groups.map((g) => g.key)).toEqual(["recent", "tip"]);
    expect(suggest("instagram.com/x", [], carriers).groups.map((g) => g.key)).toEqual(["check"]);
    expect(suggest("colis express", [], carriers).groups.map((g) => g.key)).toEqual(["company"]);
    expect(suggest("robe rouge", [], carriers).groups.map((g) => g.key)).toEqual(["notHere"]);
    // a number is a private check, never kept among the recent lines
    const number = suggest("22 123 456", recent, carriers);
    expect(number.groups[0]).toMatchObject({ key: "check" });
    expect(number.choices[0]).toMatchObject({ kind: "phone", value: "+21622123456" });
    expect(matchCarriers("colisexpress", carriers)).toHaveLength(1);
  });
});

describe("the scan strip", () => {
  it("shows nothing before a scan, then what was checked and for whom", () => {
    expect(stripOf({ step: "idle" }, false)).toBeNull();
    expect(stripOf({ step: "words" }, false)).toBeNull();
    expect(stripOf({ step: "store", input: "instagram.com/x" }, false)).toEqual({
      title: "scan",
      target: "instagram.com/x",
    });
    expect(stripOf({ step: "scanning", kind: "phone", target: "" }, false)).toEqual({
      title: "private",
      target: "",
    });
    expect(stripOf({ step: "phone", display: "+216 22 123 456" }, true)).toEqual({
      title: "buyer",
      target: "+216 22 123 456",
    });
    expect(stripOf({ step: "signIn" }, false)?.title).toBe("private");
  });

  it("folds the search while a check runs and once it answers, never on an error", () => {
    for (const step of ["scanning", "store", "phone", "signIn", "unresolved"] as const)
      expect(searchFolded(step)).toBe(true);
    for (const step of ["idle", "words", "error"] as const) expect(searchFolded(step)).toBe(false);
  });

  it("shows what was checked on one line, cut in the middle", () => {
    expect(barText("https://www.instagram.com/chic.store.demo/")).toBe("instagram.c…store.demo");
    expect(barText("instagram.com/chic.store.demo", 40)).toBe("instagram.com/chic.store.demo");
    expect(barText("+216 22 123 456")).toBe("+216 22 123 456");
    expect(barText("abcdefghij", 8)).toBe("abcd…hij");
    expect(barText("abcdefghij", 8)).toHaveLength(8);
    expect(monoFit(172, 13)).toBe(22);
    expect(monoFit(0, 13)).toBe(BAR_MAX);
    expect(monoFit(20, 13)).toBe(8);
    expect(barIcon("phone")).toBe("phone");
    expect(barIcon("instagram")).toBe("storefront");
    expect(barIcon("tayara")).toBe("storefront");
    expect(barIcon("link")).toBe("link");
    expect(barIcon(null)).toBe("link");
  });
});

describe("the report", () => {
  it("counts reviewed, under review (both waits), answers and settled, never one score", () => {
    expect(reportCounts(result())).toEqual({ reviewed: 3, under: 2, answered: 1, settled: 0 });
  });

  it("says no reports on record for an unknown store, never 'clean'", () => {
    const empty = result({
      claims_by_buyers: {
        ...result().claims_by_buyers,
        reviewed_total: 0,
        under_review: 0,
        under_final_review: 0,
      },
      store: null,
      photos: null,
    });
    expect(briefLines(empty).map((l) => l.key)).toEqual(["none", "notOwner"]);
  });

  it("lists the brief in the website's order", () => {
    const lines = briefLines(
      result({
        commerce: {
          orders_delivered_confirmed: 2,
          distinct_buyers: 2,
          ratings: { count: 0 },
        } as unknown as StoreLookup["commerce"],
      }),
    );
    expect(lines.map((l) => l.key)).toEqual(["reports", "notOwner", "answers", "photos", "orders"]);
    expect(lines[0]).toEqual({ key: "reports", values: { n: 3, under: 2 } });
  });

  it("puts facts on the share card, never a person", () => {
    expect(shareFacts(result()).map((f) => f.key)).toEqual(["reviewed", "answers", "photos"]);
    const empty = result({
      claims_by_buyers: { ...result().claims_by_buyers, reviewed_total: 0 },
      photos: null,
    });
    expect(shareFacts(empty)).toEqual([{ key: "reviewed", values: { n: 0 } }]);
  });

  it("counts by type, then status, then outcome, the biggest first, zeros left out", () => {
    expect(countsOf({ a: 1, b: 0, c: 3 })).toEqual([
      ["c", 3],
      ["a", 1],
    ]);
    expect(countsOf(null)).toEqual([]);
    const chips = countChips({
      by_type: { not_received: 2, unclassified: 1 },
      by_status: { unanswered: 3 },
      by_outcome: { refunded: 1, none: 0 },
    });
    expect(chips.map((c) => c.key)).toEqual([
      "type-not_received",
      "type-unclassified",
      "status-unanswered",
      "outcome-refunded",
    ]);
  });

  it("tells a fact found in both the statuses and the outcomes once", () => {
    // a claim left without an answer is `unanswered` as a status and as an outcome
    const chips = countChips({
      by_type: {},
      by_status: { unanswered: 3, disputed: 1 },
      by_outcome: { unanswered: 3, refunded: 1 },
    });
    expect(chips.map((c) => c.key)).toEqual([
      "status-unanswered",
      "status-disputed",
      "outcome-refunded",
    ]);
  });

  it("knows a store the reader already follows from her checks", () => {
    const checks = {
      followed: [{ store: { profile_id: "p-chic" } }],
      recent: [{ store: { profile_id: "p-best" } }],
    };
    expect(followsStore(checks, "p-chic")).toBe(true);
    // checked, not followed
    expect(followsStore(checks, "p-best")).toBe(false);
    // unknown: signed out or not loaded yet, or a store with nothing public
    expect(followsStore(null, "p-chic")).toBeNull();
    expect(followsStore(checks, null)).toBeNull();
  });

  it("starts '+ Suivre' from the report's own state, her tap winning", () => {
    const following = { viewer: { following: true } };
    const notFollowing = { viewer: { following: false } };
    // the report says it (`POST /lookup/store` `viewer`, signed in): "Suivie" at once
    expect(followedOf(null, following, null)).toBe(true);
    expect(followedOf(null, notFollowing, null)).toBe(false);
    // the report wins over checks read earlier
    expect(followedOf(null, notFollowing, true)).toBe(false);
    // a report read before the session came back (no viewer): her checks say it
    expect(followedOf(null, { viewer: null }, true)).toBe(true);
    expect(followedOf(null, {}, null)).toBe(false);
    // what she tapped here wins until the next report
    expect(followedOf(false, following, true)).toBe(false);
    expect(followedOf(true, notFollowing, false)).toBe(true);
  });

  it("words a known claim status, humanizes any other", () => {
    expect(isClaimStatus("resolved_by_agreement")).toBe(true);
    expect(isClaimStatus("something_new")).toBe(false);
    expect(humanize("something_new")).toBe("something new");
  });

  it("draws bars as a share, never dividing by zero", () => {
    expect(ratio(1, 4)).toBe(0.25);
    expect(ratio(3, 0)).toBe(0);
    expect(ratio(9, 4)).toBe(1);
  });

  it("sums the photos up in the drawn line", () => {
    const base = {
      photos_indexed: 12,
      also_on_other_stores: 4,
      originals_registered: 0,
      examples: [],
    };
    expect(photoSummary(base)).toMatchObject({
      line: "elsewhere",
      sub: "elsewhere",
      note: "index",
    });
    expect(photoSummary(base).values).toMatchObject({ n: 4, of: 12 });
    expect(
      photoSummary({ ...base, also_on_other_stores: 0, originals_registered: 3 }),
    ).toMatchObject({ line: "originals", sub: "originals", note: "originals" });
    expect(photoSummary({ ...base, also_on_other_stores: 0 })).toMatchObject({ line: "indexed" });
    expect(photoSummary({ ...base, photos_indexed: 0, also_on_other_stores: 0 }).line).toBe("none");
  });

  it("shows the criteria that have an average, in the window's order", () => {
    expect(ratedCriteria(null)).toEqual([]);
    expect(ratedCriteria({ packaging: 4.5, matches_photos: 3 })).toEqual([
      { code: "matches_photos", value: 3 },
      { code: "packaging", value: 4.5 },
    ]);
  });

  it("opens a row only once it is a public dispute", () => {
    const row = { type: null, status: "x", outcome: null, month: "2026-09" };
    expect(rowOpens({ ...row, state: "under_review", case_number: "TL-1" })).toBe(false);
    expect(rowOpens({ ...row, state: "verified", case_number: null })).toBe(false);
    expect(rowOpens({ ...row, state: "unverified", case_number: "TL-1" })).toBe(true);
  });

  it("names and marks the store", () => {
    expect(storeName(result())).toBe("bestdeals.tn.demo");
    expect(storeName(result({ store: null }))).toBe("tiktok.com/@bestdeals.tn.demo");
    expect(initialsOf("@bestdeals")).toBe("BE");
  });

  it("keeps the incident's month whatever the time zone", () => {
    expect(monthDate("2026-09").getUTCMonth()).toBe(8);
  });

  it("shares the short code's address, else the website's report page", () => {
    expect(shareLinkOf("https://t.tn/check/s/AB12CD34", "x", "https://web")).toBe(
      "https://t.tn/check/s/AB12CD34",
    );
    expect(shareLinkOf(null, "instagram.com/chic.store.demo", "https://web")).toBe(
      "https://web/check?q=instagram.com%2Fchic.store.demo",
    );
    expect(linkMeta("https://t.tn/check/s/AB12")).toBe("t.tn/check/s/AB12");
    expect(linkMeta(null)).toBe("");
    expect(whatsappShareHref("Best · Corroborés\nhttps://t.tn/x")).toBe(
      "https://wa.me/?text=Best%20%C2%B7%20Corrobor%C3%A9s%0Ahttps%3A%2F%2Ft.tn%2Fx",
    );
  });

  it("prefixes the API's relative photo paths", () => {
    expect(absoluteUrl("/api/v1/p.jpg", "http://api")).toBe("http://api/api/v1/p.jpg");
    expect(absoluteUrl("https://s3/p.jpg", "http://api")).toBe("https://s3/p.jpg");
    expect(absoluteUrl(null, "http://api")).toBeNull();
  });
});

describe("a number's report", () => {
  it("lets a verified store report the buyer, anyone else file about the number, nobody about oneself", () => {
    expect(phoneAction(phone(), false)).toEqual({ about: "number", line: "line", label: "file" });
    expect(phoneAction(phone(), true)).toMatchObject({ about: "buyer", label: "reportBuyer" });
    expect(phoneAction(phone({ buyer_report: buyerReport }), false)?.about).toBe("buyer");
    expect(phoneAction(phone({ is_self: true }), true)).toBeNull();
  });

  it("watermarks with the lookup's code and the reader's nickname", () => {
    expect(watermarkOf(phone())).toBeNull();
    expect(watermarkOf(phone({ buyer_report: buyerReport }))).toBe("LK-7F3A");
    expect(watermarkText("LK-7F3A", "@sami")).toBe("LK-7F3A · @sami");
    expect(watermarkText("LK-7F3A", null)).toBe("LK-7F3A");
  });

  it("shows six rows, then all of them", () => {
    const items = Array.from({ length: 9 }, (_, i) => i);
    expect(shownRows(items, false)).toHaveLength(PRIVATE_ROWS);
    expect(shownRows(items, true)).toHaveLength(9);
  });

  it("says whether the buyer or the agent replied", () => {
    expect(buyerItems(buyerReport).map((i) => i.replied)).toEqual([false, true]);
    const agent = {
      reported: true,
      total: 1,
      distinct_reporters: 1,
      tier: "one",
      watermark: "LK-1",
      items: [
        { month: "2026-08", type: "x", status: "disputed", outcome: null, agent_replied: true },
      ],
    } as unknown as NonNullable<PhoneLookup["delivery_agent_report"]>;
    expect(agentItems(agent)[0].replied).toBe(true);
  });

  it("shows one's own number on every side the API gives", () => {
    const own = phone({ is_self: true, claims_by_sellers: side, claims_as_delivery: null });
    expect(ownSides(own).map((s) => s.key)).toEqual(["asSeller", "asBuyer"]);
  });
});

describe("the proof of purchase", () => {
  it("offers the setting's kinds that are active evidence kinds, the fallback until the reference answers", () => {
    expect(receiptKinds(null)).toEqual([...RECEIPT_KINDS_FALLBACK]);
    expect(
      receiptKinds({
        rating_proof_kinds: ["purchase_receipt", "chat_screenshot", "parcel_label"],
        evidence_kinds: [{ code: "purchase_receipt" }, { code: "parcel_label" }],
      }),
    ).toEqual(["purchase_receipt", "parcel_label"]);
  });

  it("keeps the reader's kind while offered, else the first one", () => {
    expect(chosenKind(null, ["a", "b"])).toBe("a");
    expect(chosenKind("b", ["a", "b"])).toBe("b");
    expect(chosenKind("z", ["a", "b"])).toBe("a");
    expect(chosenKind(null, [])).toBeNull();
  });

  it("needs a file, a kind and the four marks", () => {
    const marks = { matches_photos: 5, delivery_time: 4, communication: 3, packaging: 5 };
    expect(receiptReady({ hasFile: true, kind: "purchase_receipt", marks })).toBe(true);
    expect(receiptReady({ hasFile: false, kind: "purchase_receipt", marks })).toBe(false);
    expect(receiptReady({ hasFile: true, kind: null, marks })).toBe(false);
    expect(receiptReady({ hasFile: true, kind: "x", marks: { ...marks, packaging: null } })).toBe(
      false,
    );
    expect(receiptReady({ hasFile: true, kind: "x", marks: NO_MARKS })).toBe(false);
  });

  it("words its own errors, then the shared codes, then the generic line", () => {
    const has = (c: string) => c === "file_too_large";
    expect(receiptErrorWord("receipt_reused", has)).toEqual({
      from: "receipt",
      code: "receipt_reused",
    });
    expect(receiptErrorWord("file_too_large", has)).toEqual({
      from: "codes",
      code: "file_too_large",
    });
    expect(receiptErrorWord("network_error", has)).toEqual({ from: "generic" });
  });

  it("uploads afresh once the file backed a rating", () => {
    expect(dropsUpload("receipt_reused")).toBe(true);
    expect(dropsUpload("already_rated")).toBe(true);
    expect(dropsUpload("own_store")).toBe(false);
  });
});

describe("the error ticket", () => {
  const base = {
    reason: "idea_bug",
    text: "Le nombre de commandes est faux ici.",
    textBad: false,
    proofRequired: false,
    proofs: 0,
  };
  it("needs a reason, 20 characters, no label word, a proof only when the subject asks", () => {
    expect(ticketReady(base)).toBe(true);
    expect(ticketReady({ ...base, reason: null })).toBe(false);
    expect(ticketReady({ ...base, text: "trop court" })).toBe(false);
    expect(ticketReady({ ...base, textBad: true })).toBe(false);
    expect(ticketReady({ ...base, proofRequired: true })).toBe(false);
    expect(ticketReady({ ...base, proofRequired: true, proofs: 1 })).toBe(true);
  });
  it("sends a link only when it is one", () => {
    expect(ticketLink("  short ")).toBeNull();
    expect(ticketLink(" instagram.com/chic.store.demo ")).toBe("instagram.com/chic.store.demo");
  });
});

describe("the words", () => {
  it("has every app-only word in the three languages", () => {
    const words = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "messages.json"), "utf8"),
    ) as Record<string, unknown>;
    const keys = (o: unknown, p = ""): string[] =>
      Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === "object" && v ? keys(v, `${p}${k}.`) : [`${p}${k}`],
      );
    const fr = keys(words.fr).sort();
    expect(keys(words.ar).sort()).toEqual(fr);
    expect(keys(words.en).sort()).toEqual(fr);
  });
});
