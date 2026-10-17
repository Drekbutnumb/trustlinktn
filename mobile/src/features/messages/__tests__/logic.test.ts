import type { StreamItem } from "../web/api";
import {
  boxLines,
  canSendDraft,
  composerHeight,
  contactPhone,
  disputeFrom,
  GUARD_TONE,
  isLabelRefusal,
  linesOf,
  kindTone,
  mergeStream,
  orderLinkOf,
  partySeed,
  PHONE_MASKED,
  productLinks,
  streamRows,
  tintOf,
  TINTS,
  whenOf,
} from "../logic";
import {
  fillReply,
  guardsOf,
  hasPhone,
  initials,
  looksPayFirst,
  otherName,
  railOf,
  stepState,
  withDays,
  withMore,
} from "../web/rules";

const msg = (id: string, at: string, mine = false): StreamItem => ({
  type: "message",
  id,
  side: mine ? "buyer" : "store",
  mine,
  body: `message ${id}`,
  photo: null,
  at,
  masked: false,
  pay_first: false,
  seen: false,
  removed: false,
});
const evt = (status: string, at: string): StreamItem => ({
  type: "event",
  status,
  status_name: { fr: status, ar: status, en: status },
  at,
});

describe("the website's rules, shared", () => {
  it("follows an order on the rail", () => {
    expect(railOf("pending_confirmation", false)).toBe(0);
    expect(railOf("delivered", true)).toBe(4);
    expect(railOf("cancelled", false)).toBe(-1);
    expect([0, 1, 2, 3, 4].map((i) => stepState(2, i))).toEqual([2, 2, 1, 0, 0]);
  });

  it("cuts the stream into Tunisian days", () => {
    const out = withDays([
      { type: "event", at: "2026-09-30T17:12:00Z" },
      { type: "message", at: "2026-09-30T23:30:00Z" }, // already 1 October in Tunis
    ]);
    expect(out.map((x) => x.kind)).toEqual(["day", "item", "day", "item"]);
  });

  it("sees numbers and pay-first words, fills ready replies, names the other side", () => {
    expect(hasPhone("appelez le 20 123 418")).toBe(true);
    expect(looksPayFirst("Envoyez 30 DT par D17")).toBe(true);
    expect(fillReply("Bonjour {pseudo}, {commande}", { pseudo: "@amira", commande: "ORD-1" })).toBe(
      "Bonjour @amira, ORD-1",
    );
    expect(initials("Chic Store")).toBe("CS");
    expect(otherName({ kind: "buyer", name: "amira" })).toBe("@amira");
    expect(otherName({ kind: "store", name: "Chic Store" })).toBe("Chic Store");
    expect(otherName({ kind: "buyer", name: null })).toBeNull();
  });
});

describe("the list row", () => {
  const now = Date.parse("2026-10-16T10:00:00Z");

  it("says the time today, hier, a weekday this week, else the date", () => {
    expect(whenOf("2026-10-16T08:00:00Z", now).kind).toBe("time");
    expect(whenOf("2026-10-15T08:00:00Z", now).kind).toBe("yesterday");
    expect(whenOf("2026-10-12T08:00:00Z", now).kind).toBe("weekday");
    expect(whenOf("2026-09-01T08:00:00Z", now).kind).toBe("date");
  });

  it("keeps one tint per store and colours the kind", () => {
    expect(TINTS).toContain(tintOf("store-1"));
    expect(tintOf("store-1")).toBe(tintOf("store-1"));
    expect(partySeed({ profile_id: "p1", slug: "s", name: "n" }, "x")).toBe("p1");
    expect(partySeed({ name: null }, "x")).toBe("x");
    expect(kindTone("order")).toBe("stepBlue");
    expect(kindTone("question")).toBe("stepAmber");
  });
});

describe("the composer", () => {
  it("shows the hints the website shows (its own guardsOf), in their colours", () => {
    expect(guardsOf("taille 38", "buyer", false)).toEqual([]);
    expect(guardsOf("appelez le 20 123 418", "buyer", false).map((g) => g.key)).toEqual([
      "guardNumberBuyer",
    ]);
    const store = guardsOf("payez par D17 au 20 123 418", "store", true);
    expect(store.map((g) => g.key)).toEqual(["guardLabel", "guardNumberStore", "guardPayFirst"]);
    expect(store.map((g) => GUARD_TONE[g.tone])).toEqual(["redText", "warnText", "warnText"]);
    // a buyer writing "D17" gets no pay-first hint: the warning is about a store asking
    expect(guardsOf("D17 ?", "buyer", false)).toEqual([]);
  });

  it("knows the server's label-word refusals, old and new", () => {
    expect(isLabelRefusal("accusation_not_allowed")).toBe(true);
    expect(isLabelRefusal("content_blocked")).toBe(true);
    expect(isLabelRefusal("conversation_closed")).toBe(false);
  });

  it("sends words or a photo, never a label word, never twice", () => {
    expect(canSendDraft("  ", false, false, false)).toBe(false);
    expect(canSendDraft("", true, false, false)).toBe(true);
    expect(canSendDraft("bonjour", false, true, false)).toBe(false);
    expect(canSendDraft("bonjour", false, false, true)).toBe(false);
    // a conversation the server said is closed takes nothing more
    expect(canSendDraft("bonjour", false, false, false, true)).toBe(false);
  });

  it("grows the box between one line and six", () => {
    expect(composerHeight(10)).toBe(44);
    expect(composerHeight(60)).toBe(80);
    expect(composerHeight(400)).toBe(132);
  });
});

