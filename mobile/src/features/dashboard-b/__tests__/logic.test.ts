import { describe, expect, it } from "@jest/globals";

import type { Analysis, Board, MarketBoard, Reputation } from "../dashboard/api";
import {
  absoluteUrl,
  analysisFigures,
  barWidth,
  benchGap,
  benchPlaces,
  carrierAnswer,
  carrierLines,
  disputeCounts,
  initials,
  lossAnswer,
  monthState,
  nameOf,
  onePerPage,
  pct,
  pickPriceItem,
  picturedAnswer,
  positionTone,
  pricePosition,
  sellsAnswer,
  servedZones,
  sortCarriers,
  textOf,
  tierCodeOf,
  tintOf,
  toggleCode,
  tokenOfVar,
  trendText,
  trendTone,
  withAlpha,
} from "../logic";

const gov = (code: string, fr: string) => ({ code, name: { fr, ar: `${fr}-ar`, en: `${fr}-en` } });

function analysis(over: Partial<Analysis> = {}): Analysis {
  return {
    days: 7,
    losses: {
      sent: 10,
      returned: 3,
      fees_lost: "21.000",
      currency: "TND",
      by_governorate: [
        { ...gov("tunis", "Tunis"), sent: 6, returned: 1 },
        { ...gov("sfax", "Sfax"), sent: 4, returned: 2 },
        { ...gov("gabes", "Gabès"), sent: 0, returned: 0 },
      ],
      reasons: [
        { code: "unreachable", n: 2 },
        { code: "changed_mind", n: 1 },
      ],
      call_rule_on: [],
    },
    sells: [
      {
        product_id: "a",
        name: "Robe",
        views: 400,
        opens: 50,
        saves: 6,
        orders: 4,
        rate: null,
        under_five: false,
      },
      {
        product_id: "b",
        name: "Sac",
        views: 100,
        opens: 20,
        saves: 2,
        orders: 5,
        rate: null,
        under_five: false,
      },
      {
        product_id: "c",
        name: "Foulard",
        views: 3,
        opens: 1,
        saves: 0,
        orders: 0,
        rate: null,
        under_five: true,
      },
    ],
    pictured: {
      yes: 8,
      no: 2,
      products: [
        { product_id: "a", name: "Robe", yes: 3, no: 1 },
        { product_id: "b", name: "Sac", yes: 0, no: 0 },
      ],
    },
    carriers: [
      { code: "colis", name: "ColisExpress", parcels: 8, returned: 2, days_median: 2 },
      { code: "rapid", name: "Rapid", parcels: 2, returned: 0, days_median: 3 },
      { code: "none", name: "Lent", parcels: 0, returned: 0, days_median: null },
    ],
    per_day: [
      { day: "2026-10-10", orders: 2, previous: 1 },
      { day: "2026-10-11", orders: 0, previous: 5 },
      { day: "2026-10-12", orders: 3, previous: 0 },
    ],
    hours: [
      { hour: 9, orders: 1 },
      { hour: 20, orders: 4 },
      { hour: 21, orders: 2 },
    ],
    ...over,
  };
}

describe("shared helpers", () => {
  it("picks a name in the reader's language, French otherwise", () => {
    expect(nameOf({ fr: "Tunis", ar: "تونس" }, "ar")).toBe("تونس");
    expect(nameOf({ fr: "Tunis" }, "en")).toBe("Tunis");
    expect(nameOf("Sfax", "ar")).toBe("Sfax");
    expect(nameOf(null, "fr")).toBe("");
  });

  it("reads a masked title or a plain one", () => {
    expect(textOf({ text: "Colis jamais reçu", masks: [] })).toBe("Colis jamais reçu");
    expect(textOf("plain")).toBe("plain");
    expect(textOf(undefined)).toBe("");
  });

  it("turns a css token into the synced name and gives each tab its group colour", () => {
    expect(tokenOfVar("var(--step-blue)")).toBe("stepBlue");
    expect(tokenOfVar("var(--tier-resolved)")).toBe("tierResolved");
    expect(tintOf("analysis")).toBe("stepBlue");
    expect(tintOf("market")).toBe("stepBlue");
    expect(tintOf("delivery")).toBe("green");
    expect(tintOf("settings")).toBe("green");
    expect(tintOf("inbox")).toBe("warnText");
  });

  it("prefixes relative image paths with the API origin only", () => {
    expect(absoluteUrl("/media/a.jpg", "http://127.0.0.1:8001/")).toBe(
      "http://127.0.0.1:8001/media/a.jpg",
    );
    expect(absoluteUrl("https://cdn/x.jpg", "http://api")).toBe("https://cdn/x.jpg");
    expect(absoluteUrl(null, "http://api")).toBeNull();
  });

  it("mixes an alpha into a hex token", () => {
    expect(withAlpha("#7c9cff", 0.5)).toBe("rgba(124, 156, 255, 0.5)");
    expect(withAlpha("#7c9cff", 3)).toBe("rgba(124, 156, 255, 1)");
    expect(withAlpha("rgba(1, 2, 3, 0.4)", 0.5)).toBe("rgba(1, 2, 3, 0.4)");
  });

  it("gives initials and whole percents", () => {
    expect(initials("ColisExpress")).toBe("CO");
    expect(initials("Chic  Store", true)).toBe("CS");
    expect(pct(1, 3)).toBe(33);
    expect(pct(5, 0)).toBe(0);
    expect(barWidth(0)).toBe(3);
    expect(barWidth(140)).toBe(100);
  });
});

