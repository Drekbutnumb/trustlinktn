/**
 * The link screens' rules: the website's (web/rules.ts, synced: the same cases as its Vitest
 * file) and the phone's own (logic.ts: route params, the sign-in that comes back, API file links,
 * the trust card's check answers).
 */
import { describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api";

import {
  cardAnswer,
  cardAnswerTone,
  cardCheckFailure,
  cardCheckValue,
  emailToken,
  onApi,
  pendingMove,
  routeParam,
  signInHref,
} from "../logic";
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
} from "../web/rules";

const order = (o: Partial<OrderFacts> = {}): OrderFacts => ({
  status: "pending_confirmation",
  buyer_confirmed: false,
  buyer_answer: null,
  rated: false,
  ...o,
});

const apiError = (status: number, code: string, retry?: number) =>
  new ApiError({ status, code, message: code, retryAfterSeconds: retry ?? null });

describe("the website's rules on the phone", () => {
  it("offers the confirmation while the order still moves, and the answers once it left", () => {
    expect(movesFor(order())).toEqual(["confirm"]);
    expect(movesFor(order({ status: "confirmed", buyer_confirmed: true }))).toEqual([]);
    expect(movesFor(order({ status: "shipped" }))).toEqual(["confirm", "received", "not_received"]);
    expect(movesFor(order({ status: "delivered", buyer_answer: "not_received" }))).toEqual([
      "received",
    ]);
    expect(movesFor(order({ status: "cancelled" }))).toEqual([]);
  });

  it("carries the move through the sign-in and starts the claim from the order", () => {
    expect(orderLinkWithMove("demo-tok", "received")).toBe("/o/demo-tok?do=received");
    expect(claimFromOrderHref("a b")).toBe("/disputes/new?order=a%20b&about=store");
    expect(isOrderMove("pay")).toBe(false);
    expect(canReview(order({ buyer_answer: "received" }))).toBe(true);
    expect(canReview(order({ buyer_answer: "received", rated: true }))).toBe(false);
  });

  it("reads failures and rate limits", () => {
    expect(linkFailure(apiError(404, "not_found"))).toBe("gone");
    expect(linkFailure(apiError(429, "rate_limited"))).toBe("rate_limited");
    expect(linkFailure(apiError(0, "network_error"))).toBe("network_error");
    expect(emailFailure(apiError(400, "email_token_invalid"))).toBe("invalid");
    expect(emailFailure(apiError(422, "invalid_input"))).toBe("invalid");
    expect(errorWord(apiError(403, "not_the_buyer"), ["not_the_buyer"] as const)).toBe(
      "not_the_buyer",
    );
    expect(retryMinutes(apiError(429, "rate_limited", 61))).toBe(2);
  });

  it("names and opens a store as the links show it", () => {
    expect(storeName({ handle: "chic.store.demo", url: "x" })).toBe("@chic.store.demo");
    expect(initialsOf("@chic.store.demo")).toBe("CH");
    expect(storeLinkHref({ platform: "trustlinktn", handle: "atelier", url: "u" })).toBe(
      "/stores/atelier",
    );
    expect(
      storeLinkHref({ platform: "instagram", handle: "chic", url: "instagram.com/chic" }),
    ).toBe("/check?q=instagram.com%2Fchic");
  });
});

describe("the phone's own rules", () => {
  it("reads one decoded route param", () => {
    expect(routeParam("demo-tok")).toBe("demo-tok");
    expect(routeParam(["a%20b", "c"])).toBe("a b");
    expect(routeParam("50%")).toBe("50%");
    expect(routeParam(undefined)).toBe("");
  });

  it("builds the sign-in that comes back, only to a path of the app", () => {
    expect(signInHref("/o/demo-tok?do=confirm")).toBe(
      "/sign-in?next=%2Fo%2Fdemo-tok%3Fdo%3Dconfirm",
    );
    expect(signInHref("/setup")).toBe("/sign-in?next=%2Fsetup");
    expect(signInHref("https://evil.example")).toBe("/sign-in");
    expect(signInHref("//evil.example")).toBe("/sign-in");
    expect(signInHref("/")).toBe("/sign-in");
  });

  it("keeps only a known move from ?do=", () => {
    expect(pendingMove("confirm")).toBe("confirm");
    expect(pendingMove(["not_received"])).toBe("not_received");
    expect(pendingMove("pay")).toBeNull();
    expect(pendingMove(undefined)).toBeNull();
  });

  it("puts the API's file paths on the API's origin", () => {
    expect(onApi("/api/v1/public/cards/x/qr.png", "http://192.168.1.20:8000/")).toBe(
      "http://192.168.1.20:8000/api/v1/public/cards/x/qr.png",
    );
    expect(onApi("https://cdn.example/s.png", "http://h:8000")).toBe("https://cdn.example/s.png");
  });

  it("answers the card check like the website", () => {
    expect(cardCheckValue("  +216 20 123 456 ")).toBe("+216 20 123 456");
    expect(cardCheckValue(" ab ")).toBeNull();
    expect(cardAnswer(true)).toBe("match");
    expect(cardAnswer(false)).toBe("noMatch");
    expect(cardAnswer(null)).toBe("unreadable");
    expect(cardCheckFailure(apiError(404, "not_found"))).toBe("gone");
    expect(cardCheckFailure(apiError(429, "rate_limited"))).toBe("checkRateLimited");
    expect(cardCheckFailure(apiError(422, "invalid_input"))).toBe("unreadable");
    expect(cardCheckFailure(new Error("x"))).toBe("checkFailed");
    expect(cardAnswerTone("match")).toBe("ok");
    expect(cardAnswerTone("noMatch")).toBe("warn");
    expect(cardAnswerTone("checkFailed")).toBe("bad");
  });

  it("reads the e-mail token", () => {
    expect(emailToken(" tok ")).toBe("tok");
    expect(emailToken("")).toBeNull();
    expect(emailToken(undefined)).toBeNull();
    expect(emailToken(["a", "b"])).toBe("a");
  });
});
