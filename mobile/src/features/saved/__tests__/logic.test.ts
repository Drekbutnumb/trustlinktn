import {
  absolute,
  appendItems,
  barHeight,
  barsOf,
  deltaText,
  isGone,
  itemHref,
  itemId,
  itemTitle,
  lookOf,
  newsOf,
  pageKey,
  pageLimit,
  parseLayout,
  photoOf,
  priceOf,
  restoreBody,
  searchAgain,
  shareUrl,
  sinceOf,
  subLine,
  swatchesOf,
  tokenOf,
  watchRows,
  weekChange,
  type Any,
  type Tr,
} from "../logic";
import { KINDS, kindOf, PAGE_MAX, PAGE_SIZE } from "../web/data";

/** A translator that shows the key and its values, so the tests read what was asked. */
const t: Tr = (key, values) =>
  values
    ? `${key}(${Object.entries(values)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

const product = (over: Partial<Any> = {}, changes: Any = {}): Any => ({
  key: "product:p1",
  type: "product",
  saved_at: "2026-10-01T10:00:00Z",
  list_id: null,
  note: null,
  unseen: false,
  available: true,
  alert_price: false,
  item: {
    id: "p1",
    name: "Robe lin beige",
    price: "99.000",
    promo_price: "89.000",
    store: { name: "Chic Store" },
    category_code: "fashion",
    sizes: [{ code: "s", in_stock: true }, { code: "m", in_stock: false }, { code: "l" }],
    photos: [{ url: "/media/p1.jpg", thumb_url: "/media/p1-thumb.jpg" }],
  },
  changes: {
    price_now: null,
    price_at_save: null,
    dropped_by: null,
    back_in_stock: false,
    sold_out: false,
    off_sale: false,
    ...changes,
  },
  ...over,
});

describe("layout", () => {
  it("opens on rows unless the reader chose the grid", () => {
    expect(parseLayout(null)).toBe("list");
    expect(parseLayout("list")).toBe("list");
    expect(parseLayout("grid")).toBe("grid");
    expect(parseLayout("other")).toBe("list");
  });
});

describe("look", () => {
  it("turns the website's colour variables into theme tokens", () => {
    expect(tokenOf("var(--step-amber)")).toBe("stepAmber");
    expect(tokenOf("var(--red-text)")).toBe("redText");
    expect(tokenOf("--step-review")).toBe("stepReview");
  });

  it("gives every kind of the tabs (but 'all') its icon and colour", () => {
    for (const k of KINDS.filter((k) => k !== "all")) {
      const look = lookOf(k);
      expect(look.icon).toBeTruthy();
      expect(look.color).not.toBe("muted");
    }
    expect(lookOf("dispute")).toEqual({ icon: "claims", color: "stepMint" });
    expect(lookOf("unknown")).toEqual({ icon: "bookmark", color: "muted" });
  });
});

describe("since the last visit", () => {
  it("counts drops, back in stock, news and what is no longer for sale", () => {
    const items = [
      product({ unseen: true }, { dropped_by: "10.000" }),
      product({ key: "product:p2", unseen: true }, { back_in_stock: true }),
      {
        key: "search:s1",
        type: "search",
        unseen: true,
        item: { id: "s1" },
        changes: { new_results: 3 },
      },
      {
        key: "post:x",
        type: "post",
        unseen: true,
        item: { id: "x" },
        changes: { new_comments: 0 },
      },
      product({ key: "product:p3", unseen: false }, { sold_out: true }),
      product({ key: "product:p4", item: null, unseen: false }, { off_sale: true }),
    ];
    expect(sinceOf(items)).toEqual({ changed: 4, drops: 1, back: 1, fresh: 1, gone: 2 });
  });

  it("says nothing changed on an empty page", () => {
    expect(sinceOf([])).toEqual({ changed: 0, drops: 0, back: 0, fresh: 0, gone: 0 });
  });
});

describe("one saved thing", () => {
  it("reads its id like the website (card id, store profile, case number, then the key)", () => {
    expect(itemId(product())).toBe("p1");
    expect(itemId({ key: "store:sp1", item: { profile_id: "sp1" } })).toBe("sp1");
    expect(itemId({ key: "dispute:TL-1", item: { case_number: "TL-1" } })).toBe("TL-1");
    expect(itemId({ key: "product:gone1", item: null })).toBe("gone1");
  });

  it("reads its title from the card of each kind", () => {
    expect(itemTitle(product())).toBe("Robe lin beige");
    expect(itemTitle({ item: { title: { text: "Colis vide" } } })).toBe("Colis vide");
    expect(itemTitle({ item: { title: "Le guide des tailles" } })).toBe("Le guide des tailles");
    expect(itemTitle({ item: { query: { q: "robe lin" } } })).toBe("robe lin");
    expect(itemTitle({ item: null })).toBe("");
  });

  it("links to the website's URLs (the phone's own paths)", () => {
    expect(itemHref(product())).toBe("/products/p1");
    expect(itemHref({ type: "post", item: { id: "x1" } })).toBe("/posts/x1");
    expect(itemHref({ type: "dispute", item: { case_number: "TL-2026-0001" } })).toBe(
      "/disputes/TL-2026-0001",
    );
    expect(itemHref({ type: "store", item: { profile_id: "sp1", slug: "chic-store" } })).toBe(
      "/stores/chic-store",
    );
    expect(itemHref({ type: "store", item: { profile_id: "sp1", slug: null } })).toBeNull();
    expect(itemHref({ type: "search", item: { id: "s", query: { q: "robe & lin" } } })).toBe(
      "/market?q=robe%20%26%20lin",
    );
    expect(itemHref(product({ item: null }))).toBeNull();
    expect(shareUrl(product(), "http://127.0.0.1:3000/")).toBe("http://127.0.0.1:3000/products/p1");
  });

  it("writes the line under the title, as drawn", () => {
    expect(subLine(product(), t, "fr")).toBe("Chic Store · S, L");
    expect(
      subLine(
        { type: "post", item: { author: { display_name: "Amira" }, community: { name: "Mode" } } },
        t,
        "fr",
      ),
    ).toBe("sub.post(author=Amira,community=Mode)");
    expect(
      subLine(
        {
          type: "dispute",
          item: { respondent: { name: "ColisExpress" }, public_state: "final_review" },
        },
        t,
        "fr",
      ),
    ).toBe("sub.dispute(name=ColisExpress) · sub.finalReview");
    expect(
      subLine(
        { type: "dispute", item: { case_number: "TL-1", public_state: "verified" } },
        t,
        "fr",
      ),
    ).toBe("TL-1 · sub.verified");
    expect(
      subLine(
        { type: "search", item: { query: { q: "robe", price_max: "120.000" }, last_count: 4 } },
        t,
        "fr",
      ),
    ).toBe("sub.max(n=120) · sub.count(n=4)");
    expect(subLine({ type: "store", item: { verification_kind: "native" } }, t, "fr")).toBe(
      "sub.storeNative",
    );
    expect(subLine({ type: "store", item: { verification_kind: "social" } }, t, "fr")).toBe(
      "sub.storeSocial",
    );
    expect(subLine({ type: "store", item: { verification_kind: null } }, t, "fr")).toBe("");
  });

  it("lists what moved as facts", () => {
    expect(newsOf(product({}, { back_in_stock: true }), t)).toEqual([
      { tone: "green", text: "changes.back" },
    ]);
    expect(newsOf(product({}, { off_sale: true }), t)).toEqual([
      { tone: "muted", text: "changes.soldOut" },
    ]);
    expect(
      newsOf(
        {
          type: "dispute",
          changes: { new_turns: 2, state_changed: { from: "unverified", to: "verified" } },
        },
        t,
      ),
    ).toEqual([
      { tone: "blue", text: "changes.newTurns(n=2)" },
      { tone: "blue", text: "changes.state" },
    ]);
    expect(newsOf({ type: "store", changes: { new_products: 3, new_posts: 0 } }, t)).toEqual([
      { tone: "blue", text: "changes.newProducts(n=3)" },
    ]);
  });

  it("knows a product no longer for sale", () => {
    expect(isGone(product())).toBe(false);
    expect(isGone(product({}, { sold_out: true }))).toBe(true);
    expect(isGone(product({}, { off_sale: true }))).toBe(true);
  });
});

describe("price", () => {
  it("compares her price when saved with today's", () => {
    const bars = barsOf(product({}, { price_at_save: "99.000", price_now: "89.000" }));
    expect(bars).toEqual({ atSave: 99, now: 89, delta: -10, top: 99 });
    expect(deltaText(bars!, t, "fr")).toBe("changes.dropped(n=10)");
    expect(barHeight(89, 99)).toBe(90);
    expect(barHeight(1, 99)).toBe(22);
  });

  it("says when the price went up or stayed", () => {
    expect(
      deltaText(barsOf(product({}, { price_at_save: "80", price_now: "85.5" }))!, t, "fr"),
    ).toBe("changes.up(n=5,5)");
    expect(deltaText(barsOf(product({}, { price_at_save: "80", price_now: "80" }))!, t, "fr")).toBe(
      "changes.same",
    );
  });

  it("draws no bars without both prices, for a gone product or another kind", () => {
    expect(barsOf(product())).toBeNull();
    expect(
      barsOf(product({}, { price_at_save: "99", price_now: "89", sold_out: true })),
    ).toBeNull();
    expect(barsOf({ type: "search", changes: { price_at_save: "1", price_now: "2" } })).toBeNull();
  });

  it("shows the promotion first", () => {
    expect(priceOf(product())).toBe("89.000");
    expect(priceOf(product({ item: { price: "99.000", promo_price: null } }))).toBe("99.000");
    expect(priceOf(product({ item: null }))).toBeNull();
  });
});

describe("photos", () => {
  it("makes the API's relative URLs absolute, keeps full ones", () => {
    expect(absolute("/media/a.jpg", "http://127.0.0.1:8001/")).toBe(
      "http://127.0.0.1:8001/media/a.jpg",
    );
    expect(absolute("https://cdn.example/a.jpg", "http://x")).toBe("https://cdn.example/a.jpg");
    expect(absolute("", "http://x")).toBe("");
  });

  it("takes the first photo's thumbnail", () => {
    expect(photoOf((product().item as Any) ?? {}, "http://api")).toBe(
      "http://api/media/p1-thumb.jpg",
    );
    expect(photoOf({ photos: [] }, "http://api")).toBeNull();
  });

  it("stacks a list's first three saved products", () => {
    const all = [
      product({ list_id: "L1" }),
      product({ key: "product:p2", list_id: "L1", item: { id: "p2", photos: [] } }),
      product({ key: "product:p3", list_id: "L2", item: { id: "p3", photos: [] } }),
      { key: "post:x", type: "post", list_id: "L1", item: { id: "x" } },
      product({ key: "product:p4", list_id: "L1", item: { id: "p4", photos: [] } }),
      product({ key: "product:p5", list_id: "L1", item: { id: "p5", photos: [] } }),
    ];
    expect(swatchesOf(all, "L1", "http://api").map((s) => s.seed)).toEqual(["p1", "p2", "p4"]);
    expect(swatchesOf(all, null, "http://api")).toHaveLength(3);
    expect(swatchesOf(all, "L2", "http://api")[0]).toEqual({
      seed: "p3",
      url: null,
      category: null,
    });
  });
});

describe("Prix à suivre", () => {
  it("shows each product's price over time and the store's nearest own", () => {
    const rows = watchRows(
      {
        items: [
          {
            product: { id: "w1", name: "Montre connectée", store: { name: "Tech Corner" } },
            price_history: [{ price: "120.000" }, { price: "99.500" }],
            nearest_own: { id: "o1", name: "Montre sport", price: "95.000" },
          },
          {
            product: { id: "w2", name: "Plateau", store: { name: "Bois d'olivier" } },
            price_history: [],
            nearest_own: null,
          },
        ],
      },
      "fr",
    );
    expect(rows[0]).toEqual({
      id: "w1",
      name: "Montre connectée",
      store: "Tech Corner",
      history: "120 → 99,5",
      own: { name: "Montre sport", price: "95" },
    });
    expect(rows[1].own).toBeNull();
    expect(watchRows(null, "fr")).toEqual([]);
  });
});

describe("the open tab from the address", () => {
  it("opens the tab a link names (the Marché's ?kind=search), else Tout", () => {
    expect(kindOf("search")).toBe("search");
    expect(kindOf("product")).toBe("product");
    expect(kindOf("nope")).toBe("all");
    expect(kindOf(undefined)).toBe("all");
  });
});

describe("'Voir plus'", () => {
  it("reads as many cards as were shown after a change, one page otherwise, 60 at most", () => {
    const key = pageKey("all", null, "");
    expect(key).toBe("all||");
    expect(pageLimit({ key: "", count: 0 }, key, PAGE_SIZE, PAGE_MAX)).toBe(20);
    expect(pageLimit({ key, count: 40 }, key, PAGE_SIZE, PAGE_MAX)).toBe(40);
    expect(pageLimit({ key, count: 7 }, key, PAGE_SIZE, PAGE_MAX)).toBe(20);
    expect(pageLimit({ key, count: 95 }, key, PAGE_SIZE, PAGE_MAX)).toBe(60);
    // another tab, list or words starts from the top
    expect(pageLimit({ key, count: 40 }, pageKey("product", "l1", ""), PAGE_SIZE, PAGE_MAX)).toBe(
      20,
    );
  });

  it("adds the next page under the cards, never one twice", () => {
    const a: Any = { key: "product:1" };
    const b: Any = { key: "post:2" };
    const c: Any = { key: "store:3" };
    expect(appendItems([a, b], [b, c]).map((i) => i.key)).toEqual([
      "product:1",
      "post:2",
      "store:3",
    ]);
  });
});

describe("'Annuler' after a removal", () => {
  it("puts back her note, its list and a product's price alert", () => {
    expect(
      restoreBody({ type: "product", note: "pour l'été", list_id: "l1", alert_price: true }),
    ).toEqual({ note: "pour l'été", list_id: "l1", alert_price: true });
    expect(restoreBody({ type: "post", note: "", list_id: null, alert_price: true })).toEqual({});
    expect(restoreBody({ type: "store", list_id: "l2" })).toEqual({ list_id: "l2" });
  });

  it("makes a saved search again with its words, name and alert", () => {
    expect(
      searchAgain({
        type: "search",
        alert_new: false,
        item: { id: "s1", name: "Robes", query: { q: "robe", price_max: 80 } },
      }),
    ).toEqual({ query: { q: "robe", price_max: 80 }, name: "Robes", alert_new: false });
    // a search saved before the alert existed keeps the default (on)
    expect(searchAgain({ type: "search", item: { query: { q: "sac" } } })).toEqual({
      query: { q: "sac" },
      name: null,
      alert_new: true,
    });
  });
});

describe("Chez vous", () => {
  it("says the change from the week before", () => {
    expect(weekChange(12, 3)).toEqual({ dir: "up", n: 9 });
    expect(weekChange(1, 3)).toEqual({ dir: "down", n: 2 });
    expect(weekChange(4, 4)).toEqual({ dir: "same", n: 0 });
  });
});