describe("Livraison", () => {
  const board = { carriers: [{ code: "rapid" }] } as unknown as Board;

  it("lists the carriers the store uses first", () => {
    const rows = [{ code: "colis" }, { code: "rapid" }, { code: "other" }];
    expect(sortCarriers(rows, board).map((r) => r.code)).toEqual(["rapid", "colis", "other"]);
    expect(sortCarriers(rows, null).map((r) => r.code)).toEqual(["colis", "rapid", "other"]);
  });

  it("shows the three public lines only with enough data", () => {
    expect(carrierLines({ enough_data: false, returned: 1, refused: 0, orders: 3 })).toEqual([]);
    const lines = carrierLines({
      enough_data: true,
      avg_days_to_deliver: 3.5,
      returned: 3,
      refused: 1,
      orders: 20,
      delivered_rate: 0.876,
    });
    expect(lines).toEqual([
      { key: "delay", n: 3.5, bar: 50 },
      { key: "returned", n: 20, bar: 20 },
      { key: "delivered", n: 88, bar: 88 },
    ]);
    expect(
      carrierLines({
        enough_data: true,
        avg_days_to_deliver: 14,
        returned: 0,
        refused: 0,
        orders: 1,
      })[0]!.bar,
    ).toBe(100);
  });

  it("keeps the served zones only", () => {
    expect(servedZones([{ served: true }, { served: false }, { served: null }, {}])).toHaveLength(
      3,
    );
    expect(servedZones(undefined)).toEqual([]);
  });
});

describe("Réputation", () => {
  const month = (o: number, r: number, f: number) =>
    ({
      month: "2026-09",
      orders_finished: f,
      went_well: 0,
      as_pictured_yes: 0,
      as_pictured_no: 0,
      disputes_opened: o,
      disputes_answered: 0,
      disputes_resolved: r,
    }) as Reputation["months"][number];

  it("colours a month by its disputes, not by a score", () => {
    expect(monthState(month(2, 1, 0))).toBe("open");
    expect(monthState(month(1, 1, 0))).toBe("clear");
    expect(monthState(month(0, 0, 4))).toBe("clear");
    expect(monthState(month(0, 0, 0))).toBe("quiet");
  });

  it("reads the tier code in either shape", () => {
    expect(tierCodeOf("resolved")).toBe("resolved");
    expect(tierCodeOf({ code: "single_report" })).toBe("single_report");
    expect(tierCodeOf(null)).toBeNull();
  });

  it("counts open disputes as public minus resolved, never below zero", () => {
    expect(disputeCounts({ disputes: { public: 5, answered: 4, resolved: 3 } })).toEqual({
      all: 5,
      resolved: 3,
      open: 2,
    });
    expect(disputeCounts({ disputes: { public: 1, answered: 1, resolved: 2 } }).open).toBe(0);
    expect(disputeCounts({})).toEqual({ all: 0, resolved: 0, open: 0 });
  });
});

describe("Réglages", () => {
  it("keeps one line per page, the newest challenge first", () => {
    const pages = [
      { id: "3", store: { url: "fb/chic" } },
      { id: "2", store: { url: "ig/chic" } },
      { id: "1", store: { url: "fb/chic" } },
    ];
    expect(onePerPage(pages).map((p) => p.id)).toEqual(["3", "2"]);
  });

  it("adds or removes a governorate of the call reminder", () => {
    expect(toggleCode(["tunis"], "sfax")).toEqual(["tunis", "sfax"]);
    expect(toggleCode(["tunis", "sfax"], "tunis")).toEqual(["sfax"]);
  });
});

