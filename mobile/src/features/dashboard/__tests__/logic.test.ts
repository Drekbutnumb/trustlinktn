import { describe, expect, it } from "@jest/globals";

import {
  activeFilters,
  barHeight,
  bulkOf,
  buyerTag,
  cardLine,
  carrierTakes,
  cellLabel,
  claimStateOf,
  columnTone,
  deltaKey,
  digits,
  doneState,
  groupTone,
  initials,
  labelText,
  lineTone,
  moveButton,
  movesOf,
  nameOf,
  pagedRows,
  phoneOk,
  photoSlots,
  priceText,
  productEditorHref,
  promoEndsOf,
  receptionCells,
  releaseIso,
  reportMonth,
  stateOf,
  storeOrderHref,
  tabHref,
  tagFrom,
  taskHref,
  taskTone,
  taskValues,
  textOf,
  tokenOfVar,
} from "../logic";
import type { BoardItem } from "../orders/api";
import type { Task } from "../web/api";
import { DASH_SUBS, subOf, visibleTabs } from "../shell/dashboard/data";

const item = (over: Partial<BoardItem>): BoardItem =>
  ({
    id: "o1",
    reference: "TL-1",
    source: "market",
    status: "pending_confirmation",
    status_name: null,
    created_at: "2026-10-16T08:00:00Z",
    buyer: null,
    lines_summary: { first_name: "Robe lin", count: 1, photo: null },
    total: "89.000",
    fee: null,
    expected_on: null,
    next_action: null,
    actions: [],
    confirm_by: null,
    tracking_number: null,
    last_event: null,
    unread: 0,
    governorate: null,
    city: "Sousse",
    channel: null,
    parcel_photo: false,
    has_note: false,
    went_well: null,
    buyer_phone_tail: null,
    ...over,
  }) as BoardItem;

describe("colours and links", () => {
  it("reads the website's colour as a theme token", () => {
    expect(tokenOfVar("var(--red-text)")).toBe("redText");
    expect(tokenOfVar("var(--step-blue)")).toBe("stepBlue");
    expect(tokenOfVar("var(--green)")).toBe("green");
    expect(tokenOfVar("#fff", "faint")).toBe("faint");
  });

  it("opens Aujourd'hui on /dashboard and the other tabs on their own page", () => {
    expect(tabHref("today")).toBe("/dashboard");
    expect(tabHref("orders")).toBe("/dashboard/orders");
    expect(tabHref("reputation")).toBe("/dashboard/reputation");
    expect(productEditorHref("new")).toBe("/dashboard/products?product=new");
    expect(storeOrderHref("a b")).toBe("/orders/a%20b?as=store");
  });

  it("names an order's buyer on the store's list, an order-book one by the number's last digits", () => {
    expect(buyerTag({ buyer: { nickname: "amira" }, buyer_phone_tail: null })).toBe(" · @amira");
    // typed in the order book: no account named here, the last 3 digits of the number typed
    expect(buyerTag({ buyer: null, buyer_phone_tail: "103" })).toBe(" · …103");
    expect(buyerTag({ buyer: null, buyer_phone_tail: null })).toBe("");
  });

  it("writes a store's initials (two words at most, any space)", () => {
    expect(initials("Chic Store")).toBe("CS");
    expect(initials("  dar   el  zitouna ")).toBe("DE");
    expect(initials("Sousse")).toBe("S");
  });

  it("reads names and masked titles", () => {
    expect(nameOf({ fr: "Sousse", ar: "سوسة" }, "ar")).toBe("سوسة");
    expect(nameOf({ fr: "Sousse" }, "en")).toBe("Sousse");
    expect(nameOf("Tunis", "fr")).toBe("Tunis");
    expect(textOf({ text: "Colis jamais reçu", masks: [] })).toBe("Colis jamais reçu");
    expect(textOf(null)).toBe("");
  });
});

describe("the frame's data (synced from the website)", () => {
  it("shows nine tabs, a line where a colour group starts", () => {
    const tabs = visibleTabs();
    expect(tabs).toHaveLength(9);
    expect(tabs.filter((t) => t.sep).map((t) => t.id)).toEqual(["orders", "analysis", "delivery"]);
  });

  it("keeps a known section and falls back to the first", () => {
    expect(subOf("delivery", "cash")).toBe("cash");
    expect(subOf("delivery", "nope")).toBe(DASH_SUBS.delivery![0]);
    expect(subOf("today", "x")).toBeNull();
  });
});

