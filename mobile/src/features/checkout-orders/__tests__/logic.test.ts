import { describe, expect, it } from "@jest/globals";

import type { Basket, BasketGroup } from "../checkout/api";
import { stepReady, type CheckoutState } from "../checkout/rules";
import { CONTACT_FIELDS, ORDER_GROUPS, ORDER_TABS, STEP_ICONS, STEP_STATUS } from "../data";
import {
  articleCount,
  cashOnTheWay,
  countIn,
  daysUntil,
  expectedDay,
  filterOrders,
  firstStep,
  groupBlocked,
  hoursLeft,
  initials,
  likeOf,
  modeKey,
  nextDays,
  nextStepOf,
  pickGroup,
  statusDot,
  storeOff,
  stubOf,
  timesOf,
  tokenKey,
} from "../logic";
import { STEPS } from "../orders/rules";

const line = (over: Partial<BasketGroup["lines"][number]> = {}) =>
  ({
    id: "l1",
    quantity: 1,
    missing_options: [],
    in_stock: true,
    ...over,
  }) as BasketGroup["lines"][number];
const group = (id: string, over: Partial<BasketGroup> = {}) =>
  ({
    store: { profile_id: id, name: id },
    lines: [line()],
    blocked: null,
    ...over,
  }) as unknown as BasketGroup;
const basket = (...groups: BasketGroup[]) =>
  ({ count: groups.length, phone_masked: null, groups }) as Basket;

describe("the basket and the steps", () => {
  it("picks the store's group, else the first one, else nothing", () => {
    const b = basket(group("a"), group("b"));
    expect(pickGroup(b, "b")?.store.profile_id).toBe("b");
    expect(pickGroup(b, "gone")?.store.profile_id).toBe("a");
    expect(pickGroup(basket(), "a")).toBeNull();
    expect(pickGroup(null, "a")).toBeNull();
  });

  it("opens on the delivery once every line is complete and in stock", () => {
    expect(firstStep(group("a"))).toBe("delivery");
    expect(firstStep(group("a", { lines: [line({ missing_options: ["size"] })] }))).toBe("product");
    expect(firstStep(group("a", { lines: [line({ in_stock: false })] }))).toBe("product");
    expect(firstStep(null)).toBe("product");
  });

  it("walks the four steps in order", () => {
    expect(nextStepOf("product")).toBe("delivery");
    expect(nextStepOf("data")).toBe("confirm");
    expect(nextStepOf("confirm")).toBeNull();
  });

  it("reads unknown delivery modes as the carrier", () => {
    expect(modeKey("pickup")).toBe("pickup");
    expect(modeKey("own")).toBe("own");
    expect(modeKey("colisexpress")).toBe("carrier");
  });

  it("blocks a paused or closed store and a new buyer's second order", () => {
    expect(storeOff({ blocked: "store_paused" })).toBe(true);
    expect(storeOff({ blocked: "first_order_pending" })).toBe(false);
    expect(groupBlocked({ blocked: "first_order_pending" })).toBe(true);
    expect(groupBlocked({ blocked: "store_closed" })).toBe(true);
    expect(groupBlocked({ blocked: "options_missing" })).toBe(false);
    expect(groupBlocked({ blocked: null })).toBe(false);
  });

  it("counts articles and the expected day of a mode", () => {
    expect(articleCount({ lines: [line({ quantity: 2 }), line({ quantity: 3 })] })).toBe(5);
    expect(expectedDay(0, 2)?.getTime()).toBe(2 * 86_400_000);
    expect(expectedDay(0, null)).toBeNull();
  });

  it("keeps the website's rules: confirm needs the commitment and the first three steps", () => {
    const s: CheckoutState = {
      lines: [{ optionsComplete: true, quantity: 1, inStock: true }],
      mode: "pickup",
      governorate: null,
      city: "",
      address: "",
      recipient: "Amira",
      delivered: true,
      consent: true,
      commitment: false,
    };
    expect(stepReady("confirm", s)).toBe(false);
    expect(stepReady("confirm", { ...s, commitment: true })).toBe(true);
  });
});

