import { describe, expect, it } from "@jest/globals";

import {
  absUrl,
  blocksState,
  categoryIcon,
  coverIcons,
  daySlots,
  hashtag,
  hashtagSearch,
  initials,
  layoutOf,
  layoutTabName,
  list,
  num,
  obj,
  photoOf,
  placeholderTint,
  productIds,
  shownBlocks,
  starsFill,
  str,
  tabCount,
  tabsFor,
  telLink,
  tintOfStore,
  tintTextToken,
  tintTokens,
  todayKey,
  toggleHidden,
} from "../logic";
import { TABS } from "../store/data";
import { blockOrder, outOfTen, replySpeed, togglePin } from "../store/rules";

describe("reading the API's loose shapes", () => {
  it("never throws on missing or wrong types", () => {
    expect(obj(null)).toEqual({});
    expect(obj([1])).toEqual({});
    expect(str(3)).toBe("");
    expect(num("3")).toBe(0);
    expect(num(Number.NaN)).toBe(0);
    expect(list({})).toEqual([]);
  });
});

describe("the layouts, as drawn", () => {
  it("falls back to the Vitrine for an unknown or empty layout", () => {
    expect(layoutOf("journal")).toBe("journal");
    expect(layoutOf(null)).toBe("vitrine");
    expect(layoutOf("grid")).toBe("vitrine");
  });

  it("opens Journal on the posts and Catalogue on the products, every tab kept", () => {
    expect(tabsFor("vitrine")).toEqual([...TABS]);
    expect(tabsFor("journal")[0]).toBe("posts");
    expect(tabsFor("catalogue")[0]).toBe("products");
    for (const l of ["vitrine", "journal", "catalogue"] as const) {
      expect([...tabsFor(l)].sort()).toEqual([...TABS].sort());
    }
  });

  it("names the first tab after the layout", () => {
    expect(layoutTabName("journal", "posts")).toBe("journal");
    expect(layoutTabName("catalogue", "products")).toBe("catalogue");
    expect(layoutTabName("vitrine", "showcase")).toBeNull();
    expect(layoutTabName("journal", "products")).toBeNull();
  });

  it("counts a tab as the website does", () => {
    const counts = { products: 7, posts: 5, reviews: 6, disputes: 2 };
    expect(tabCount("buyers", counts)).toBe(6);
    expect(tabCount("products", counts)).toBe(7);
    expect(tabCount("showcase", counts)).toBe(0);
    expect(tabCount("infos", counts)).toBe(0);
  });
});

describe("the store's tint", () => {
  it("maps a tint code to its two tokens, sable by default", () => {
    expect(tintTokens("ocean")).toEqual({ hi: "tintOcean", deep: "tintOceanDeep" });
    expect(tintTokens("nope")).toEqual({ hi: "tintSable", deep: "tintSableDeep" });
    expect(tintOfStore(undefined)).toBe("sable");
  });

  it("writes in the light tint on dark, the deep one on light", () => {
    expect(tintTextToken("prune", "dark")).toBe("tintPrune");
    expect(tintTextToken("prune", "light")).toBe("tintPruneDeep");
  });

  it("gives a product without a photo a stable tint", () => {
    expect(placeholderTint("abc")).toBe(placeholderTint("abc"));
  });
});

describe("photos and the cover", () => {
  it("draws the pinned products' kinds, else the categories", () => {
    expect(
      coverIcons({ showcase: { pinned: [{ category_code: "fashion" }, { category_code: "beauty" }] } }),
    ).toEqual(["dress", "sparkles"]);
    expect(coverIcons({ categories: [{ code: "home" }, { code: "unknown" }] })).toEqual(["box", "tag"]);
    expect(coverIcons({})).toEqual([]);
    expect(categoryIcon(null)).toBe("tag");
  });

  it("makes two letters for a logo", () => {
    expect(initials("Chic Store")).toBe("CS");
    expect(initials("  dar   jasmin déco ")).toBe("DJ");
    expect(initials("")).toBe("");
  });

  it("keeps absolute URLs and prefixes paths with the API", () => {
    expect(absUrl("http://x/a.jpg", "http://api")).toBe("http://x/a.jpg");
    expect(absUrl("/media/a.jpg", "http://api/")).toBe("http://api/media/a.jpg");
    expect(absUrl("", "http://api")).toBe("");
  });

  it("takes the thumbnail of the first photo", () => {
    expect(photoOf({ photos: [{ url: "u", thumb_url: "t" }] })).toBe("t");
    expect(photoOf({ photo: { url: "u" } })).toBe("u");
    expect(photoOf({})).toBe("");
  });
});

describe("the owner's showcase blocks", () => {
  it("brings back the hidden blocks after the shown ones", () => {
    expect(blocksState(["most_ordered", "pinned"])).toEqual({
      order: ["most_ordered", "pinned", "new", "latest_posts"],
      hidden: ["new", "latest_posts"],
    });
    expect(blocksState([])).toEqual({ order: ["pinned", "new", "most_ordered", "latest_posts"], hidden: [] });
    // codes the page does not draw (delivery, faq) are left out, as on the website
    expect(blocksState(["pinned", "delivery", "faq"]).hidden).toEqual(["new", "most_ordered", "latest_posts"]);
  });

  it("saves the shown blocks in order and keeps at least one", () => {
    const order = ["pinned", "new", "most_ordered", "latest_posts"] as const;
    expect(shownBlocks([...order], ["new"])).toEqual(["pinned", "most_ordered", "latest_posts"]);
    expect(toggleHidden([...order], [], "new")).toEqual(["new"]);
    expect(toggleHidden([...order], ["new"], "new")).toEqual([]);
    expect(toggleHidden([...order], ["new", "most_ordered", "latest_posts"], "pinned")).toEqual([
      "new",
      "most_ordered",
      "latest_posts",
    ]);
  });

  it("uses the website's rules for order and pins", () => {
    expect(blockOrder(["new", "nope"])).toEqual(["new"]);
    expect(togglePin(["a", "b", "c", "d", "e"], "f")).toEqual(["f", "a", "b", "c", "d"]);
    expect(outOfTen(1, 2)).toBe(5);
    expect(replySpeed(1.85)).toBe("fast");
  });
});

describe("the shop and the links", () => {
  it("writes a day's hours, empty when closed", () => {
    const days = { mon: [["09:00", "13:00"], ["15:00", "19:00"]], sun: [] };
    expect(daySlots(days, "mon")).toBe("09:00–13:00, 15:00–19:00");
    expect(daySlots(days, "sun")).toBe("");
    expect(daySlots(days, "tue")).toBe("");
  });

  it("knows the day in Tunis", () => {
    // 2026-10-16 23:30 UTC is already Saturday 00:30 in Tunis
    expect(todayKey(new Date("2026-10-16T23:30:00Z"))).toBe("sat");
    expect(todayKey(new Date("2026-10-12T10:00:00Z"))).toBe("mon");
  });

  it("searches a hashtag on the Marché and calls a business number", () => {
    expect(hashtag("robes")).toBe("#robes");
    expect(hashtag("#robes")).toBe("#robes");
    expect(hashtagSearch("robes")).toBe("/market?q=%23robes");
    expect(telLink("+216 22 123 456")).toBe("tel:+21622123456");
  });

  it("fills the stars and lists the products shown", () => {
    expect(starsFill(4.2)).toBe(84);
    expect(starsFill(9)).toBe(100);
    expect(productIds({ items: [{ id: "a" }], groups: [{ items: [{ id: "b" }, { x: 1 }] }] })).toEqual(["a", "b"]);
  });
});
