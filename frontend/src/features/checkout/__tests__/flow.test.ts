import { describe, expect, it } from "vitest";

import type { Basket, BasketGroup } from "../api";
import {
  addableProducts,
  articleCount,
  checkoutReducer,
  checkoutView,
  expectedDay,
  firstStep,
  groupBlocked,
  initialForm,
  modeKey,
  modeUsable,
  nextStepOf,
  NOTE_MAX,
  orderOf,
  pickGroup,
  slipTo,
  storeOff,
  type CheckoutForm,
} from "../flow";

const line = (over: Record<string, unknown> = {}) =>
  ({
    id: "l1",
    quantity: 1,
    missing_options: [],
    in_stock: true,
    options: { size: "m" },
    product: { id: "p1" },
    ...over,
  }) as unknown as BasketGroup["lines"][number];

const group = (id: string, over: Record<string, unknown> = {}) =>
  ({
    store: { profile_id: id, name: `Store ${id}`, slug: id },
    lines: [line()],
    modes: [
      { code: "carrier", fee: "7", delivered: true, delay_days: 2 },
      { code: "pickup", fee: null, delivered: null, delay_days: null },
    ],
    subtotal: "50",
    blocked: null,
    ...over,
  }) as unknown as BasketGroup;

const basket = (...groups: BasketGroup[]) => ({ groups }) as unknown as Basket;

const filled: CheckoutForm = {
  ...initialForm("sfax"),
  open: "confirm",
  picked: "carrier",
  city: "Sakiet Ezzit",
  address: "route de Tunis, km 4",
  recipient: "Amira B.",
  consent: true,
  commitment: true,
};

describe("the ordering page's form", () => {
  it("starts empty with the remembered governorate", () => {
    expect(initialForm("tunis")).toMatchObject({ open: null, governorate: "tunis", note: "" });
    expect(initialForm().governorate).toBeNull();
  });

  it("opens the first step once the basket has loaded, and never moves the buyer after", () => {
    const loaded = checkoutReducer(initialForm(), { type: "loaded", step: "delivery" });
    expect(loaded.open).toBe("delivery");
    const opened = checkoutReducer(loaded, { type: "open", step: "data" });
    expect(checkoutReducer(opened, { type: "loaded", step: "product" }).open).toBe("data");
  });

  it("keeps each typed field and cuts the note at its limit", () => {
    let f = checkoutReducer(initialForm(), { type: "text", field: "city", value: "Sfax" });
    f = checkoutReducer(f, { type: "text", field: "note", value: "x".repeat(NOTE_MAX + 20) });
    f = checkoutReducer(f, { type: "mode", code: "pickup" });
    f = checkoutReducer(f, { type: "governorate", code: "sfax" });
    f = checkoutReducer(f, { type: "consent", on: true });
    f = checkoutReducer(f, { type: "commitment", on: true });
    expect(f).toMatchObject({
      city: "Sfax",
      picked: "pickup",
      governorate: "sfax",
      consent: true,
      commitment: true,
    });
    expect(f.note).toHaveLength(NOTE_MAX);
  });
});

describe("the basket group and the steps", () => {
  it("picks the store's group, else the first one", () => {
    const b = basket(group("a"), group("b"));
    expect(pickGroup(b, "b")?.store.profile_id).toBe("b");
    expect(pickGroup(b, "zz")?.store.profile_id).toBe("a");
    expect(pickGroup(null, "a")).toBeNull();
    expect(pickGroup(basket(), "a")).toBeNull();
  });

  it("opens on the delivery when every line is ready", () => {
    expect(firstStep(group("a"))).toBe("delivery");
    expect(firstStep(group("a", { lines: [line({ missing_options: ["size"] })] }))).toBe("product");
    expect(firstStep(group("a", { lines: [line({ in_stock: false })] }))).toBe("product");
    expect(firstStep(null)).toBe("product");
    expect(nextStepOf("product")).toBe("delivery");
    expect(nextStepOf("confirm")).toBeNull();
  });

  it("names the delivery modes and says which ones reach the governorate", () => {
    expect(modeKey("pickup")).toBe("pickup");
    expect(modeKey("own")).toBe("own");
    expect(modeKey("anything")).toBe("carrier");
    expect(modeUsable({ code: "carrier", delivered: false }, "sfax")).toBe(false);
    expect(modeUsable({ code: "carrier", delivered: false }, null)).toBe(true);
    expect(modeUsable({ code: "pickup", delivered: false }, "sfax")).toBe(true);
  });

  it("says when the store cannot take the order", () => {
    expect(storeOff(group("a", { blocked: "store_paused" }))).toBe(true);
    expect(storeOff(group("a", { blocked: "first_order_pending" }))).toBe(false);
    expect(groupBlocked(group("a", { blocked: "first_order_pending" }))).toBe(true);
    expect(groupBlocked(group("a"))).toBe(false);
  });

  it("counts the articles, the day it arrives and the products still addable", () => {
    expect(
      articleCount(group("a", { lines: [line({ quantity: 2 }), line({ quantity: 3 })] })),
    ).toBe(5);
    expect(expectedDay(0, null)).toBeNull();
    expect(expectedDay(0, 2)?.getTime()).toBe(2 * 86_400_000);
    const list = [
      { id: "p1" },
      { id: "p2", sold_out: true },
      { id: "p3", orderable: false },
      { id: "p4" },
    ];
    expect(addableProducts(list, ["p1"]).map((p) => p.id)).toEqual(["p4"]);
  });
});