describe("Aujourd'hui", () => {
  const task: Task = {
    key: "k",
    kind: "order_to_confirm",
    deadline: null,
    order: {
      id: "o9",
      reference: "TL-9",
      total: "120.500",
      governorate: { code: "sousse", name: { fr: "Sousse", ar: "سوسة" } },
      first_product: { id: "p", name: "Robe" },
    },
  };

  it("fills a task's words", () => {
    const v = taskValues(task, "fr");
    expect(v.reference).toBe("TL-9");
    expect(v.product).toBe("Robe");
    expect(v.governorate).toBe("Sousse");
    expect(v.total).toMatch(/120,5/);
  });

  it("sends each task where it is done", () => {
    expect(taskHref(task)).toBe("/orders/o9");
    expect(
      taskHref({ ...task, kind: "dispute_to_answer", claim: { id: "c1", case_number: "L-1" } }),
    ).toBe("/disputes/c1");
    expect(taskHref({ key: "q", kind: "review_to_answer", deadline: null })).toBe(
      "/dashboard/reputation?sub=reviews",
    );
    expect(
      taskHref({
        key: "s",
        kind: "low_stock",
        deadline: null,
        product: { id: "p1", name: "x", stock_left: 1, days_left: 2 },
      }),
    ).toBe("/dashboard/products?product=p1");
    expect(taskHref({ key: "z", kind: "call_before", deadline: null })).toBe("/dashboard/orders");
  });

  it("compares with yesterday and sizes the week's bars", () => {
    expect(deltaKey(5, 3)).toEqual({ key: "more", n: 2 });
    expect(deltaKey(1, 3)).toEqual({ key: "less", n: 2 });
    expect(deltaKey(2, 2)).toEqual({ key: "same", n: 0 });
    expect(barHeight(0, 10)).toBe(4);
    expect(barHeight(10, 10)).toBe(52);
    expect(barHeight(0, 0)).toBe(4);
  });
});

describe("Commandes", () => {
  it("says the card's line by column", () => {
    expect(cardLine(item({ source: "book" }), "to_confirm")).toEqual({
      key: "whatsappSent",
      tone: "warn",
    });
    expect(cardLine(item({ confirm_by: "2026-10-16T18:00:00Z" }), "to_confirm")).toMatchObject({
      key: "confirmBy",
    });
    expect(cardLine(item({}), "to_confirm")).toBeNull();
    expect(cardLine(item({ parcel_photo: true }), "to_prepare")).toEqual({
      key: "photoKept",
      tone: "ok",
    });
    expect(cardLine(item({ tracking_number: "CE123" }), "with_carrier")).toEqual({
      key: "tracking",
      text: "CE123",
      tone: "",
    });
    expect(cardLine(item({}), "done")).toBeNull();
  });

  it("says how a finished order went", () => {
    expect(doneState({ buyer: true, store: true, auto_on: null })).toBe("both");
    expect(doneState({ buyer: null, store: true, auto_on: null })).toBe("one");
    expect(doneState({ buyer: null, store: null, auto_on: "2026-10-20" })).toBe("toSay");
    expect(doneState(null)).toBe("toSayNow");
  });

  it("lets the bulk bar confirm Marché orders and ship what a carrier takes only", () => {
    const items = [
      item({ id: "a", next_action: "confirm" }),
      item({ id: "b", next_action: "confirm", source: "book" }),
      item({ id: "c", status: "confirmed", next_action: "ship", actions: ["ship", "cancel"] }),
      // the store's own delivery: the server allows "ship", the website hands it over instead
      item({
        id: "d",
        status: "confirmed",
        next_action: "hand_over",
        actions: ["ship", "delivered", "cancel"],
      }),
      // a pickup: handed over at the shop
      item({
        id: "e",
        status: "confirmed",
        next_action: "hand_over",
        actions: ["delivered", "cancel"],
      }),
    ];
    const out = bulkOf(items, ["a", "b", "c", "d", "e"]);
    expect(out.sel).toHaveLength(5);
    expect(out.canConfirm.map((o) => o.id)).toEqual(["a"]);
    expect(out.canShip.map((o) => o.id)).toEqual(["c"]);
  });

  it("knows what a carrier takes (a confirmed order the website would ship)", () => {
    expect(carrierTakes(item({ status: "confirmed", actions: ["ship"] }))).toBe(true);
    expect(
      carrierTakes(
        item({ status: "confirmed", next_action: "hand_over", actions: ["ship", "delivered"] }),
      ),
    ).toBe(false);
    expect(carrierTakes(item({ status: "shipped", actions: ["delivered"] }))).toBe(false);
    expect(carrierTakes(item({ status: "confirmed", actions: [] }))).toBe(false);
  });

  it("says a card's move with the website's words and test ids", () => {
    expect(moveButton({ action: "confirm", to: "to_prepare" })).toEqual({
      label: "confirm",
      testID: "board-confirm",
    });
    expect(moveButton({ action: "ship", to: "with_carrier" })).toEqual({
      label: "ship",
      testID: "board-ship",
    });
    expect(moveButton({ action: "delivered", to: "awaiting_buyer" })).toEqual({
      label: "handOver",
      testID: "board-hand-over",
    });
  });

  it("adds the next pages of 'Tout le carnet' after the first one, each order once", () => {
    const rows = pagedRows([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }]);
    expect(rows.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(pagedRows([], [])).toEqual([]);
  });

  it("reads a buyer report row's state and month", () => {
    expect(claimStateOf("unanswered")).toBe("unanswered");
    expect(claimStateOf("resolved_by_agreement")).toBe("resolved_by_agreement");
    expect(claimStateOf("something_new")).toBeNull();
    const d = reportMonth("2026-09");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 8, 1]);
  });

  it("keeps the server's moves it knows, in its order", () => {
    expect(movesOf({ actions: ["ship", "delivered", "cancel", "nope"] })).toEqual([
      "ship",
      "delivered",
      "cancel",
    ]);
    expect(movesOf({ actions: null })).toEqual([]);
  });

  it("needs eight digits before sending the WhatsApp confirmation", () => {
    expect(phoneOk("22 333")).toBe(false);
    expect(phoneOk("22 333 444")).toBe(true);
  });

  it("writes a label without any phone or address", () => {
    const text = labelText([item({ buyer_phone_tail: "123" })], (total) => `cash ${total}`);
    expect(text).toBe("TL-1\nRobe lin\nSousse\ncash 89.000");
  });
});

