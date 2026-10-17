import { describe, expect, it } from "vitest";

import { LIST_TABS } from "../data";
import { boardMove, claimFromOrder, confirmedMoves, groupOf, timeLeft } from "../rules";

describe("the time left before an unconfirmed order cancels itself", () => {
  const now = Date.parse("2026-10-16T10:00:00Z");

  it("counts hours and minutes, rounded up to the minute", () => {
    expect(timeLeft("2026-10-17T00:00:00Z", now)).toEqual({ hours: 14, minutes: 0, past: false });
    expect(timeLeft("2026-10-16T12:05:30Z", now)).toEqual({ hours: 2, minutes: 6, past: false });
    expect(timeLeft("2026-10-16T10:00:20Z", now)).toEqual({ hours: 0, minutes: 1, past: false });
  });

  it("says when it is over, and nothing without a deadline", () => {
    expect(timeLeft("2026-10-16T09:59:00Z", now)).toEqual({ hours: 0, minutes: 0, past: true });
    expect(timeLeft(null, now)).toBeNull();
    expect(timeLeft("not a date", now)).toBeNull();
  });
});

describe("a confirmed order's buttons follow its moves and its delivery mode", () => {
  it("a carrier takes it: 'Remis au livreur' only", () => {
    expect(confirmedMoves(["ship", "cancel"], "carrier")).toEqual({
      ship: true,
      handOver: null,
      notPickedUp: false,
      pickupWaits: false,
      cancel: true,
    });
  });

  it("an order of the order book can also be handed over in person", () => {
    expect(confirmedMoves(["ship", "delivered", "cancel"], null)).toMatchObject({
      ship: true,
      handOver: "in_person",
    });
  });

  it("the store's own delivery: never 'Remis au livreur'", () => {
    expect(confirmedMoves(["ship", "delivered", "cancel"], "own")).toMatchObject({
      ship: false,
      handOver: "in_person",
      notPickedUp: false,
    });
  });

  it("a pickup: handed to the buyer, 'Non retiré' once the hold is over", () => {
    expect(confirmedMoves(["delivered", "cancel"], "pickup")).toMatchObject({
      ship: false,
      handOver: "to_buyer",
      notPickedUp: false,
      pickupWaits: true,
    });
    expect(confirmedMoves(["delivered", "not_picked_up", "cancel"], "pickup")).toMatchObject({
      notPickedUp: true,
      pickupWaits: false,
    });
  });
});

describe("a board card dragged to its next column runs its own button", () => {
  it("confirms a Marché order, never an order the buyer confirms on WhatsApp", () => {
    expect(boardMove("to_confirm", { actions: ["confirm", "decline"] })).toEqual({
      action: "confirm",
      to: "to_prepare",
    });
    expect(boardMove("to_confirm", { actions: [] })).toBeNull();
  });

  it("gives a parcel to the carrier, or hands it over in person", () => {
    expect(boardMove("to_prepare", { actions: ["ship", "cancel"], next_action: "ship" })).toEqual({
      action: "ship",
      to: "with_carrier",
    });
    expect(
      boardMove("to_prepare", { actions: ["delivered", "cancel"], next_action: "hand_over" }),
    ).toEqual({ action: "delivered", to: "awaiting_buyer" });
  });

  it("has no move from the columns without a button", () => {
    expect(boardMove("with_carrier", { actions: ["delivered", "returned"] })).toBeNull();
    expect(boardMove("done", { actions: [] })).toBeNull();
  });
});

describe("Mes commandes", () => {
  it("asks the API for the tab's group", () => {
    expect(LIST_TABS).toEqual({
      all: "all",
      toYou: "to_do",
      waiting: "waiting",
      onTheWay: "on_the_way",
      done: "done",
    });
  });

  it("puts an order a store typed for her number with what waits for her", () => {
    expect(
      groupOf({ status: "pending_confirmation", received: false, nextAction: "confirm" }),
    ).toBe("toYou");
  });

  it("opens the claim window from an order, about one side", () => {
    expect(claimFromOrder("0d7f", "store")).toBe("/disputes/new?order=0d7f&about=store");
    expect(claimFromOrder("a b", "company")).toBe("/disputes/new?order=a%20b&about=company");
  });
});
