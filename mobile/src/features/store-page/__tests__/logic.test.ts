import { describe, expect, it } from "@jest/globals";

import {
  absUrl,
  blocksState,
  columnsOf,
  coverIcons,
  daySlots,
  disputeLook,
  disputeState,
  disputeStats,
  disputeStatusKey,
  fullAddress,
  hasMaskedText,
  hashtag,
  hashtagSearch,
  initials,
  isFiltered,
  isMonth,
  isPicture,
  isWithheld,
  list,
  maskedIn,
  num,
  obj,
  photoOf,
  picturedShown,
  pictureProblem,
  productIds,
  rowsOf,
  shownBlocks,
  starsFill,
  str,
  tabCount,
  telLink,
  timelineWord,
  tintOfStore,
  tintTextToken,
  tintTokens,
  todayKey,
  toggleHidden,
  wordsProblem,
} from "../logic";
import { LAYOUT_FIRST_NAME, LAYOUT_TABS } from "../store/data";
import { blockOrder, layoutOf, outOfTen, replySpeed, shownTab, togglePin } from "../store/rules";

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

describe("the layouts, as the website draws them", () => {
  it("falls back to the Vitrine for an unknown or empty layout", () => {
    expect(layoutOf("journal")).toBe("journal");
    expect(layoutOf(null)).toBe("vitrine");
    expect(layoutOf("grid")).toBe("vitrine");
  });

  it("opens Journal on the posts and Catalogue on the products, without the Vitrine", () => {
    expect(shownTab(null, "vitrine")).toBe("showcase");
    expect(shownTab(null, "journal")).toBe("posts");
    expect(shownTab(null, "catalogue")).toBe("products");
    // a tab the layout does not have falls back to its first one
    expect(shownTab("showcase", "journal")).toBe("posts");
    expect(shownTab("infos", "catalogue")).toBe("infos");
    expect(LAYOUT_TABS.journal).not.toContain("showcase");
    expect(LAYOUT_FIRST_NAME.catalogue).toBe("products");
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
});

describe("photos and the cover", () => {
  it("draws the pinned products' kinds, else the categories", () => {
    expect(
      coverIcons({
        showcase: { pinned: [{ category_code: "fashion" }, { category_code: "beauty" }] },
      }),
    ).toEqual(["dress", "sparkles"]);
    expect(coverIcons({ categories: [{ code: "home" }, { code: "unknown" }] })).toEqual([
      "box",
      "tag",
    ]);
    expect(coverIcons({})).toEqual([]);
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
    expect(blocksState([])).toEqual({
      order: ["pinned", "new", "most_ordered", "latest_posts"],
      hidden: [],
    });
    // codes the page does not draw (delivery, faq) are left out, as on the website
    expect(blocksState(["pinned", "delivery", "faq"]).hidden).toEqual([
      "new",
      "most_ordered",
      "latest_posts",
    ]);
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

  it("shows 'Comme sur la photo' as two counts below the setting's minimum, never a score", () => {
    // Chic Store in the demo: 1 yes out of 2 answers, 5 needed for a score ("1 sur 2", not "5 sur 10")
    expect(picturedShown({ yes: 1, answered: 2, min_answers: 5 })).toEqual({
      ten: null,
      raw: { yes: 1, answered: 2 },
      boxes: 2,
      filled: 1,
    });
    // enough answers: a score out of ten over ten boxes
    expect(picturedShown({ yes: 9, answered: 10, min_answers: 5 })).toEqual({
      ten: 9,
      raw: null,
      boxes: 10,
      filled: 9,
    });
    // no answer at all: "—"
    expect(picturedShown({ yes: 0, answered: 0, min_answers: 5 })).toEqual({
      ten: null,
      raw: null,
      boxes: 10,
      filled: 0,
    });
    // an older answer without the setting: a score from the first answer, as before
    expect(picturedShown({ yes: 1, answered: 2 }).ten).toBe(5);
  });
});

describe("the shop and the links", () => {
  it("writes a day's hours, empty when closed", () => {
    const days = {
      mon: [
        ["09:00", "13:00"],
        ["15:00", "19:00"],
      ],
      sun: [],
    };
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
    expect(
      productIds({ items: [{ id: "a" }], groups: [{ items: [{ id: "b" }, { x: 1 }] }] }),
    ).toEqual(["a", "b"]);
  });
});

describe("the products tab on a phone", () => {
  it("shows 2 or 3 cards a row in the grid, 1 or 2 in the lookbook, 1 in the list and Fil", () => {
    expect(columnsOf("grid", "large")).toBe(2);
    expect(columnsOf("grid", "small")).toBe(3);
    expect(columnsOf("look", "large")).toBe(1);
    expect(columnsOf("look", "small")).toBe(2);
    expect(columnsOf("list", "small")).toBe(1);
    expect(columnsOf("time", "large")).toBe(1);
  });

  it("cuts a list into rows", () => {
    expect(rowsOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(rowsOf([], 3)).toEqual([]);
    expect(rowsOf([1, 2], 0)).toEqual([[1], [2]]);
  });

  it("says what happened to a product in Fil", () => {
    expect(timelineWord({ price_drop: true, sold_out: true })).toBe("priceDrop");
    expect(timelineWord({ sold_out: true })).toBe("soldOut");
    expect(timelineWord({})).toBe("online");
  });

  it("knows a filtered list and a dated month", () => {
    expect(isFiltered("", null, false, null)).toBe(false);
    expect(isFiltered("robe", null, false, null)).toBe(true);
    expect(isFiltered("", null, true, null)).toBe(true);
    expect(isFiltered("", null, false, "under50")).toBe(true);
    expect(isMonth("2026-10")).toBe(true);
    expect(isMonth("—")).toBe(false);
  });
});

describe("the disputes tab", () => {
  it("reads the public state, unverified when unknown", () => {
    expect(disputeState("verified")).toBe("verified");
    expect(disputeState("final_review")).toBe("final_review");
    expect(disputeState("won")).toBe("unverified");
    expect(disputeState(undefined)).toBe("unverified");
    expect(disputeLook("unverified")).toEqual({ dot: "muted", dashed: true });
    expect(disputeLook("verified")).toEqual({ dot: "green", dashed: false });
  });

  it("says where a dispute without an outcome stands", () => {
    expect(disputeStatusKey("awaiting_response")).toBe("waiting");
    expect(disputeStatusKey("disputed")).toBe("disputed");
    expect(disputeStatusKey("unanswered")).toBe("unanswered");
    expect(disputeStatusKey("anything")).toBe("open");
  });

  it("counts only exact facts of the record (never a negative)", () => {
    expect(disputeStats({ public: 5, answered: 3, resolved: 2 }).map((s) => s.n)).toEqual([
      2, 3, 2,
    ]);
    expect(disputeStats({ public: 1, answered: 4 })[2]!.n).toBe(0);
    expect(disputeStats({}).map((s) => s.key)).toEqual(["resolved", "answered", "unanswered"]);
  });

  it("reads public text: masked, plain, empty or withheld", () => {
    expect(maskedIn("hello")).toEqual({ text: "hello", masks: [] });
    expect(maskedIn(null)).toBeNull();
    expect(hasMaskedText({ text: "a •••", masks: [{ start: 2, end: 5, kind: "phone" }] })).toBe(
      true,
    );
    expect(hasMaskedText({ text: null, masks: [], withheld: true })).toBe(false);
    expect(hasMaskedText("")).toBe(false);
    expect(isWithheld({ text: null, masks: [], withheld: true })).toBe(true);
    expect(isWithheld("x")).toBe(false);
  });
});

describe("the owner's changes", () => {
  it("says what went wrong with a picture", () => {
    expect(pictureProblem("media_flagged")).toBe("flagged");
    expect(pictureProblem("media_not_found")).toBe("notPicture");
    expect(pictureProblem("invalid_input")).toBe("notPicture");
    expect(pictureProblem("network")).toBe("failed");
  });

  it("says what went wrong with her words", () => {
    expect(wordsProblem("phone_number_not_allowed")).toBe("badWords");
    expect(wordsProblem("accusation_not_allowed")).toBe("badWords");
    expect(wordsProblem("validation_error")).toBe("failed");
  });

  it("takes PNG, JPEG and WebP pictures only", () => {
    expect(isPicture("image/jpeg", "a.jpg")).toBe(true);
    expect(isPicture("image/webp", null)).toBe(true);
    expect(isPicture("image/heic", "a.heic")).toBe(false);
    expect(isPicture("video/mp4", "a.mp4")).toBe(false);
    expect(isPicture(null, "photo.PNG")).toBe(true);
    expect(isPicture(undefined, "file:///x/y")).toBe(false);
  });

  it("writes the shop's address with its governorate", () => {
    expect(fullAddress(" 12 rue de Marseille ", "Tunis")).toBe("12 rue de Marseille, Tunis");
    expect(fullAddress("12 rue", "")).toBe("12 rue");
  });
});
