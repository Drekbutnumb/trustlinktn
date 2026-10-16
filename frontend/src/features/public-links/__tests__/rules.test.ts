import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";

import {
  canReview,
  claimFromOrderHref,
  emailFailure,
  errorWord,
  initialsOf,
  isOrderMove,
  linkFailure,
  movesFor,
  orderLinkWithMove,
  retryMinutes,
  storeLinkHref,
  storeName,
  type OrderFacts,
} from "../rules";

const order = (o: Partial<OrderFacts> = {}): OrderFacts => ({
  status: "pending_confirmation",
  buyer_confirmed: false,
  buyer_answer: null,
  rated: false,
  ...o,
});

const apiError = (status: number, code: string, retry?: number) =>
  new ApiError({ status, code, message: code, retryAfterSeconds: retry ?? null });

describe("movesFor", () => {
  it("offers the confirmation while the order still moves and the buyer has not confirmed", () => {
    expect(movesFor(order())).toEqual(["confirm"]);
    expect(movesFor(order({ status: "confirmed" }))).toEqual(["confirm"]);
    expect(movesFor(order({ status: "confirmed", buyer_confirmed: true }))).toEqual([]);
  });

  it("offers received / not received once the parcel left", () => {
    expect(movesFor(order({ status: "shipped", buyer_confirmed: true }))).toEqual([
      "received",
      "not_received",
    ]);
    // delivered by the store but never confirmed: "Je l'ai reçue" confirms too
    expect(movesFor(order({ status: "delivered" }))).toEqual(["received", "not_received"]);
    expect(movesFor(order({ status: "shipped" }))).toEqual(["confirm", "received", "not_received"]);
  });

  it("keeps 'received' after 'not received' (received wins) and nothing once received", () => {
    const told = order({
      status: "delivered",
      buyer_confirmed: true,
      buyer_answer: "not_received",
    });
    expect(movesFor(told)).toEqual(["received"]);
    expect(movesFor({ ...told, buyer_answer: "received" })).toEqual([]);
  });

  it("offers nothing on a cancelled or finished order", () => {
    expect(movesFor(order({ status: "cancelled" }))).toEqual([]);
    expect(movesFor(order({ status: "returned", buyer_confirmed: true }))).toEqual([]);
    expect(movesFor(order({ status: "refused", buyer_confirmed: true }))).toEqual([]);
  });
});

describe("the order link's paths", () => {
  it("carries the move through the sign-in and starts the claim from the order", () => {
    expect(orderLinkWithMove("demo-tok")).toBe("/o/demo-tok");
    expect(orderLinkWithMove("demo-tok", "received")).toBe("/o/demo-tok?do=received");
    expect(claimFromOrderHref("a b")).toBe("/disputes/new?order=a%20b&about=store");
    expect(isOrderMove("confirm")).toBe(true);
    expect(isOrderMove("pay")).toBe(false);
    expect(isOrderMove(null)).toBe(false);
  });

  it("offers the review only after 'received', once", () => {
    expect(canReview(order({ buyer_answer: "received" }))).toBe(true);
    expect(canReview(order({ buyer_answer: "received", rated: true }))).toBe(false);
    expect(canReview(order({ buyer_answer: "not_received" }))).toBe(false);
  });
});

describe("errors", () => {
  it("reads a link that cannot be opened", () => {
    expect(linkFailure(apiError(404, "not_found"))).toBe("gone");
    expect(linkFailure(apiError(429, "rate_limited"))).toBe("rate_limited");
    expect(linkFailure(apiError(0, "network_error"))).toBe("network_error");
    expect(linkFailure(apiError(500, "internal_error"))).toBe("failed");
    expect(linkFailure(new Error("x"))).toBe("failed");
  });

  it("tells a dead e-mail link from a failure", () => {
    expect(emailFailure(apiError(400, "email_token_invalid"))).toBe("invalid");
    expect(emailFailure(apiError(422, "invalid_input"))).toBe("invalid");
    expect(emailFailure(apiError(0, "network_error"))).toBe("network_error");
    expect(emailFailure(apiError(500, "internal_error"))).toBe("failed");
  });

  it("words only the codes the page knows", () => {
    const known = ["not_the_buyer", "order_cancelled"] as const;
    expect(errorWord(apiError(403, "not_the_buyer"), known)).toBe("not_the_buyer");
    expect(errorWord(apiError(400, "something_new"), known)).toBe("failed");
    expect(errorWord("boom", known)).toBe("failed");
  });

  it("rounds the wait of a rate limit up to minutes", () => {
    expect(retryMinutes(apiError(429, "rate_limited", 61))).toBe(2);
    expect(retryMinutes(apiError(429, "rate_limited", 5))).toBe(1);
    expect(retryMinutes(apiError(429, "rate_limited"))).toBeNull();
  });
});

describe("the store as a link shows it", () => {
  it("names it by its handle, else its link", () => {
    expect(
      storeName({ handle: "chic.store.demo", url: "https://instagram.com/chic.store.demo" }),
    ).toBe("@chic.store.demo");
    expect(storeName({ handle: null, url: "https://www.tayara.tn/shop/x/" })).toBe(
      "www.tayara.tn/shop/x",
    );
    expect(initialsOf("@chic.store.demo")).toBe("CH");
    expect(initialsOf("@")).toBe("··");
  });

  it("opens a store born here on its page, any other in Vérifier", () => {
    expect(
      storeLinkHref({
        platform: "trustlinktn",
        handle: "atelier",
        url: "https://trustlink.tn/stores/atelier",
      }),
    ).toBe("/stores/atelier");
    expect(
      storeLinkHref({ platform: "instagram", handle: "chic", url: "instagram.com/chic" }),
    ).toBe("/check?q=instagram.com%2Fchic");
  });
});
