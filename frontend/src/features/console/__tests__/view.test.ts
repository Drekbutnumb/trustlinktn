import { describe, expect, it } from "vitest";

import { TIERS } from "@/lib/api";

import { REPORT_TILES, STEP_COUNT, TIER_TABLE, tierDef } from "../data";
import { initialScanState } from "../hooks/useScan";
import {
  announcedStep,
  buildPermalink,
  capitalizeFirst,
  consoleChrome,
  displayPermalink,
  formatElapsed,
  handleFromDisplay,
  historyRows,
  initialOf,
  isEmptyResult,
  lateReplyCount,
  mapLookup,
  newScanId,
  resolveHeadline,
  responseWindow,
  whatsappShareUrl,
} from "../view";
import {
  CORROBORATED,
  DISPUTED,
  REFERENCE,
  RESOLVED,
  UNDER_FINAL_REVIEW,
  UNKNOWN_STORE,
  UNRESOLVED,
  side,
} from "./fixtures";

describe("tiers table", () => {
  it("has an entry for every tier the API can return, in order", () => {
    expect(TIER_TABLE.map((t) => t.code)).toEqual([...TIERS]);
    for (const tier of TIERS) expect(tierDef(tier).code).toBe(tier);
  });

  it("uses token colours only: red chip keeps white text, light hues take black", () => {
    // `--tier-corroborated` is the flag red (tokens.css).
    expect(tierDef("corroborated").chipClassName).toContain("bg-tier-corroborated");
    expect(tierDef("corroborated").chipClassName).toContain("text-white");
    for (const code of TIERS) {
      if (code === "corroborated") continue;
      expect(tierDef(code).chipClassName, code).toContain("text-black");
      expect(tierDef(code).chipClassName, code).not.toContain("text-white");
    }
    for (const def of TIER_TABLE) expect(def.chipClassName).not.toMatch(/#|rgb/);
  });
});

describe("mapLookup", () => {
  it("maps the corroborated demo store to a report", () => {
    const view = mapLookup(CORROBORATED);
    expect(view.kind).toBe("report");
    expect(view.tier).toBe("corroborated");
    expect(view.tierCount).toBe(3);
    expect(view.handle).toBe("bestdeals.tn.demo");
    expect(view.initial).toBe("B");
    expect(view.reviewed).toBe(3);
    expect(view.answered).toBe(0);
    expect(view.byType).toEqual([
      { code: "different_product", count: 2 },
      { code: "preorder_not_delivered", count: 1 },
    ]);
    expect(view.previousHandles).toEqual(["bestdeals.demo"]);
    expect(view.nameChanges).toBe(1);
    expect(view.photosAlsoOnOtherStores).toBe(4);
    expect(view.photosIndexed).toBe(4);
    expect(view.linked).toEqual([{ display: "bestdeals.demo", role: "former_name" }]);
    // Linked numbers are never public: the view carries no count for them.
    expect(view).not.toHaveProperty("linkedNumbers");
    expect(view.linkUnresolved).toBe(false);
  });

  it("maps all zeros to the empty state", () => {
    const view = mapLookup(UNKNOWN_STORE);
    expect(view.kind).toBe("empty");
    expect(view.tier).toBe("no_reports");
    expect(view.handle).toBe("nouvelle.boutique.demo");
    expect(view.initial).toBe("N");
    expect(view.linked).toEqual([]);
    expect(isEmptyResult(UNKNOWN_STORE)).toBe(true);
  });

  it("keeps a report for a store with pending claims or other facts", () => {
    const pending = mapLookup(UNDER_FINAL_REVIEW);
    expect(pending.kind).toBe("report");
    expect(pending.tier).toBe("under_final_review");
    expect(pending.tierCount).toBe(1);
    expect(pending.pendingByType).toEqual([{ code: "preorder_not_delivered", count: 1 }]);

    const resolved = mapLookup(RESOLVED);
    expect(resolved.kind).toBe("report");
    expect(resolved.ownerVerified).toBe(true);
    expect(resolved.ordersConfirmed).toBe(4);
    expect(resolved.byOutcome).toEqual([{ code: "refunded", count: 1 }]);

    // Zero reports but a verified owner: not "new on our radar".
    const verifiedNoReports = { ...RESOLVED, claims_by_buyers: UNKNOWN_STORE.claims_by_buyers };
    expect(isEmptyResult(verifiedNoReports)).toBe(false);
  });

  it("keeps a report when the API dates the store or has indexed its photos", () => {
    // The backend gives `first_seen` only once something is public (api map 3.1):
    // the console must show that date, never the drawing's "première fois vue : aujourd'hui".
    const zeros = {
      owner_verified: false,
      verified_since: null,
      current_handle: null,
      previous_handles: [],
      name_changes: 0,
      business_phone: null,
      reviewed_claims: 0,
      answered: 0,
      settled: 0,
    };
    const dated = { ...UNKNOWN_STORE, store: { ...zeros, first_seen: "2026-05-12" } };
    expect(isEmptyResult(dated)).toBe(false);
    expect(mapLookup(dated).kind).toBe("report");
    expect(mapLookup(dated).firstSeen).toBe("2026-05-12");

    const photosOnly = {
      ...UNKNOWN_STORE,
      photos: { photos_indexed: 3, also_on_other_stores: 0, originals_registered: 0, examples: [] },
    };
    expect(isEmptyResult(photosOnly)).toBe(false);
    expect(mapLookup(photosOnly).photosIndexed).toBe(3);

    // A null date and zero photos (the real answer for a store outside the seed) stay empty.
    const undated = { ...UNKNOWN_STORE, store: { ...zeros, first_seen: null } };
    expect(isEmptyResult(undated)).toBe(true);
    expect(mapLookup(undated).firstSeen).toBeNull();
  });

  it("sums a claim type pending in both review stages", () => {
    const view = mapLookup({
      ...UNDER_FINAL_REVIEW,
      claims_by_buyers: side({
        under_review: 2,
        under_review_by_type: { different_product: 2 },
        under_final_review: 2,
        under_final_review_by_type: { different_product: 1, preorder_not_delivered: 1 },
        tier: "under_final_review",
      }),
    });
    expect(view.pendingByType).toEqual([
      { code: "different_product", count: 3 },
      { code: "preorder_not_delivered", count: 1 },
    ]);
  });

  it("derives the handle and the initial from the display when the store facts are missing", () => {
    // The API shape (backend ParsedProfile.display): `<platform>: @<handle>`.
    expect(handleFromDisplay("instagram: @nouvelle.boutique.demo")).toBe("nouvelle.boutique.demo");
    expect(handleFromDisplay("tiktok: @bestdeals.tn.demo")).toBe("bestdeals.tn.demo");
    expect(handleFromDisplay("tayara: listing 12345")).toBe("listing 12345");
    expect(handleFromDisplay("tiktok: https://vm.tiktok.com/ZMabc123")).toBe("ZMabc123");
    // Plain links: the path without the host; `@` dropped like `current_handle`.
    expect(handleFromDisplay("https://www.instagram.com/chic.store.demo/")).toBe("chic.store.demo");
    expect(handleFromDisplay("tiktok.com/@bestdeals.tn.demo")).toBe("bestdeals.tn.demo");
    expect(handleFromDisplay("tayara.tn")).toBe("tayara.tn");
    expect(handleFromDisplay("instagram: @")).toBe("@");
    expect(initialOf("@bestdeals")).toBe("B");
    expect(initialOf("123shop")).toBe("1");
    expect(initialOf("")).toBe("?");

    // An unknown store has no store facts: avatar "N", not the platform's "I".
    const view = mapLookup({ ...UNKNOWN_STORE, display: "instagram: @nouvelle.boutique.demo" });
    expect(view.handle).toBe("nouvelle.boutique.demo");
    expect(view.initial).toBe("N");
  });

  it("names the store by its current handle when the visitor typed a former one", () => {
    // Typed the current handle: the headline is the API's display, nothing to explain.
    const current = mapLookup(CORROBORATED);
    expect(current.headline).toBe("tiktok: @bestdeals.tn.demo");
    expect(current.typedFormerHandle).toBeNull();

    // Typed tiktok.com/@bestdeals.demo: same store, `display` names the old handle.
    const former = mapLookup({ ...CORROBORATED, display: "tiktok: @bestdeals.demo" });
    expect(former.headline).toBe("tiktok: @bestdeals.tn.demo");
    expect(former.typedFormerHandle).toBe("bestdeals.demo");
    expect(former.display).toBe("tiktok: @bestdeals.demo");
    expect(former.handle).toBe("bestdeals.tn.demo");
    expect(former.previousHandles).toEqual(["bestdeals.demo"]);

    // Plain links, trailing slash and casing: the swap keeps the prefix as typed.
    expect(
      resolveHeadline("tiktok.com/@BestDeals.demo/", "bestdeals.tn.demo", ["bestdeals.demo"]),
    ).toEqual({ headline: "tiktok.com/@bestdeals.tn.demo", typedFormerHandle: "bestdeals.demo" });
    // Whole segments only: `xbestdeals.demo` is not the former handle `bestdeals.demo`.
    expect(
      resolveHeadline("tiktok: @xbestdeals.demo", "bestdeals.tn.demo", ["bestdeals.demo"]),
    ).toEqual({ headline: "tiktok: @xbestdeals.demo", typedFormerHandle: null });
    // Other display forms (listing, raw URL) and stores without facts stay as the API says.
    expect(resolveHeadline("tayara: listing 12345", "listing 12345", [])).toEqual({
      headline: "tayara: listing 12345",
      typedFormerHandle: null,
    });
    expect(resolveHeadline("tiktok: https://vm.tiktok.com/ZMabc", "ZMabc", ["old"])).toEqual({
      headline: "tiktok: https://vm.tiktok.com/ZMabc",
      typedFormerHandle: null,
    });
    expect(mapLookup(UNKNOWN_STORE).headline).toBe(UNKNOWN_STORE.display);
  });
});

describe("report tiles", () => {
  it("reads the four facts from the view with their micro-bar ratios", () => {
    const view = mapLookup(CORROBORATED);
    const values = Object.fromEntries(REPORT_TILES.map((tile) => [tile.id, tile.read(view)]));
    expect(values.replies).toEqual({ count: 0, suffix: "/3", ratio: 0.02 });
    expect(values.orders).toEqual({ count: 0, ratio: 0 });
    expect(values.nameChanges).toEqual({ count: 1, ratio: 0.33 });
    expect(values.photos).toEqual({ count: 4, suffix: "/4", ratio: 1 });

    // chic.store.demo: settled by agreement without a thread reply (answered 0, settled 1).
    const resolved = mapLookup(RESOLVED);
    expect(resolved.answered).toBe(0);
    expect(resolved.settled).toBe(1);
    expect(REPORT_TILES.find((t) => t.id === "replies")?.read(resolved)).toEqual({
      count: 0,
      suffix: "/1",
      ratio: 0.02,
    });
    expect(REPORT_TILES.find((t) => t.id === "orders")?.read(resolved).ratio).toBeCloseTo(0.8);
    expect(REPORT_TILES.find((t) => t.id === "photos")?.read(resolved)).toEqual({
      count: 0,
      suffix: "/6",
      ratio: 0,
    });

    const disputed = mapLookup(DISPUTED);
    expect(REPORT_TILES.find((t) => t.id === "replies")?.read(disputed)).toEqual({
      count: 2,
      suffix: "/2",
      ratio: 1,
    });
  });

  it("never counts out of zero: nothing reviewed, nothing indexed", () => {
    // montres.sousse.demo: one claim under final review, no reviewed claim, no indexed photo.
    const view = mapLookup(UNDER_FINAL_REVIEW);
    const values = Object.fromEntries(REPORT_TILES.map((tile) => [tile.id, tile.read(view)]));
    expect(values.replies).toEqual({ count: 0, ratio: 0 });
    expect(values.photos).toEqual({ count: 0, suffix: undefined, ratio: 0 });
    for (const value of Object.values(values)) expect(value.suffix ?? "").not.toBe("/0");
  });
});

describe("response record", () => {
  it("a late reply is possible only for claims closed as not answered", () => {
    expect(lateReplyCount(mapLookup(CORROBORATED))).toBe(3);
    // Settled by agreement, already disputed, nothing reviewed: nothing a late reply reopens.
    expect(lateReplyCount(mapLookup(RESOLVED))).toBe(0);
    expect(lateReplyCount(mapLookup(DISPUTED))).toBe(0);
    expect(lateReplyCount(mapLookup(UNDER_FINAL_REVIEW))).toBe(0);
    // A mix: only the unanswered ones count.
    const mixed = mapLookup({
      ...CORROBORATED,
      claims_by_buyers: side({
        reviewed_total: 3,
        by_type: { different_product: 3 },
        by_status: { unanswered: 1, disputed: 1, awaiting_response: 1 },
        tier: "multiple_reports",
      }),
    });
    expect(lateReplyCount(mixed)).toBe(1);
  });

  it("reads the reply window from the reviewed claim types of GET /reference", () => {
    // different_product is 14 days in the fixture; preorder_not_delivered is not listed and
    // takes the default (14): one value.
    expect(responseWindow(mapLookup(CORROBORATED), REFERENCE)).toEqual({ min: 14, max: 14 });

    const mixed = {
      ...REFERENCE,
      claim_types: [
        ...REFERENCE.claim_types,
        { ...REFERENCE.claim_types[0], code: "preorder_not_delivered", response_window_days: 21 },
      ],
    };
    expect(responseWindow(mapLookup(CORROBORATED), mixed)).toEqual({ min: 14, max: 21 });

    // An unclassified claim takes the default window, like the backend.
    const unclassified = mapLookup({
      ...CORROBORATED,
      claims_by_buyers: side({
        reviewed_total: 1,
        by_type: { unclassified: 1 },
        by_status: { unanswered: 1 },
        tier: "single_report",
      }),
    });
    expect(
      responseWindow(unclassified, { ...REFERENCE, limits: { default_response_window_days: 10 } }),
    ).toEqual({ min: 10, max: 10 });

    // Nothing the console can know: no reference, no reviewed type, no default for a type.
    expect(responseWindow(mapLookup(CORROBORATED), null)).toBeNull();
    expect(responseWindow(mapLookup(UNDER_FINAL_REVIEW), REFERENCE)).toBeNull();
    expect(responseWindow(unclassified, { ...REFERENCE, limits: {} })).toBeNull();
  });
});

describe("historyRows", () => {
  it("lists dated facts first, then renames and report counts", () => {
    const rows = historyRows(mapLookup(CORROBORATED));
    expect(rows.map((r) => r.kind)).toEqual(["firstSeen", "renamed", "reviewed"]);
    expect(rows[0].date).toBe("2026-05-12");
    expect(rows[1].values).toEqual({ from: "bestdeals.demo", to: "bestdeals.tn.demo" });
    expect(rows[2].values).toEqual({ count: 3 });
  });

  it("orders dated rows chronologically and adds pending claims", () => {
    const rows = historyRows(mapLookup(RESOLVED));
    expect(rows.map((r) => r.kind)).toEqual(["firstSeen", "verified", "reviewed"]);
    expect(historyRows(mapLookup(UNDER_FINAL_REVIEW)).map((r) => r.kind)).toEqual([
      "firstSeen",
      "underReview",
    ]);
    expect(historyRows(mapLookup(UNKNOWN_STORE))).toEqual([]);
  });
});

describe("announcedStep", () => {
  it("names the middle steps only: the start message covers the first, the result the last", () => {
    expect(announcedStep(-1)).toBeNull();
    expect(announcedStep(0)).toBeNull();
    expect(announcedStep(1)).toBe("identity");
    expect(announcedStep(2)).toBe("ai");
    // The last step keeps the previous label: nothing changes in the live region.
    expect(announcedStep(3)).toBe("ai");
    expect(announcedStep(STEP_COUNT)).toBe("ai");
  });
});

describe("consoleChrome", () => {
  const idle = initialScanState("buyer");

  it("is neutral while idle", () => {
    expect(consoleChrome(idle)).toMatchObject({
      brackets: "idle",
      led2: false,
      led3: false,
      segmentsActive: -1,
      segmentsComplete: false,
      glow: "0%",
      scanning: false,
      done: false,
    });
  });

  it("pulses and fills while scanning, then flashes done", () => {
    const scanning = { ...idle, phase: "scanning" as const, step: 2 };
    expect(consoleChrome(scanning)).toMatchObject({
      brackets: "scanning",
      led2: true,
      led3: false,
      segmentsActive: 2,
      glow: "35%",
      scanning: true,
    });
    const report = { ...idle, phase: "report" as const, step: 4 };
    expect(consoleChrome(report)).toMatchObject({
      brackets: "done",
      led2: true,
      led3: true,
      segmentsComplete: true,
      glow: "45%",
      done: true,
    });
  });

  it("locks the corners for gates, unknown input and errors but lights LEDs and segments", () => {
    // Drawing: phone/buyer/unknown results are `phase: 'done', step: 4`, so the
    // segments are red and led2/led3 green; only brkColor (--line-hi) and glowA (0) differ.
    for (const phase of ["phone-gate", "store-gate", "unknown", "error"] as const) {
      expect(consoleChrome({ ...idle, phase })).toMatchObject({
        brackets: "locked",
        led2: true,
        led3: true,
        segmentsComplete: true,
        glow: "0%",
        scanning: false,
        done: true,
      });
    }
    expect(consoleChrome({ ...idle, phase: "error", step: 1 }).segmentsComplete).toBe(true);
  });
});

describe("helpers", () => {
  it("formats elapsed time like the drawing's log (mm:ss.d)", () => {
    expect(formatElapsed(0)).toBe("00:00.0");
    expect(formatElapsed(1340)).toBe("00:01.3");
    expect(formatElapsed(61_950)).toBe("01:01.9");
    expect(formatElapsed(-5)).toBe("00:00.0");
  });

  it("builds the permalink with the link in the query and shows it without a protocol", () => {
    const link = buildPermalink("tiktok.com/@bestdeals.tn.demo", "http://127.0.0.1:3000", "/");
    expect(link).toBe("http://127.0.0.1:3000/?q=tiktok.com%2F%40bestdeals.tn.demo");
    // Shown decoded (the link itself stays encoded); a stray `%` is left as typed.
    expect(displayPermalink(link)).toBe("127.0.0.1:3000?q=tiktok.com/@bestdeals.tn.demo");
    expect(displayPermalink("https://trustlink.tn/en?q=50%")).toBe("trustlink.tn/en?q=50%");
    expect(buildPermalink("a", "https://trustlink.tn/", "en")).toBe("https://trustlink.tn/en?q=a");
  });

  it("capitalises the first letter of a formatted month (drawing: 'Mai 2026', 'Juil. 2026')", () => {
    expect(capitalizeFirst("mai 2026", "fr")).toBe("Mai 2026");
    expect(capitalizeFirst("juil. 2026", "fr")).toBe("Juil. 2026");
    expect(capitalizeFirst("May 2026", "en")).toBe("May 2026");
    // No case in Arabic: unchanged.
    expect(capitalizeFirst("مايو 2026", "ar")).toBe("مايو 2026");
    expect(capitalizeFirst("")).toBe("");
  });

  it("opens WhatsApp with the encoded text", () => {
    expect(whatsappShareUrl("faits · lien")).toBe("https://wa.me/?text=faits%20%C2%B7%20lien");
  });

  it("makes 5-character scan ids", () => {
    expect(newScanId(() => 0)).toBe("aaaaa");
    expect(newScanId()).toMatch(/^[a-z2-9]{5}$/);
  });

  it("flags an unresolved share link on the view", () => {
    expect(mapLookup(UNRESOLVED).linkUnresolved).toBe(true);
  });
});