describe("the orders", () => {
  const rows = [
    {
      id: "1",
      reference: "TL-1",
      status: "delivered",
      buyer_answer: null,
      next_action: "answer_received",
      total: "10.000",
      store: { name: "Chic" },
      lines_summary: { first_name: "Robe" },
    },
    {
      id: "2",
      reference: "TL-2",
      status: "shipped",
      buyer_answer: null,
      next_action: null,
      total: "25.500",
      store: { name: "Mode Sfax" },
      lines_summary: { first_name: "Sac" },
    },
    {
      id: "3",
      reference: "TL-3",
      status: "confirmed",
      buyer_answer: null,
      next_action: null,
      total: "4.500",
      store: { name: "Dar Rayhana" },
      lines_summary: { first_name: "Savon" },
    },
    {
      id: "4",
      reference: "TL-4",
      status: "delivered",
      buyer_answer: "received",
      next_action: null,
      total: "99.000",
      store: { name: "Chic" },
      lines_summary: { first_name: "Jupe" },
    },
    {
      id: "5",
      reference: "TL-5",
      status: "pending_confirmation",
      buyer_answer: null,
      next_action: "cancel_possible",
      total: "7.000",
      store: { name: "Tech" },
      lines_summary: { first_name: "Coque" },
    },
  ];

  it("reads an order as the website's rules do", () => {
    expect(likeOf(rows[3])).toEqual({ status: "delivered", received: true, nextAction: null });
  });

  it("groups, counts and sums the cash on the way", () => {
    expect(countIn(rows, "toYou")).toBe(1);
    expect(countIn(rows, "onTheWay")).toBe(3); // cancelling is possible, never owed
    expect(countIn(rows, "done")).toBe(1);
    expect(cashOnTheWay(rows)).toBeCloseTo(37);
  });

  it("filters by tab and by a product, a store or a number", () => {
    expect(filterOrders(rows, "all", "").length).toBe(5);
    expect(filterOrders(rows, "toYou", "").map((o) => o.id)).toEqual(["1"]);
    expect(filterOrders(rows, "all", "chic").map((o) => o.id)).toEqual(["1", "4"]);
    expect(filterOrders(rows, "all", " tl-3 ").map((o) => o.id)).toEqual(["3"]);
    expect(filterOrders(rows, "done", "sac")).toEqual([]);
  });

  it("puts the steps' times, and 'received' when the buyer said so", () => {
    expect(
      timesOf({
        steps: [{ status: "confirmed", at: "2026-10-01T09:00:00Z" }],
        buyer_answer: "received",
        last_event: { at: "2026-10-03T10:00:00Z" },
      }),
    ).toEqual({ confirmed: "2026-10-01T09:00:00Z", received: "2026-10-03T10:00:00Z" });
    expect(timesOf({ steps: null })).toEqual({});
  });

  it("counts the days to the expected day; none when past or unknown", () => {
    const today = new Date(2026, 9, 16, 9);
    expect(daysUntil("2026-10-16", today)).toBe(0);
    expect(daysUntil("2026-10-17", today)).toBe(1);
    expect(daysUntil("2026-10-20", today)).toBe(4);
    expect(daysUntil("2026-10-10", today)).toBeNull();
    expect(daysUntil(null, today)).toBeNull();
  });

  it("chooses the parcel label's day and tone", () => {
    expect(stubOf("delivered", "2026-10-02", null)).toEqual({
      label: "delivered",
      tone: "warn",
      iso: "2026-10-02",
    });
    expect(stubOf("shipped", "2026-10-02", null).tone).toBe("red");
    expect(stubOf("received", "2026-10-02", "2026-10-03T08:00:00Z").iso).toBe(
      "2026-10-03T08:00:00Z",
    );
    expect(stubOf("placed", null, null)).toEqual({ label: "expected", tone: "faint", iso: null });
  });

  it("colours the status dot from tokens", () => {
    expect(statusDot("shipped", false)).toBe("blue");
    expect(statusDot("delivered", false)).toBe("amber");
    expect(statusDot("delivered", true)).toBe("amber");
    expect(statusDot("received", false)).toBe("mint");
    expect(statusDot("cancelled", false)).toBe("faint");
  });

  it("lists the days from tomorrow", () => {
    const base = Date.UTC(2026, 9, 16, 12);
    expect(nextDays(base, 3)).toEqual(["2026-10-17", "2026-10-18", "2026-10-19"]);
  });

  it("counts the hours left to confirm, never below zero", () => {
    const now = Date.UTC(2026, 9, 16, 10);
    expect(hoursLeft("2026-10-17T00:00:00Z", now)).toBe(14);
    expect(hoursLeft("2026-10-16T09:00:00Z", now)).toBe(0);
    expect(hoursLeft(null, now)).toBeNull();
    expect(hoursLeft("nope", now)).toBeNull();
  });
});

describe("small helpers", () => {
  it("makes initials and token keys", () => {
    expect(initials("Atelier Bois Sousse")).toBe("AB");
    expect(initials("@chic")).toBe("CH");
    expect(initials("")).toBe("");
    expect(tokenKey("--tier-one")).toBe("tierOne");
  });

  it("keeps one entry per route step and the lists' shapes", () => {
    expect(STEP_ICONS).toHaveLength(STEPS.length);
    expect(STEP_STATUS).toHaveLength(STEPS.length);
    expect(ORDER_TABS).toEqual(["all", ...ORDER_GROUPS]);
    expect(CONTACT_FIELDS).toEqual(["phone", "address"]);
  });
});
