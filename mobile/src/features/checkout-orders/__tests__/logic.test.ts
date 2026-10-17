import { describe, expect, it } from "@jest/globals";

import type { Basket, BasketGroup } from "../checkout/api";
import {
  ADDRESS_MIN,
  defaultMode,
  hoursGroups,
  missingOf,
  stepReady,
  STEPS as CHECKOUT_STEPS,
  type CheckoutState,
} from "../checkout/rules";
import {
  CONTACT_FIELDS,
  ORDER_GROUPS,
  ORDER_TABS,
  QUANTITY_MAX,
  RECEIPT_STATES,
  STEP_ICONS,
  STEP_STATUS,
} from "../data";
import {
  addableProducts,
  appendOlder,
  articleCount,
  daysUntil,
  expectedDay,
  factChips,
  firstStep,
  groupBlocked,
  initials,
  isHero,
  leftWordsOf,
  likeOf,
  modeKey,
  modeUsable,
  nextDays,
  nextStepOf,
  pickGroup,
  receiptIssuable,
  routeNow,
  sectionsOf,
  statusDot,
  storeOff,
  stubOf,
  timesOf,
  tokenKey,
} from "../logic";
import { LIST_TABS } from "../orders/data";
import { claimFromOrder, confirmedMoves, STEPS, timeLeft } from "../orders/rules";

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

  it("offers only the store's other products one can still add", () => {
    const list = [
      { id: "p1" }, // already in the order
      { id: "p2", sold_out: true },
      { id: "p3", orderable: false },
      { id: "p4", sold_out: false, orderable: true },
      { id: "p5" },
    ];
    expect(addableProducts(list, ["p1"]).map((p) => p.id)).toEqual(["p4", "p5"]);
    expect(addableProducts([], ["p1"])).toEqual([]);
  });

  it("shows the shop's week for a pick-up as runs of days", () => {
    const day = [["10:00", "18:00"]];
    expect(hoursGroups({ mon: day, tue: day, sat: [["10:00", "13:00"]] })).toEqual([
      { from: "mon", to: "tue", ranges: ["10:00–18:00"] },
      { from: "sat", to: "sat", ranges: ["10:00–13:00"] },
    ]);
    expect(hoursGroups(null)).toEqual([]);
  });

  it("holds a store's single way to deliver (the website's defaultMode), greyed where it does not go", () => {
    const carrier = { code: "carrier", delivered: true };
    // the rehearsal's Chic Store: one mode, nothing to pick
    expect(defaultMode([carrier])).toBe("carrier");
    // several: the buyer picks
    expect(defaultMode([carrier, { code: "pickup" }])).toBeNull();
    expect(defaultMode([])).toBeNull();
    // the card of a mode that does not reach the governorate is greyed (a pick-up never is)
    expect(modeUsable({ code: "carrier", delivered: false }, "tozeur")).toBe(false);
    expect(modeUsable({ code: "carrier", delivered: null }, null)).toBe(true);
    expect(modeUsable({ code: "pickup", delivered: null }, "tozeur")).toBe(true);
  });

  it("never leaves a greyed button silent: the first thing missing, none once ready", () => {
    const ready: CheckoutState = {
      lines: [{ optionsComplete: true, quantity: 1, inStock: true }],
      mode: "carrier",
      governorate: "sfax",
      city: "Sfax",
      address: "12 rue Habib Maazoun",
      recipient: "Amira",
      delivered: true,
      consent: true,
      commitment: true,
    };
    expect(missingOf("delivery", { ...ready, mode: null, delivered: false })).toBe("mode");
    // empty: "write it"; begun but under the server's minimum (5): "too short"
    expect(missingOf("delivery", { ...ready, address: "" })).toBe("address");
    expect(missingOf("delivery", { ...ready, address: "rue" })).toBe("addressShort");
    expect(missingOf("delivery", { ...ready, address: "1 rue" })).toBeNull();
    expect(ADDRESS_MIN).toBe(5);
    expect(missingOf("delivery", { ...ready, delivered: false })).toBe("notDelivered");
    expect(missingOf("data", { ...ready, consent: false })).toBe("consent");
    const gaps: Partial<CheckoutState>[] = [
      {},
      { mode: null },
      { mode: "pickup", city: "", address: "" },
      { mode: "pickup", recipient: "A" },
      { governorate: null },
      { delivered: false },
      { city: "S" },
      { address: "rue " },
      { recipient: " " },
      { lines: [] },
      { lines: [{ optionsComplete: false, quantity: 1, inStock: true }] },
      { lines: [{ optionsComplete: true, quantity: 1, inStock: false }] },
      { consent: false },
      { commitment: false },
    ];
    for (const gap of gaps)
      for (const step of CHECKOUT_STEPS) {
        const s = { ...ready, ...gap };
        expect([step, gap, missingOf(step, s) === null]).toEqual([step, gap, stepReady(step, s)]);
      }
  });

  it("keeps a basket line between one and the API's limit", () => {
    expect(QUANTITY_MAX).toBe(99);
  });
});