describe("what the ordering page shows", () => {
  it("adds the fee of the chosen mode and says what is missing", () => {
    const v = checkoutView(
      { ...initialForm(), open: "delivery", picked: "carrier" },
      group("a"),
      0,
    );
    expect(v.fee).toBe("7");
    expect(v.total).toBe(57);
    expect(v.mode).toBe("carrier");
    expect(v.missing).toBe("governorate");
    expect(v.canContinue).toBe(false);
    expect(v.next).toBe("data");
    expect(v.expected?.getTime()).toBe(2 * 86_400_000);
  });

  it("makes the pick-up free and needs only who comes", () => {
    const v = checkoutView(
      { ...initialForm(), open: "delivery", picked: "pickup", recipient: "Amira" },
      group("a"),
      0,
    );
    expect(v.fee).toBe("0");
    expect(v.total).toBe(50);
    expect(v.state.delivered).toBe(true);
    expect(v.canContinue).toBe(true);
    expect(v.expected).toBeNull();
  });

  it("takes the only mode by itself and opens on the product step by default", () => {
    const one = group("a", { modes: [{ code: "own", fee: "5", delivered: true, delay_days: 1 }] });
    const v = checkoutView(initialForm(), one, 0);
    expect(v.mode).toBe("own");
    expect(v.step).toBe("product");
    expect(v.filled).toBe(3);
  });

  it("lets the buyer confirm only when every step is ready", () => {
    expect(checkoutView(filled, group("a"), 0).canConfirm).toBe(true);
    expect(checkoutView({ ...filled, commitment: false }, group("a"), 0).canConfirm).toBe(false);
    const v = checkoutView(filled, group("a", { blocked: "first_order_pending" }), 0);
    expect(v).toMatchObject({ firstOrder: true, off: false, blocked: true });
    expect(checkoutView(filled, null, 0)).toMatchObject({ total: null, blocked: false });
  });

  it("writes the order the backend receives", () => {
    const body = orderOf({ ...filled, phone2: "", note: "" }, group("a"), "carrier");
    expect(body).toEqual({
      store_profile_id: "a",
      lines: [{ product_id: "p1", options: { size: "m" }, quantity: 1 }],
      delivery: {
        mode: "carrier",
        governorate: "sfax",
        city: "Sakiet Ezzit",
        address: "route de Tunis, km 4",
        recipient: "Amira B.",
        phone2: null,
        note: null,
      },
      consent: true,
      commitment: true,
      basket_line_ids: ["l1"],
    });
    expect(orderOf(filled, group("a"), "pickup").delivery.governorate).toBeNull();
    expect(orderOf(filled, group("a"), null).delivery.mode).toBe("carrier");
  });

  it("fills the slip's address only once something is typed", () => {
    expect(slipTo(initialForm(), "Sfax")).toBeNull();
    expect(slipTo({ ...initialForm(), city: "Sakiet" }, "Sfax")).toEqual({
      recipient: "",
      place: "Sakiet, Sfax",
    });
    expect(slipTo({ ...initialForm(), recipient: "Amira" }, null)).toEqual({
      recipient: "Amira",
      place: "",
    });
  });
});