describe("the flow", () => {
  it("merges older pages without doubles and puts a day chip before each day", () => {
    const older = [msg("a", "2026-10-14T09:00:00Z"), msg("b", "2026-10-15T09:00:00Z")];
    const latest = [
      msg("b", "2026-10-15T09:00:00Z"),
      evt("shipped", "2026-10-15T10:00:00Z"),
      msg("c", "2026-10-15T11:00:00Z", true),
    ];
    const merged = mergeStream(older, latest);
    expect(merged.map((x) => (x.type === "message" ? x.id : x.status))).toEqual([
      "a",
      "b",
      "shipped",
      "c",
    ]);
    const rows = streamRows(merged);
    expect(rows.map((r) => r.kind)).toEqual([
      "day",
      "message",
      "day",
      "message",
      "event",
      "message",
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });
});

describe("the box in the browser preview", () => {
  it("counts the lines a draft takes", () => {
    expect(linesOf("", 30)).toBe(1);
    expect(linesOf("a".repeat(31), 30)).toBe(2);
    expect(linesOf("un\ndeux\n", 30)).toBe(3);
  });

  it("sizes an empty box from its placeholder, so it is never cut in half", () => {
    const ph = "Écrire au sujet de cette commande";
    expect(boxLines("", ph)).toBe(2);
    expect(composerHeight(boxLines("", ph) * 21)).toBe(62);
    // once written, the words count
    expect(boxLines("Merci", ph)).toBe(1);
  });
});

describe("the context sheet's product box", () => {
  it("sends the buyer to the phone's product page, never to /market?p=", () => {
    const links = productLinks({ id: "p1", in_stock: true, published: true }, false);
    expect(links).toEqual({ side: "buyer", order: "/products/p1", see: "/products/p1" });
    if (links.side === "buyer") expect(links.see).not.toContain("/market");
  });

  it("offers Commander only for a product in stock and published", () => {
    expect(productLinks({ id: "p1", in_stock: false }, false)).toMatchObject({
      order: null,
      see: "/products/p1",
    });
    expect(productLinks({ id: "p1", in_stock: true, published: false }, false)).toMatchObject({
      order: null,
    });
    // published unknown counts as published, as on the website
    expect(productLinks({ id: "p1", in_stock: true }, false)).toMatchObject({
      order: "/products/p1",
    });
  });

  it("opens the product's sheet in Ma boutique for the store", () => {
    expect(productLinks({ id: "p1", in_stock: true }, true)).toEqual({
      side: "store",
      sheet: "/dashboard/products?product=p1",
    });
  });
});

describe("the list's older pages and a dispute from a conversation", () => {
  it("keeps the refreshed first page on top and a conversation once", () => {
    const first = [{ id: "d" }, { id: "a" }];
    const more = [{ id: "c" }, { id: "d" }];
    expect(withMore(first, more).map((c) => c.id)).toEqual(["d", "a", "c"]);
    expect(withMore(first, [])).toEqual(first);
  });

  it("opens the claim window about the other side, with the order when there is one", () => {
    expect(disputeFrom({ side: "store", order: { id: "o1" } })).toBe(
      "/disputes/new?order=o1&about=buyer",
    );
    expect(disputeFrom({ side: "buyer", order: null })).toBe("/disputes/new?about=store");
  });

  it("opens the order on the store's side through the one route helper", () => {
    expect(orderLinkOf("store", "order-1")).toBe("/orders/order-1?as=store");
    expect(orderLinkOf("buyer", "order-1")).toBe("/orders/order-1");
  });
});

describe("the buyer's phone on the store's slip", () => {
  it("is grouped like the order page's once shown, never the raw E.164", () => {
    expect(contactPhone("+21623510102")).toBe("+216 23 510 102");
    expect(contactPhone("23510102")).toBe("+216 23 510 102");
    // masked until "Afficher"
    expect(contactPhone(undefined)).toBe(PHONE_MASKED);
    expect(contactPhone("")).toBe(PHONE_MASKED);
    // anything else is shown as the server gave it
    expect(contactPhone("+33612345678")).toBe("+33612345678");
  });
});
