import { describe, expect, it } from "@jest/globals";

import type { Product } from "../catalogue/api";
import { copyOf, emptyCells, movePhoto, planOf } from "../catalogue/tools";
import {
  bulkReport,
  formOf,
  givenFields,
  newProductHref,
  prefillFromParams,
  publicSide,
  SWITCHABLE,
  toggled,
  urgentNow,
  visibleGroups,
} from "../logic";
import { doneKey, prefillOf, readDone } from "../web/tools";

/** "Ma boutique" holes 2026-10-16 on the phone: the catalogue's actions, the prefilled draft,
 * Aujourd'hui's queue and its side box. */

describe("Créer ce produit", () => {
  it("links the product window on a new draft with the search's words", () => {
    expect(newProductHref(prefillOf("robe kabyle 2026"))).toBe(
      "/dashboard/products?product=new&name=Robe%20kabyle%202026&tags=robe%2Ckabyle",
    );
  });

  it("reads the words back only for a new product", () => {
    expect(prefillFromParams("new", "Robe", "robe,kabyle")).toEqual({
      name: "Robe",
      hashtags: ["robe", "kabyle"],
    });
    expect(prefillFromParams("new", null, null)).toBeUndefined();
    expect(prefillFromParams("p1", "Robe", "robe")).toBeUndefined();
    expect(prefillFromParams("new", "", "robe")).toEqual({ name: undefined, hashtags: ["robe"] });
  });

  it("sends only the words given, for a new product", () => {
    expect(givenFields("new", { name: "Robe", hashtags: [] })).toEqual({ name: "Robe" });
    expect(givenFields("new", { hashtags: ["robe"] })).toEqual({ hashtags: ["robe"] });
    expect(givenFields("p1", { name: "Robe" })).toEqual({});
    expect(givenFields("new", undefined)).toEqual({});
  });
});

describe("the bulk bar", () => {
  it("ticks and unticks a product", () => {
    const one = toggled(new Set(), "a");
    expect([...one]).toEqual(["a"]);
    expect([...toggled(one, "a")]).toEqual([]);
  });

  it("reports how many changed and how many could not", () => {
    expect(bulkReport(2, 3)).toEqual({ done: 2, failed: 1 });
    expect(bulkReport(3, 3)).toEqual({ done: 3, failed: 0 });
  });

  it("publishes drafts, resumes paused ones, pauses published ones (the website's plan)", () => {
    const rows = [
      { id: "d", status: "draft", price: "50" },
      { id: "p", status: "paused", price: null },
      { id: "o", status: "published", price: "80" },
    ];
    expect(planOf("publish", rows)).toEqual([
      { id: "d", move: "publish" },
      { id: "p", move: "resume" },
    ]);
    expect(planOf("pause", rows)).toEqual([{ id: "o", move: "pause" }]);
    expect(planOf("priceCut", rows).map((r) => r.id)).toEqual(["d", "o"]);
  });

  it("flips only published or paused products", () => {
    expect(SWITCHABLE).toEqual(["published", "paused"]);
  });
});

describe("the product window", () => {
  const product = {
    id: "p1",
    name: "Robe",
    description: "",
    category_code: "fashion",
    type_code: "dress",
    price: "89",
    promo_price: "70",
    promo_ends_at: null,
    condition_code: "new",
    warranty_months: null,
    warranty_by: null,
    parcel_size_code: "small",
    option_axes: ["colour", "size_clothes"],
    free_option: null,
    facts: [],
    extra_lines: [{ label: "Tissu", value: "Coton" }],
    size_guide: { unit: "cm", columns: ["Taille", "Poitrine"], rows: [["S", "86"]] },
    excluded_governorates: [],
    hashtags: ["robe"],
    preparation_code: "h24",
    free_delivery: false,
    exchange: true,
    own_delivery: false,
    shop_pickup: false,
    variants: [
      { options: { colour: "red", size_clothes: "s" }, stock: 4 },
      { options: { colour: "red", size_clothes: "m" }, stock: 2 },
    ],
  } as unknown as Product;

  it("keeps the store's own lines, the size guide and the free option in the form", () => {
    const form = formOf(product);
    expect(form.extra_lines).toEqual([{ label: "Tissu", value: "Coton" }]);
    expect(form.size_guide).toEqual(product.size_guide);
    expect(form.free_option).toBeNull();
  });

  it("duplicates without photos, promotion or stock", () => {
    const copy = copyOf(product, "Robe (copie)", 120);
    expect(copy.name).toBe("Robe (copie)");
    expect("promo_price" in copy).toBe(false);
    expect(emptyCells(product).every((c) => c.stock === 0)).toBe(true);
  });

  it("moves a photo earlier, later or to the cover", () => {
    expect(movePhoto(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(movePhoto(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(movePhoto(["a", "b", "c"], "b", 0)).toEqual(["b", "a", "c"]);
  });
});

describe("Aujourd'hui", () => {
  it("leaves out the tasks whose action waits for its 'Annuler' time", () => {
    const groups = [
      { key: "tonight", tasks: [{ key: "a" }, { key: "b" }] },
      { key: "anytime", tasks: [{ key: "c" }] },
    ];
    expect(visibleGroups(groups, new Set(["c"]))).toEqual([
      { key: "tonight", tasks: [{ key: "a" }, { key: "b" }] },
    ]);
    expect(visibleGroups(groups, new Set(["a"]))[0]!.tasks).toEqual([{ key: "b" }]);
  });

  it("never heads the page with a task just done (in its 'Annuler' time)", () => {
    const confirm = { key: "confirm:ORD-1" };
    const ship = { key: "ship:ORD-2" };
    const groups = [{ key: "tonight", tasks: [confirm, ship] }];
    expect(urgentNow(confirm, groups, new Set())).toBe(confirm);
    // done a second ago: the next one still to do
    expect(
      urgentNow(confirm, visibleGroups(groups, new Set([confirm.key])), new Set([confirm.key])),
    ).toBe(ship);
    // nothing left
    expect(urgentNow(confirm, [], new Set([confirm.key]))).toBeNull();
    expect(urgentNow(null, groups, new Set())).toBeNull();
  });

  it("says what the public sees: the disputes and the ones to answer", () => {
    expect(
      publicSide({
        public: { facts: { disputes: { public: 5, answered: 4, resolved: 3 } } },
        disputes: [{ answered: true }, { answered: false }],
      }),
    ).toEqual({ all: 5, resolved: 3, open: 2, toAnswer: 1 });
    expect(publicSide({ public: null, disputes: [] })).toEqual({
      all: 0,
      resolved: 0,
      open: 0,
      toAnswer: 0,
    });
  });

  it("keeps 'Fait aujourd'hui' per Tunis day, and a broken value reads as empty", () => {
    expect(doneKey(new Date("2026-10-16T23:30:00Z"))).toBe("tl.today.done.2026-10-17");
    expect(readDone("not json")).toEqual([]);
    expect(readDone(JSON.stringify([{ key: "a", title: "t", result: "r", at: "x" }]))).toHaveLength(
      1,
    );
  });
});
