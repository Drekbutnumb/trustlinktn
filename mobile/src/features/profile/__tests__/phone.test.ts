import { describe, expect, it } from "@jest/globals";

import {
  badgeKey,
  communityRow,
  governorateName,
  initials,
  isOwnTab,
  lookedKey,
  nickBad,
  nickRefusal,
  nickStateOf,
  matrixRows,
  noteKey,
  postRow,
  profileLink,
  recordFigures,
  reviewRow,
  serialOf,
  shortcutHref,
  shownTab,
  sinceDate,
  tintTextToken,
  tintTokens,
  viewOf,
  watermarkLines,
} from "../phone";
import { MATRIX, TINTS } from "../web/data";
import {
  cleanNick,
  delay,
  dialFill,
  nickChangeOpen,
  parcels,
  showsRecord,
  tabsFor,
  tintOf,
} from "../web/rules";

describe("the website's rules, on the phone", () => {
  it("reads the colour, the dial and the parcels as the website does", () => {
    expect(tintOf("neon")).toBe("terracotta");
    expect(delay(30)).toEqual({ n: 1, unit: "d" });
    expect(dialFill(0)).toBe(1);
    expect(parcels(3, 2)).toEqual([true, true, true, false, false]);
  });

  it("never shows the record to the public", () => {
    expect(showsRecord("public", true, true)).toBe(false);
    expect(showsRecord("store", false, false)).toBe(false);
    expect(showsRecord("store", false, true)).toBe(true);
  });
});

describe("the tint", () => {
  it("maps every colour to its two theme tokens", () => {
    for (const t of TINTS) {
      const { hi, deep } = tintTokens(t);
      expect(hi).toMatch(/^tint[A-Z][a-z]+$/);
      expect(deep).toBe(`${hi}Deep`);
    }
    expect(tintTokens("ocean")).toEqual({ hi: "tintOcean", deep: "tintOceanDeep" });
  });

  it("writes in the light tint on dark, the deep one on light", () => {
    expect(tintTextToken("olive", "dark")).toBe("tintOlive");
    expect(tintTextToken("olive", "light")).toBe("tintOliveDeep");
  });
});

describe("whose eyes", () => {
  it("lets only the owner borrow eyes; a store sees the record only when the API gave it", () => {
    expect(viewOf(true, "public", false)).toBe("public");
    expect(viewOf(false, "me", true)).toBe("store");
    expect(viewOf(false, "me", false)).toBe("public");
  });

  it("names the badge and the record's note", () => {
    expect(badgeKey(true, "store", true)).toBe("store");
    expect(badgeKey(false, "store", true)).toBe("storeOrder");
    expect(badgeKey(false, "public", false)).toBe("visitor");
    expect(noteKey("me", true)).toBe("noteMe");
    expect(noteKey("store", true)).toBe("noteBorrowed");
    expect(noteKey("store", false)).toBe("noteStore");
  });
});

