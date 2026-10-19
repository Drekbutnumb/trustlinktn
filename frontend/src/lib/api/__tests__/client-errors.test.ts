// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CLIENT_ERROR_LIMITS,
  clientErrorBody,
  reportClientError,
  resetClientErrorReports,
  routeTemplate,
} from "../client-errors";
import { ApiError } from "../errors";

afterEach(() => resetClientErrorReports());

describe("routeTemplate", () => {
  it("keeps the app's own words and hides every name, id or number", () => {
    expect(routeTemplate("/profile/amira")).toBe("/profile/:id");
    expect(routeTemplate("/ar/stores/chic-store-demo?ref=98765432")).toBe("/stores/:id");
    expect(routeTemplate("/en/disputes/0192f3a4-77aa-7bbb")).toBe("/disputes/:id");
    expect(routeTemplate("/moderation/claims/abc#x")).toBe("/moderation/claims/:id");
    expect(routeTemplate("/dashboard/orders")).toBe("/dashboard/orders");
    expect(routeTemplate("/settings/account")).toBe("/settings/account");
    expect(routeTemplate("/disputes/new")).toBe("/disputes/new");
    expect(routeTemplate("/")).toBe("/");
    expect(routeTemplate(null)).toBeNull();
  });
});

describe("clientErrorBody", () => {
  it("sends the error's name and message, the top of its stack and the API request id", () => {
    const error = new ApiError({
      status: 500,
      code: "internal_error",
      message: "something went wrong",
      details: { request_id: "0123456789abcdef" },
    });
    error.stack = Array.from({ length: 30 }, (_, i) => `at f${i} (page.js:${i}:1)`).join("\n");
    const body = clientErrorBody({
      source: "web",
      context: "boundary",
      error,
      pathname: "/profile/amira",
      build: "dev",
    });
    expect(body.message).toBe("ApiError: something went wrong");
    expect(body.request_id).toBe("0123456789abcdef");
    expect(body.route).toBe("/profile/:id");
    expect(body.stack?.split("\n")).toHaveLength(CLIENT_ERROR_LIMITS.stackLines);
    expect(error.requestId).toBe("0123456789abcdef");
  });

  it("caps the message and accepts anything thrown", () => {
    const long = clientErrorBody({ source: "app", context: "app_global", error: "x".repeat(900) });
    expect(long.message).toHaveLength(CLIENT_ERROR_LIMITS.message);
    expect(long.stack).toBeNull();
    expect(long.request_id).toBeNull();
    expect(clientErrorBody({ source: "web", context: "page_error", error: { a: 1 } }).message).toBe(
      '{"a":1}',
    );
  });
});

describe("reportClientError", () => {
  it("sends each error once and at most a few per page", async () => {
    const send = vi.fn(async () => true);
    const report = (message: string) =>
      reportClientError({ source: "web", context: "boundary", error: new Error(message) }, send);
    expect(await report("one")).toBe(true);
    expect(await report("one")).toBe(false);
    for (let i = 0; i < 10; i++) await report(`more ${i}`);
    expect(send).toHaveBeenCalledTimes(CLIENT_ERROR_LIMITS.perPage);
  });

  it("never throws when sending fails", async () => {
    const send = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(
      await reportClientError({ source: "web", context: "boundary", error: new Error("x") }, send),
    ).toBe(false);
  });
});
