import fs from "node:fs";
import path from "node:path";

import type { StoreLookup } from "@/lib/api";

import {
  absoluteUrl,
  briefLines,
  detectedPlatform,
  initialsOf,
  monthDate,
  pastedText,
  reportCounts,
  rowOpens,
  shareLinkOf,
  storeName,
  targetOf,
  ticketLink,
  ticketReady,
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
  });

  it("prefixes the API's relative photo paths", () => {
    expect(absoluteUrl("/api/v1/p.jpg", "http://api")).toBe("http://api/api/v1/p.jpg");
    expect(absoluteUrl("https://s3/p.jpg", "http://api")).toBe("https://s3/p.jpg");
    expect(absoluteUrl(null, "http://api")).toBeNull();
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

describe("the copy of the website's classifier", () => {
  it("is the website's file, byte for byte under its header", () => {
    const here = fs
      .readFileSync(path.join(__dirname, "..", "detect.ts"), "utf8")
      .replace(/\r\n/g, "\n");
    const web = path.join(__dirname, "../../../../../frontend/src/lib/scan/detect.ts");
    if (!fs.existsSync(web)) return; // the app alone (no website next to it)
    const body = here.split("\n").slice(4).join("\n");
    expect(body).toBe(fs.readFileSync(web, "utf8").replace(/\r\n/g, "\n"));
  });
});