describe("the record", () => {
  const record = {
    record_number: "TL-4F7K2Q",
    as_of: "2026-10-01T10:00:00Z",
    account_state: { status: "active", email_confirmed: true },
    orders: {
      placed: 9,
      confirmed: 8,
      finished: 5,
      returned_or_refused: 1,
      not_picked_up: 0,
      said_received_median_hours: 30,
      by_month: [
        { month: "2026-02", n: 1 },
        { month: "2026-03", n: 4 },
        { month: "2026-04", n: 2 },
      ],
    },
    reports: { reviewed: 0 },
  };

  it("counts what the website counts", () => {
    const f = recordFigures(record);
    expect(f.placed).toBe(9);
    expect(f.confirmed).toBe(8);
    expect(f.problems).toBe(1);
    // no in_progress from the API: confirmed - finished - problems
    expect(f.inProgress).toBe(2);
    expect(f.ok).toBe(true);
    expect(f.emailConfirmed).toBe(true);
    expect(f.said).toEqual({ n: 1, unit: "d" });
    expect(f.squares).toEqual([true, true, true, true, true, false, false]);
    expect(f.bars.map((b) => b.pct)).toEqual([25, 100, 50]);
  });

  it("keeps the last seven months and at least a sliver of a bar", () => {
    const months = Array.from({ length: 9 }, (_, i) => ({
      month: `2026-0${i + 1}`,
      n: i === 8 ? 40 : 1,
    }));
    const f = recordFigures({ orders: { by_month: months } });
    expect(f.bars).toHaveLength(7);
    expect(f.bars[0].pct).toBe(12);
    expect(f.bars[6].pct).toBe(100);
  });

  it("falls back for an empty record and shows the limited seal for a suspended account", () => {
    const f = recordFigures({ account_state: { status: "suspended" } });
    expect(f.ok).toBe(false);
    expect(f.confirmed).toBe(0);
    expect(f.said).toBeNull();
    expect(f.fill).toBe(0);
    expect(f.squares).toEqual([]);
  });

  it("says 'à jour aujourd'hui' only for today's record", () => {
    expect(serialOf(record, new Date("2026-10-01T15:00:00Z"))).toEqual({
      key: "serial",
      n: "TL-4F7K2Q",
      date: null,
    });
    const old = serialOf(record, new Date("2026-10-05T15:00:00Z"));
    expect(old?.key).toBe("serialOn");
    expect(old?.date?.toISOString()).toBe("2026-10-01T10:00:00.000Z");
    expect(serialOf({}, new Date())).toBeNull();
  });

  it("prints the watermark four times, its words three times a line", () => {
    const lines = watermarkLines("VU PAR Chic Store · #CS-1048");
    expect(lines.map((l) => l.top)).toEqual([8, 34, 60, 86]);
    expect(lines[0].text.split("VU PAR").length - 1).toBe(3);
  });
});

describe("the side", () => {
  it("applies her switch to the public column only", () => {
    const off = matrixRows(false);
    const on = matrixRows(true);
    expect(off).toHaveLength(MATRIX.length);
    expect(off.find((r) => r.key === "finished")?.cells).toEqual([false, true, true]);
    expect(on.find((r) => r.key === "finished")?.cells).toEqual([true, true, true]);
    // her disputes in detail: nobody but her
    expect(on.find((r) => r.key === "disputes")?.cells).toEqual([false, false, true]);
    // she always sees everything
    expect(on.every((r) => r.cells[2])).toBe(true);
  });

  it("opens the website's pages from her shortcuts", () => {
    expect(shortcutHref("orders")).toBe("/orders");
    expect(shortcutHref("disputes")).toBe("/disputes");
    expect(shortcutHref("saved")).toBe("/saved");
    expect(shortcutHref("basket")).toBe("/market");
  });

  it("says what a store looked at first, else why", () => {
    expect(lookedKey({ what: "phone", why: "order" })).toBe("phone");
    expect(lookedKey({ why: "buyer_report" })).toBe("buyer_report");
    expect(lookedKey({})).toBe("record");
  });
});

describe("the identity", () => {
  it("reads 'membre depuis' from the month only", () => {
    expect(sinceDate("2025-03")?.getMonth()).toBe(2);
    expect(sinceDate(null)).toBeNull();
    expect(sinceDate("bad")).toBeNull();
  });

  it("names the governorate in the reader's language, French otherwise", () => {
    const gov = { name: { fr: "Sfax", ar: "صفاقس" } };
    expect(governorateName(gov, "ar")).toBe("صفاقس");
    expect(governorateName(gov, "en")).toBe("Sfax");
    expect(governorateName({ name: "Tunis" }, "fr")).toBe("Tunis");
    expect(governorateName(null, "fr")).toBe("");
  });

  it("shares the website's address, without the @", () => {
    expect(profileLink("http://127.0.0.1:3000/", "@amira")).toBe(
      "http://127.0.0.1:3000/profile/amira",
    );
  });

  it("takes two letters of a name", () => {
    expect(initials("Chic Store")).toBe("CH");
    expect(initials("")).toBe("?");
    expect(initials("amira", 1)).toBe("A");
  });
});

