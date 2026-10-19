import { describe, expect, it } from "vitest";

import {
  buyerTodo,
  daysUntil,
  likeOf,
  ORDER_UI,
  orderUiReducer,
  orderView,
  receiptIssuable,
  routeNow,
  statusDot,
  storeFactLines,
  storeStep,
  storeTodo,
  stubOf,
  timesOf,
} from "../flow";

const order = (over: Record<string, unknown> = {}) => ({
  status: "pending_confirmation",
  buyer_answer: null,
  next_action: null,
  can_cancel: false,
  expected_on: "2026-10-21",
  steps: [{ status: "placed", at: "2026-10-19T10:00:00Z" }],
  last_event: { at: "2026-10-20T09:00:00Z" },
  lines: [{ quantity: 1 }],
  total: "57",
  subtotal: null,
  fee: "7",
  ...over,
});

describe("one order, as both sides read it", () => {
  it("reads the order's state", () => {
    expect(likeOf({ status: "delivered", buyer_answer: "received", next_action: null })).toEqual({
      status: "delivered",
      received: true,
      nextAction: null,
    });
  });

  it("keeps the time of each step, and the received one from the last event", () => {
    expect(timesOf(order({ buyer_answer: "received" }))).toEqual({
      placed: "2026-10-19T10:00:00Z",
      received: "2026-10-20T09:00:00Z",
    });
    expect(timesOf({})).toEqual({});
  });

  it("counts the days until the expected day, never in the past", () => {
    const today = new Date(2026, 9, 19, 9);
    expect(daysUntil("2026-10-19", today)).toBe(0);
    expect(daysUntil("2026-10-21", today)).toBe(2);
    expect(daysUntil("2026-10-18", today)).toBeNull();
    expect(daysUntil(null, today)).toBeNull();
  });

  it("chooses the day stub and the status dot", () => {
    expect(stubOf("delivered", "2026-10-21", null)).toEqual({
      label: "delivered",
      tone: "warn",
      iso: "2026-10-21",
    });
    expect(stubOf("shipped", "2026-10-21", null).tone).toBe("red");
    expect(stubOf("received", "2026-10-21", "2026-10-20").iso).toBe("2026-10-20");
    expect(stubOf("placed", null, null)).toEqual({ label: "expected", tone: "faint", iso: null });
    expect(statusDot("shipped", false)).toBe("blue");
    expect(statusDot("delivered", false)).toBe("amber");
    expect(statusDot("delivered", true)).toBe("amber");
    expect(statusDot("received", false)).toBe("mint");
    expect(statusDot("cancelled", false)).toBe("faint");
  });

  it("says which step is done and which one comes", () => {
    expect(routeNow(likeOf({ status: "confirmed" }))).toEqual({
      done: "confirmed",
      next: "shipped",
    });
    expect(routeNow(likeOf({ status: "pending_confirmation" }))).toEqual({
      done: "placed",
      next: "confirmed",
    });
    expect(routeNow(likeOf({ status: "delivered", buyer_answer: "received" }))).toEqual({
      done: "home",
      next: null,
    });
    expect(routeNow(likeOf({ status: "cancelled" }))).toBeNull();
    expect(receiptIssuable("shipped")).toBe(true);
    expect(receiptIssuable("pending_confirmation")).toBe(false);
  });

  it("builds the order's view for the buyer and for the store", () => {
    const today = new Date(2026, 9, 19, 9);
    const buyer = orderView(order({ status: "shipped" }), false, today);
    expect(buyer).toMatchObject({
      sentence: "shipped",
      dueDays: 2,
      dot: "blue",
      prepare: true,
      urgent: true,
      oneProduct: true,
      subtotal: 50,
    });
    expect(buyer.stub.label).toBe("arrives");
    const store = orderView(order({ status: "shipped" }), true, today);
    expect(store).toMatchObject({ prepare: false, urgent: true });
    expect(orderView(order({ status: "received" }), true, today).urgent).toBe(false);
    expect(orderView(order({ status: "cancelled", can_cancel: true }), false, today).urgent).toBe(
      true,
    );
    expect(
      orderView(order({ subtotal: "40", lines: [{ quantity: 2 }] }), false, today),
    ).toMatchObject({ subtotal: "40", oneProduct: false });
  });
});