describe("the orders", () => {
  const rows = [
    { id: "1", status: "delivered", buyer_answer: null, next_action: "answer_received" },
    { id: "2", status: "shipped", buyer_answer: null, next_action: null },
    { id: "3", status: "pending_confirmation", buyer_answer: null, next_action: "confirm" },
    { id: "4", status: "delivered", buyer_answer: "received", next_action: null },
    { id: "5", status: "pending_confirmation", buyer_answer: null, next_action: "cancel_possible" },
  ];

  it("reads an order as the website's rules do", () => {
    expect(likeOf(rows[3])).toEqual({ status: "delivered", received: true, nextAction: null });
  });

  it("says where an order stands as the step done and the one awaited, never as already done", () => {
    const at = (status: string, received = false) =>
      routeNow({ status, received, nextAction: null });
    // just placed: placed, then the store's confirmation (not "Confirmée · en cours")
    expect(at("pending_confirmation")).toEqual({ done: "placed", next: "confirmed" });
    expect(at("confirmed")).toEqual({ done: "confirmed", next: "shipped" });
    expect(at("shipped")).toEqual({ done: "shipped", next: "on_the_way" });
    expect(at("delivered")).toEqual({ done: "on_the_way", next: "home" });
    expect(at("delivered", true)).toEqual({ done: "home", next: null });
    expect(at("cancelled")).toBeNull();
  });

  it("groups 'Toutes' and puts an order a store typed for her in 'À vous'", () => {
    expect(sectionsOf(rows, "all").map((s) => [s.key, s.data.map((o) => o.id)])).toEqual([
      ["toYou", ["1", "3"]],
      ["waiting", ["5"]], // not shipped yet: the store's move (cancelling is possible, never owed)
      ["onTheWay", ["2"]], // shipped only
      ["done", ["4"]],
    ]);
  });

  it("never counts an order the store has not shipped as 'En route' (the API's groups)", () => {
    const group = (status: string, next: string | null = null, answer: string | null = null) =>
      sectionsOf([{ id: "x", status, buyer_answer: answer, next_action: next }], "all")[0]?.key;
    expect(group("pending_confirmation", "cancel_possible")).toBe("waiting");
    expect(group("confirmed")).toBe("waiting");
    expect(group("shipped")).toBe("onTheWay");
    // delivered with nothing left to answer: finished, never still on the way
    expect(group("delivered")).toBe("done");
    expect(group("delivered", "answer_received")).toBe("toYou");
  });

  it("shows a group tab's rows in one section, as the server gave them", () => {
    expect(sectionsOf(rows.slice(0, 2), "toYou")).toEqual([
      { key: "toYou", data: rows.slice(0, 2) },
    ]);
    expect(sectionsOf([], "done")).toEqual([]);
    expect(sectionsOf([], "all")).toEqual([]);
  });

  it("asks the API for each tab's group", () => {
    expect(ORDER_TABS).toEqual(["all", "toYou", "waiting", "onTheWay", "done"]);
    expect(ORDER_TABS.map((k) => LIST_TABS[k])).toEqual([
      "all",
      "to_do",
      "waiting",
      "on_the_way",
      "done",
    ]);
  });

  it("adds an older page without an order twice", () => {
    const a = [{ id: "1" }, { id: "2" }];
    expect(appendOlder(a, [{ id: "2" }, { id: "3" }]).map((o) => o.id)).toEqual(["1", "2", "3"]);
    expect(appendOlder(a, [])).toEqual(a);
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
});

describe("the deadline to confirm", () => {
  const now = Date.UTC(2026, 9, 16, 10);

  it("counts down from confirm_by, rounded up to the minute", () => {
    expect(timeLeft("2026-10-17T00:00:00Z", now)).toEqual({ hours: 14, minutes: 0, past: false });
    expect(timeLeft("2026-10-16T10:34:10Z", now)).toEqual({ hours: 0, minutes: 35, past: false });
    expect(timeLeft("2026-10-16T09:00:00Z", now)?.past).toBe(true);
    expect(timeLeft(null, now)).toBeNull();
  });

  it("says what is left in hours, minutes or both", () => {
    expect(leftWordsOf({ hours: 14, minutes: 0 })).toEqual({ key: "h", values: { h: 14 } });
    expect(leftWordsOf({ hours: 0, minutes: 35 })).toEqual({ key: "m", values: { m: 35 } });
    expect(leftWordsOf({ hours: 2, minutes: 5 })).toEqual({
      key: "hm",
      values: { h: 2, m: "05" },
    });
  });
});

describe("the store's moves on a confirmed order", () => {
  it("hands a carrier's parcel to the courier, never a pick-up or the store's own delivery", () => {
    const all = ["ship", "delivered", "cancel"];
    expect(confirmedMoves(all, "colisexpress")).toMatchObject({
      ship: true,
      handOver: "in_person",
      cancel: true,
    });
    expect(confirmedMoves(all, "own")).toMatchObject({ ship: false, handOver: "in_person" });
    expect(confirmedMoves(all, "pickup")).toMatchObject({
      ship: false,
      handOver: "to_buyer",
      notPickedUp: false,
      pickupWaits: true,
    });
    expect(confirmedMoves(["delivered", "not_picked_up"], "pickup")).toMatchObject({
      notPickedUp: true,
      pickupWaits: false,
      cancel: false,
    });
  });

  it("issues a receipt once the order is confirmed, shipped or delivered", () => {
    for (const s of RECEIPT_STATES) expect(receiptIssuable(s)).toBe(true);
    expect(receiptIssuable("pending_confirmation")).toBe(false);
    expect(receiptIssuable("cancelled")).toBe(false);
  });
});

describe("links from an order", () => {
  it("opens the claim window with the order and who it is about", () => {
    expect(claimFromOrder("o 1", "company")).toBe("/disputes/new?order=o%201&about=company");
    expect(claimFromOrder("o1", "store")).toBe("/disputes/new?order=o1&about=store");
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

describe("Mes commandes' head", () => {
  it("reads the facts as four chips, a zero as nothing to do", () => {
    const chips = factChips({
      to_do: 0,
      waiting: 3,
      on_the_way: 4,
      to_pay_on_delivery: "432.000",
    });
    expect(chips.map((c) => c.key)).toEqual(["toYou", "waiting", "onTheWay", "cash"]);
    expect(chips[0]).toEqual({ key: "toYou", value: 0, zero: true, hot: false });
    // what waits for the store is never red: nothing to do on her side
    expect(chips[1]).toEqual({ key: "waiting", value: 3, zero: false, hot: false });
    expect(chips[2]).toEqual({ key: "onTheWay", value: 4, zero: false, hot: false });
    expect(chips[3]).toEqual({ key: "cash", value: 432, zero: false, hot: false });
    const quiet = { to_do: 2, waiting: 0, on_the_way: 0, to_pay_on_delivery: 0 };
    expect(factChips(quiet)[0].hot).toBe(true);
    expect(factChips(quiet)[1].zero).toBe(true);
    expect(factChips(quiet)[3].zero).toBe(true);
    // not known yet: no zero words, no red
    expect(factChips(null).every((c) => c.value === null && !c.zero && !c.hot)).toBe(true);
  });

  it("leads the list with its first open order", () => {
    expect(isHero(0, 0, "toYou")).toBe(true);
    expect(isHero(0, 0, "onTheWay")).toBe(true);
    expect(isHero(0, 1, "onTheWay")).toBe(false);
    expect(isHero(1, 0, "onTheWay")).toBe(false);
    expect(isHero(0, 0, "done")).toBe(false);
  });
});