describe("Stock", () => {
  it("names a cell and keeps only typed quantities", () => {
    expect(cellLabel({ colour: "Beige", size: "M" })).toBe("Beige / M");
    expect(cellLabel({})).toBe("—");
    const cells = [
      { options: { size: "S" } },
      { options: { size: "M" } },
      { options: { size: "L" } },
    ];
    expect(receptionCells(cells, { 0: "3", 1: "", 2: "0" })).toEqual([
      { options: { size: "S" }, quantity: 3 },
    ]);
    expect(digits("1a2 3")).toBe("123");
  });
});

describe("Produits", () => {
  it("reads a card's state", () => {
    expect(stateOf({ status: "published", sold_out: true })).toBe("soldOut");
    expect(stateOf({ status: "paused", sold_out: false })).toBe("paused");
    expect(stateOf({ status: "removed", sold_out: false })).toBe("draft");
  });

  it("adds a hashtag once, without its #, within the limit", () => {
    expect(tagFrom(" #lin ", [], 8)).toBe("lin");
    expect(tagFrom("lin", ["lin"], 8)).toBeNull();
    expect(tagFrom("robe", ["a", "b"], 2)).toBeNull();
    expect(tagFrom("  ", [], 8)).toBeNull();
  });

  it("reads typed dates", () => {
    expect(promoEndsOf("2026-10-31")).toBe("2026-10-31T23:59:00Z");
    expect(promoEndsOf("2026-02-30")).toBeNull();
    expect(promoEndsOf("31/10/2026")).toBeNull();
    const iso = releaseIso("2026-10-20 14:30");
    expect(iso).not.toBeNull();
    expect(new Date(iso!).getHours()).toBe(14);
    expect(releaseIso("2026-10-20 25:00")).toBeNull();
    expect(releaseIso("demain")).toBeNull();
  });

  it("reads a typed price and lays out five photo slots", () => {
    expect(priceText("89,5")).toBe("89.5");
    expect(priceText("")).toBeNull();
    expect(photoSlots(["a", "b"])).toEqual(["a", "b", null, null, null]);
  });
});

describe("one accent on the phone", () => {
  it("keeps red for what waits on the store and green for what is finished", () => {
    expect(taskTone("order_to_confirm")).toBe("redText");
    expect(taskTone("dispute_to_answer")).toBe("redText");
    expect(taskTone("order_finished")).toBe("green");
    for (const kind of [
      "order_to_ship",
      "question",
      "review_to_answer",
      "low_stock",
      "call_before",
    ])
      expect(taskTone(kind)).toBe("muted");
    expect(groupTone("tonight")).toBe("redText");
    expect(groupTone("tomorrow")).toBe("muted");
    expect(groupTone("anytime")).toBe("faint");
  });

  it("dots the board: red while the store acts, green once finished, never amber or blue", () => {
    expect(columnTone("to_confirm")).toBe("redText");
    expect(columnTone("to_prepare")).toBe("redText");
    expect(columnTone("with_carrier")).toBe("faint");
    expect(columnTone("awaiting_buyer")).toBe("faint");
    expect(columnTone("done")).toBe("green");
    expect(lineTone("warn")).toBe("text");
    expect(lineTone("ok")).toBe("muted");
    expect(lineTone("")).toBe("muted");
  });

  it("counts the board's filters that are on", () => {
    expect(activeFilters("all", null)).toBe(0);
    expect(activeFilters("market", null)).toBe(1);
    expect(activeFilters("all", "sfax")).toBe(1);
    expect(activeFilters("book", "sfax")).toBe(2);
  });
});