describe("the three tabs' rows", () => {
  it("reads a post loosely", () => {
    const p = postRow({
      id: "p1",
      author: { display_name: "amira" },
      community: { name: "Mode" },
      body_preview: "Reçu en deux jours",
      counts: { helpful: 3, comments: 2 },
    });
    expect(p).toMatchObject({
      id: "p1",
      author: "amira",
      community: "Mode",
      body: "Reçu en deux jours",
      useful: 3,
      comments: 2,
      shared: null,
    });
  });

  it("reads a review and its store's reply", () => {
    const r = reviewRow({
      id: "r1",
      store: { name: "Chic Store", slug: "chic-store" },
      stars: 4,
      as_pictured: false,
      store_reply: "Merci",
      product: { name: "Robe" },
      useful_count: 2,
      text: "Bien",
    });
    expect(r).toMatchObject({
      store: "Chic Store",
      storeSlug: "chic-store",
      stars: 4,
      asPictured: false,
      reply: "Merci",
      product: "Robe",
      useful: 2,
      text: "Bien",
    });
    expect(reviewRow({}).asPictured).toBeNull();
  });

  it("reads a community with her posts or its description", () => {
    expect(communityRow({ id: "c1", name: "Mode", my_posts: 2, member_count: 40 })).toMatchObject({
      posts: 2,
      members: 40,
    });
    expect(communityRow({ name: "Tech", description: "Les écrans" })).toMatchObject({
      posts: null,
      description: "Les écrans",
    });
  });
});

describe("her own lists and the tabs", () => {
  it("shows her own lists to her own eyes only, else falls back to the posts", () => {
    const mine = tabsFor(true, "me");
    const borrowed = tabsFor(true, "public");
    expect(mine).toContain("myPosts");
    expect(borrowed).not.toContain("myPosts");
    expect(shownTab(mine, "myComments")).toBe("myComments");
    expect(shownTab(borrowed, "myComments")).toBe("posts");
    expect(shownTab(borrowed, "reviews")).toBe("reviews");
    expect(isOwnTab("myPosts")).toBe(true);
    expect(isOwnTab("communities")).toBe(false);
  });
});

describe("the nickname field", () => {
  it("says unchanged, then its own rules, then the server's answer for this draft", () => {
    expect(nickStateOf("amira", "amira", null)).toBe("same");
    expect(nickStateOf("am", "amira", null)).toBe("short");
    expect(nickStateOf("amira2012345", "amira", null)).toBe("digits");
    expect(nickStateOf("amira.b", "amira", null)).toBe("checking");
    expect(nickStateOf("amira.b", "amira", { nick: "amira.b", state: "free" })).toBe("free");
    // an answer for an older draft does not count
    expect(nickStateOf("amira.bc", "amira", { nick: "amira.b", state: "free" })).toBe("checking");
  });

  it("maps the server's refusals, else the fallback", () => {
    expect(nickRefusal("nickname_reserved", "failed")).toBe("nickname_reserved");
    expect(nickRefusal("nickname_not_allowed", "failed")).toBe("nickname_not_allowed");
    expect(nickRefusal(null, "nickname_taken")).toBe("nickname_taken");
    expect(nickRefusal("rate_limited", "failed")).toBe("failed");
  });

  it("marks only the wrong states, and cleans what she types", () => {
    expect(nickBad("free")).toBe(false);
    expect(nickBad("checking")).toBe(false);
    expect(nickBad("same")).toBe(false);
    expect(nickBad("short")).toBe(true);
    expect(nickBad("nickname_taken")).toBe(true);
    expect(cleanNick("@Amira B!")).toBe("amirab");
  });

  it("opens the change once the 30 days are past", () => {
    const now = Date.parse("2026-10-16T12:00:00Z");
    expect(nickChangeOpen(null, now)).toBe(true);
    expect(nickChangeOpen("2026-10-20T00:00:00Z", now)).toBe(false);
    expect(nickChangeOpen("2026-10-01T00:00:00Z", now)).toBe(true);
  });
});
