import { describe, expect, it } from "@jest/globals";

import { CARD_FORMATS } from "../dashboard/data";
import { csvOf } from "../dashboard/tools";
import {
  appendPage,
  cardImageUrl,
  cardLink,
  fitPreview,
  holidayDraft,
  mondayLines,
  reportCompanyHref,
} from "../logic";

/** "Ma boutique" holes 2026-10-16 on the phone: paging, the trust card, the Monday summary, the
 * holidays, Livraison's export and report. */

describe("Voir plus", () => {
  it("adds the next page under the first one, a row already shown kept once", () => {
    const now = [{ key: "a" }, { key: "b" }];
    const next = [{ key: "b" }, { key: "c" }];
    expect(appendPage(now, next, (x) => x.key).map((x) => x.key)).toEqual(["a", "b", "c"]);
  });
});

describe("the trust card", () => {
  it("opens the image of each format", () => {
    expect(cardImageUrl("http://10.0.0.2:8000/", "chic-store", "post")).toBe(
      "http://10.0.0.2:8000/api/v1/public/cards/chic-store/post.png",
    );
    expect(CARD_FORMATS.map((f) => f.image)).toEqual(["qr", "post", "story"]);
  });

  it("fits the drawn preview in the phone's width, keeping its shape", () => {
    const card = CARD_FORMATS[0];
    expect(fitPreview(card, 320)).toEqual({ width: 320, height: Math.round((320 * 250) / 420) });
    expect(fitPreview({ w: 270, h: 460 }, 343)).toEqual({ width: 270, height: 460 });
    expect(fitPreview({ w: 340, h: 340 }, 0)).toEqual({ width: 340, height: 340 });
  });

  it("shows the card's link without its scheme", () => {
    expect(cardLink("https://trustlink.tn/c/chic")).toBe("trustlink.tn/c/chic");
    expect(cardLink(null)).toBeNull();
  });
});

describe("the Monday summary", () => {
  const week = {
    orders: 12,
    orders_before: 9,
    returned: 2,
    returned_top_governorate: { name: { fr: "Sfax", ar: "صفاقس", en: "Sfax" } },
    best_product: { name: "Robe" },
    answer_hours_avg: 0.4,
    cash_waiting: "120.000",
  };

  it("words the five lines as the summary does", () => {
    expect(mondayLines(week, "ar")).toEqual([
      { key: "ordersMore", values: { n: 12, diff: 3 } },
      { key: "returnedFrom", values: { n: 2, place: "صفاقس" } },
      { key: "best", values: { product: "Robe" } },
      { key: "answer", values: { h: 1 } },
      { key: "cash", values: { v: "120.000" } },
    ]);
  });

  it("says a quiet week as facts", () => {
    expect(
      mondayLines(
        {
          orders: 3,
          orders_before: 3,
          returned: 0,
          best_product: null,
          answer_hours_avg: null,
          cash_waiting: "0.000",
        },
        "fr",
      ).map((l) => l.key),
    ).toEqual(["ordersSame", "returnedNone", "bestNone", "answerNone", "cashNone"]);
    expect(mondayLines({ ...week, orders: 5 }, "fr")[0]).toEqual({
      key: "ordersLess",
      values: { n: 5, diff: 4 },
    });
  });
});

describe("holidays and Livraison", () => {
  it("starts the form from the planned days, else today to in three days", () => {
    expect(holidayDraft({ first_day: "2026-11-01", last_day: "2026-11-05" }, "x", "y")).toEqual({
      first: "2026-11-01",
      last: "2026-11-05",
    });
    expect(holidayDraft(null, "2026-10-16", "2026-10-19")).toEqual({
      first: "2026-10-16",
      last: "2026-10-19",
    });
  });

  it("reports the delivery company of an order", () => {
    expect(reportCompanyHref("/disputes/new", "o 1")).toBe(
      "/disputes/new?order=o%201&about=company",
    );
  });

  it("exports the unpaid parcels with ';' between cells", () => {
    expect(csvOf(["Commande", "Montant"], [["TL-1", "12,5"]])).toBe(
      'Commande;Montant\r\nTL-1;"12,5"\r\n',
    );
  });
});
