// @vitest-environment node
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import { authStore } from "../../auth/session";
import { ApiError } from "../errors";
import {
  TIERS,
  asTier,
  isTier,
  lookupPhone,
  lookupStore,
  type PhoneLookup,
  type SideFacts,
  type StoreLookup,
  type Tier,
} from "../lookup";
import { REFRESH_PATH } from "../refresh";
import { STORE_LOOKUP, envelope, json, routedFetch } from "./helpers";

// The helpers use the app-wide `api` (default origin outside the browser) and the
// app-wide store; the fetch global is stubbed per test.
beforeEach(() => {
  authStore.reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  authStore.reset();
});

describe("lookupStore", () => {
  it("posts the link in the body and returns the store facts", async () => {
    const net = routedFetch({ "/api/v1/lookup/store": () => json(200, STORE_LOOKUP) });
    vi.stubGlobal("fetch", net.fetch);

    const facts = await lookupStore("  https://instagram.com/demo.store  ");

    expect(net.calls).toHaveLength(1);
    const request = net.calls[0];
    expect(request.method).toBe("POST");
    expect(request.url).toBe("http://127.0.0.1:8000/api/v1/lookup/store");
    expect(request.headers.get("content-type")).toBe("application/json");
    // The link travels in the body only, never in the URL.
    await expect(request.json()).resolves.toEqual({ url: "https://instagram.com/demo.store" });

    expect(facts.kind).toBe("store");
    expect(facts.display).toBe("instagram.com/demo.store");
    expect(facts.claims_by_buyers.tier).toBe("multiple_reports");
    expect(facts.claims_by_buyers.under_review_by_type).toEqual({ not_delivered: 1 });
    expect(facts.store?.previous_handles).toEqual(["old.store"]);
    expect(facts.photos?.also_on_other_stores).toBe(3);
    expect(facts.commerce?.orders_delivered_confirmed).toBe(4);
    expect(facts.link_unresolved).toBe(false);
    // Optional schema fields are normalised to null.
    expect(facts.claims_as_delivery).toBeNull();
    expect(facts.delivery_stats).toBeNull();
  });

  it("is typed as a StoreLookup with tier as the evidence-state union", () => {
    expectTypeOf(lookupStore).returns.resolves.toEqualTypeOf<StoreLookup>();
    expectTypeOf<StoreLookup["kind"]>().toEqualTypeOf<"store">();
    expectTypeOf<StoreLookup["claims_by_buyers"]>().toEqualTypeOf<SideFacts>();
    expectTypeOf<SideFacts["tier"]>().toEqualTypeOf<Tier>();
    expectTypeOf<StoreLookup["store"]>().toEqualTypeOf<StoreLookup["store"] | null>();
    expectTypeOf<PhoneLookup["kind"]>().toEqualTypeOf<"phone">();
    expectTypeOf<PhoneLookup["buyer_report"]>().not.toEqualTypeOf<never>();
    expectTypeOf<Tier>().toEqualTypeOf<
      | "no_reports"
      | "under_review"
      | "under_final_review"
      | "disputed"
      | "single_report"
      | "multiple_reports"
      | "corroborated"
      | "resolved"
    >();
  });

  it("throws an ApiError with the backend code", async () => {
    const net = routedFetch({
      "/api/v1/lookup/store": () => envelope(422, "invalid_identifier"),
    });
    vi.stubGlobal("fetch", net.fetch);

    const promise = lookupStore("not a link");
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({ status: 422, code: "invalid_identifier" });
  });

  it("surfaces auth_required on a phone link without trying to refresh a known signed-out visitor", async () => {
    authStore.markSignedOut();
    const net = routedFetch({
      "/api/v1/lookup/store": () => envelope(401, "auth_required"),
      [REFRESH_PATH]: () => envelope(401, "unauthorized"),
    });
    vi.stubGlobal("fetch", net.fetch);

    await expect(lookupStore("https://wa.me/21620123456")).rejects.toMatchObject({
      code: "auth_required",
      isAuthError: true,
    });
    expect(net.callsTo(REFRESH_PATH)).toHaveLength(0);
  });

  it("passes rate limits through with retry_after", async () => {
    const net = routedFetch({
      "/api/v1/lookup/store": () => envelope(429, "rate_limited", {}, { "retry-after": "45" }),
    });
    vi.stubGlobal("fetch", net.fetch);

    await expect(lookupStore("https://tayara.tn/item/1")).rejects.toMatchObject({
      isRateLimited: true,
      retryAfterSeconds: 45,
    });
  });
});

describe("lookupPhone", () => {
  it("sends the bearer token and the number in the body", async () => {
    authStore.setToken("tok");
    const net = routedFetch({
      "/api/v1/lookup/phone": () =>
        json(200, {
          ...STORE_LOOKUP,
          kind: "phone",
          display: "+216 ** *** *56",
          store: undefined,
          buyer_report: {
            reported: false,
            total: 0,
            distinct_stores: 0,
            items: [],
            tier: "no_reports",
            orders_delivered_confirmed: 2,
            stores_delivered: 1,
            watermark: "demo-store 2026-09-30",
          },
        }),
    });
    vi.stubGlobal("fetch", net.fetch);

    const result = await lookupPhone("20 123 456", { purpose: "buyer_check" });

    const request = net.calls[0];
    expect(request.headers.get("authorization")).toBe("Bearer tok");
    await expect(request.json()).resolves.toEqual({ phone: "20 123 456" });
    expect(new URL(request.url).search).toBe("");
    expect(result.kind).toBe("phone");
    expect(result.buyer_report?.watermark).toBe("demo-store 2026-09-30");
    expect(result.buyer_report?.tier).toBe("no_reports");
  });

  it("maps lookups_suspended (403) to an ApiError", async () => {
    authStore.setToken("tok");
    const net = routedFetch({ "/api/v1/lookup/phone": () => envelope(403, "lookups_suspended") });
    vi.stubGlobal("fetch", net.fetch);
    await expect(lookupPhone("20123456")).rejects.toMatchObject({
      status: 403,
      code: "lookups_suspended",
    });
  });
});

describe("tiers", () => {
  it("knows the eight evidence-state tiers, in level-map order", () => {
    expect(TIERS).toEqual([
      "no_reports",
      "under_review",
      "under_final_review",
      "disputed",
      "single_report",
      "multiple_reports",
      "corroborated",
      "resolved",
    ]);
    expect(isTier("corroborated")).toBe(true);
    expect(isTier("trusted")).toBe(false);
    expect(asTier("resolved")).toBe("resolved");
    expect(asTier("something_new")).toBe("no_reports");
  });
});