describe("Analyse", () => {
  it("sums the period and compares it with the one before", () => {
    const f = analysisFigures(analysis(), false);
    expect(f.total).toBe(5);
    expect(f.before).toBe(6);
    expect(f.diff).toBe(-1);
    expect(f.most).toBe(3);
    expect(analysisFigures(analysis(), true).most).toBe(5);
    expect(f.peak).toEqual({ hour: 20, orders: 4 });
    expect(f.convert).toBe(1.8); // 9 orders / 503 views
    expect(f.parcels).toBe(10);
    expect(f.avgDays).toBe(2.5);
    expect(f.picAll).toBe(10);
  });

  it("finds where parcels come back (over a quarter), the reasons and the dots", () => {
    const l = lossAnswer(analysis(), "en");
    expect(l.byGov.map((r) => r.k)).toEqual(["Tunis-en", "Sfax-en"]);
    expect(l.byGov[1]!.bar).toBe(100);
    expect(l.byGov[1]!.note).toEqual({ key: "oneIn", values: { n: 2 } });
    expect(l.byGov[0]!.note).toBeUndefined();
    expect(l.worst).toEqual({ name: "Sfax-en", n: 2 });
    expect(l.reasons[0]).toEqual({ code: "unreachable", n: 2, bar: 100 });
    expect(l.ruleOn).toBe(false);
    expect(l.dots).toBe(10);
    expect(l.backDots).toBe(3);
    const many = analysis({
      losses: { ...analysis().losses, sent: 500, returned: 200, call_rule_on: ["sfax"] },
    });
    expect(lossAnswer(many, "fr").dots).toBe(120);
    expect(lossAnswer(many, "fr").backDots).toBe(120);
    expect(lossAnswer(many, "fr").ruleOn).toBe(true);
  });

  it("says what sells: best seller, best rate first, few people hidden", () => {
    const s = sellsAnswer(analysis());
    expect(s.best).toBe("Sac");
    expect(s.views.map((r) => r.k)).toEqual(["Sac", "Robe", "Foulard"]);
    expect(s.views[2]!.v).toEqual({ key: "sellsFew", values: { orders: 0 } });
    expect(s.views[1]!.note).toEqual({ key: "manyViews" });
    expect(s.saves[0]).toMatchObject({ k: "Robe", bar: 100 });
    expect(sellsAnswer(analysis({ sells: [] })).best).toBeNull();
  });

  it("lists as-pictured per product with answers only", () => {
    const rows = picturedAnswer(analysis());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      k: "Robe",
      bar: 75,
      note: { key: "notPictured", values: { n: 1 } },
    });
  });

  it("gives each carrier its parcels, returns and delay", () => {
    const c = carrierAnswer(analysis());
    expect(c[0]).toMatchObject({ name: "ColisExpress", returnedPct: 25, days: 2, daysBar: 40 });
    expect(c[2]).toMatchObject({ returnedPct: null, returnedBar: 0, days: null, daysBar: 0 });
  });
});

describe("Marché", () => {
  const item = (
    over: Partial<MarketBoard["prices"][number]> = {},
  ): MarketBoard["prices"][number] => ({
    product_id: "p1",
    name: "Robe lin",
    price: "60.000",
    close: [
      { product_id: "x", name: "Robe A", store: { name: "A", slug: "a" }, price: "50.000" },
      { product_id: "y", name: "Robe B", store: { name: "B", slug: null }, price: "80.000" },
      { product_id: "z", name: "Robe C", store: { name: "A", slug: "a" }, price: "58.000" },
    ],
    median: "58.000",
    position: "above",
    n: 3,
    ...over,
  });

  it("shows the picked product, else the first with close products", () => {
    const lone = item({ product_id: "lone", close: [] });
    const items = [lone, item()];
    expect(pickPriceItem(items, null)!.product_id).toBe("p1");
    expect(pickPriceItem(items, "lone")!.product_id).toBe("lone");
    expect(pickPriceItem([], null)).toBeUndefined();
  });

  it("places my price among the close ones and sorts the closest first", () => {
    const pos = pricePosition(item());
    expect(pos.gap).toBe(3);
    expect(pos.lo).toBe(50);
    expect(pos.hi).toBe(80);
    expect(pos.stores).toBe(2);
    expect(pos.at(50)).toBe(0);
    expect(pos.at(80)).toBe(100);
    expect(pos.closest.map((c) => c.product_id)).toEqual(["z", "x", "y"]);
    expect(pos.closest[0]!.diff).toBe(-2);
    expect(pricePosition(item({ close: [], median: null })).at(60)).toBe(50);
    expect(pricePosition(item({ median: null })).gap).toBeNull();
  });

  it("puts the bench rows on their range and measures percent gaps", () => {
    const row = {
      key: "as_pictured",
      unit: "percent",
      mine: 70,
      median: 85,
      low: 60,
      high: 100,
      under_five: false,
    };
    expect(benchPlaces(row)).toEqual({ mine: 25, median: 62.5 });
    expect(benchPlaces({ ...row, mine: 10 })!.mine).toBe(4);
    expect(benchPlaces({ ...row, under_five: true })).toBeNull();
    expect(benchGap(row)).toBe(15);
    expect(benchGap({ ...row, unit: "minutes" })).toBe(0);
  });

  it("colours trends and positions", () => {
    expect(trendTone(12)).toBe("green");
    expect(trendTone(-3)).toBe("warnText");
    expect(trendTone(null)).toBe("muted");
    expect(trendText(12)).toBe(" (+12 %)");
    expect(trendText(-4)).toBe(" (-4 %)");
    expect(trendText(null)).toBe("");
    expect(positionTone("above")).toBe("warnText");
    expect(positionTone("below")).toBe("green");
    expect(positionTone(null)).toBe("lineHi");
  });
});