describe("what each side may do now", () => {
  it("gives the buyer one thing to do, in order", () => {
    expect(buyerTodo({ status: "x", next_action: "confirm", can_cancel: true }).kind).toBe(
      "confirm",
    );
    expect(buyerTodo({ status: "pending_confirmation", can_cancel: true }).kind).toBe("cancel");
    expect(buyerTodo({ status: "delivered", next_action: "answer_received" }).kind).toBe(
      "received",
    );
    expect(buyerTodo({ status: "delivered", next_action: "answer_as_pictured" }).kind).toBe(
      "asPictured",
    );
    expect(buyerTodo({ status: "shipped" })).toEqual({
      kind: "onTheWay",
      prepare: true,
      anotherDay: null,
    });
    expect(buyerTodo({ status: "confirmed", another_day: { day: "2026-10-23" } })).toEqual({
      kind: "onTheWay",
      prepare: false,
      anotherDay: "2026-10-23",
    });
    expect(buyerTodo({ status: "delivered", buyer_answer: "received" })).toEqual({
      kind: "review",
      reviewed: false,
    });
    expect(buyerTodo({ status: "delivered", buyer_answer: "received", rated: true })).toEqual({
      kind: "review",
      reviewed: true,
    });
    expect(buyerTodo({ status: "delivered", buyer_answer: "received" }, true)).toEqual({
      kind: "review",
      reviewed: true,
    });
    expect(buyerTodo({ status: "cancelled" }).kind).toBe("wait");
  });

  it("gives the store its step", () => {
    expect(storeStep({ status: "shipped" })).toEqual({ kind: "shipped" });
    expect(storeStep({ status: "pending_confirmation" })).toEqual({ kind: "confirm" });
    expect(
      storeStep({ status: "confirmed", actions: ["delivered"], delivery: { mode: "pickup" } }),
    ).toEqual({
      kind: "confirmed",
      mode: "pickup",
      moves: {
        ship: false,
        handOver: "to_buyer",
        notPickedUp: false,
        pickupWaits: true,
        cancel: false,
      },
    });
    expect(storeStep({ status: "confirmed", actions: ["ship", "cancel"] })).toMatchObject({
      mode: null,
      moves: { ship: true, cancel: true },
    });
    expect(storeStep({ status: "received", next_action: "answer_how_it_went" })).toEqual({
      kind: "howItWent",
    });
    expect(storeStep({ status: "returned", tracking: { carrier_code: "colis" } })).toEqual({
      kind: "report",
      company: true,
    });
    expect(storeStep({ status: "refused" })).toEqual({ kind: "report", company: false });
    expect(storeStep({ status: "delivered" })).toEqual({ kind: "wait", awaitBuyer: true });
    expect(storeStep({ status: "delivered", buyer_answer: "received" })).toEqual({
      kind: "wait",
      awaitBuyer: false,
    });
  });

  it("shows the buyer's other day only while the order is on its way", () => {
    const proposal = { day: "2026-10-23", note: "le soir" };
    expect(storeTodo({ status: "confirmed", another_day: proposal }).proposal).toEqual(proposal);
    expect(storeTodo({ status: "delivered", another_day: proposal }).proposal).toBeNull();
    expect(storeTodo({ status: "shipped" }).proposal).toBeNull();
  });
});

describe("the order page's own state", () => {
  it("tracks a running action, its failure and the numbers shown", () => {
    let ui = orderUiReducer(ORDER_UI, { type: "failed", notice: "old" });
    ui = orderUiReducer(ui, { type: "start" });
    expect(ui).toMatchObject({ busy: true, notice: null });
    expect(orderUiReducer(ui, { type: "done" }).busy).toBe(false);
    expect(orderUiReducer(ui, { type: "failed", notice: "no" })).toMatchObject({
      busy: false,
      notice: "no",
    });
    ui = orderUiReducer(ui, { type: "tracking", value: "CX-1" });
    ui = orderUiReducer(ui, { type: "shown", field: "phone", value: "+21698100300" });
    expect(ui).toMatchObject({ tracking: "CX-1", shown: { phone: "+21698100300" } });
    expect(ORDER_UI.shown).toEqual({});
  });

  it("turns the store's facts into lines", () => {
    const base = { orders: { finished_total: 12 }, as_pictured: { answered: 0, yes: 0 } };
    expect(storeFactLines({ ...base, reply_hours: null })).toEqual({
      finished: 12,
      reply: { unit: "none" },
      pictured: null,
    });
    expect(storeFactLines({ ...base, reply_hours: 0.001 }).reply).toEqual({
      unit: "minutes",
      n: 1,
    });
    expect(storeFactLines({ ...base, reply_hours: 0.5 }).reply).toEqual({ unit: "minutes", n: 30 });
    expect(
      storeFactLines({ ...base, reply_hours: 3.4, as_pictured: { answered: 5, yes: 4 } }),
    ).toEqual({ finished: 12, reply: { unit: "hours", n: 3 }, pictured: { answered: 5, yes: 4 } });
  });
});
