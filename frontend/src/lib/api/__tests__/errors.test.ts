// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  ApiError,
  ApiErrorCode,
  errorFromResponse,
  fallbackCode,
  isApiError,
  parseErrorEnvelope,
  toApiError,
} from "../errors";
import { envelope, json } from "./helpers";

describe("parseErrorEnvelope", () => {
  it("reads code, message and every extra key into details", () => {
    const error = parseErrorEnvelope(429, {
      error: {
        code: "rate_limited",
        message: "too many lookups",
        action: "lookup",
        window: "hour",
        limit: 60,
        retry_after_seconds: 120,
      },
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(429);
    expect(error.code).toBe(ApiErrorCode.rateLimited);
    expect(error.message).toBe("too many lookups");
    expect(error.details).toEqual({
      action: "lookup",
      window: "hour",
      limit: 60,
      retry_after_seconds: 120,
    });
    expect(error.retryAfterSeconds).toBe(120);
    expect(error.isRateLimited).toBe(true);
    expect(error.is("rate_limited", "lookups_suspended")).toBe(true);
    expect(error.is("not_found")).toBe(false);
  });

  it("maps 422 invalid_input fields to form fields", () => {
    const error = parseErrorEnvelope(422, {
      error: {
        code: "invalid_input",
        message: "some fields are missing or invalid",
        fields: [
          { loc: ["body", "phone"], msg: "not a phone number", type: "value_error" },
          { loc: ["body", "phone"], msg: "second message ignored", type: null },
          { loc: ["body", "items", "0", "qty"], msg: "must be >= 1", type: "greater_than" },
        ],
      },
    });
    expect(error.fields).toHaveLength(3);
    expect(error.fieldErrors()).toEqual({
      phone: "not a phone number",
      "items.0.qty": "must be >= 1",
    });
  });

  it("accepts the body as a JSON string", () => {
    const error = parseErrorEnvelope(
      403,
      JSON.stringify({ error: { code: "lookups_suspended", message: "suspended" } }),
    );
    expect(error.code).toBe("lookups_suspended");
    expect(error.status).toBe(403);
  });

  it("falls back to a code derived from the status when the body is not the envelope", () => {
    expect(parseErrorEnvelope(404, { detail: "Not Found" }).code).toBe("not_found");
    expect(parseErrorEnvelope(401, undefined).code).toBe("unauthorized");
    expect(parseErrorEnvelope(418, "").code).toBe("http_error");
    expect(fallbackCode(503)).toBe("service_unavailable");
    expect(fallbackCode(0)).toBe("network_error");
  });

  it("a 5xx without the envelope is the proxy speaking: the API was not reached", () => {
    // What the Next rewrite answers when nothing listens on API_ORIGIN.
    const proxied = parseErrorEnvelope(500, "Internal Server Error");
    expect(proxied.code).toBe(ApiErrorCode.networkError);
    expect(proxied.isNetworkError).toBe(true);
    expect(proxied.status).toBe(500);
    expect(parseErrorEnvelope(502, "<html>bad gateway</html>").isNetworkError).toBe(true);
    expect(parseErrorEnvelope(504, undefined).isNetworkError).toBe(true);
  });

  it("a 5xx with the envelope is the API's own answer and keeps its code", () => {
    const bug = parseErrorEnvelope(500, {
      error: { code: "internal_error", message: "something went wrong" },
    });
    expect(bug.code).toBe(ApiErrorCode.internalError);
    expect(bug.isNetworkError).toBe(false);
    expect(parseErrorEnvelope(503, "").code).toBe(ApiErrorCode.serviceUnavailable);
  });

  it("reads Retry-After from the headers when the body has none", () => {
    const headers = new Headers({ "retry-after": "30" });
    const error = parseErrorEnvelope(
      429,
      { error: { code: "rate_limited", message: "" } },
      headers,
    );
    expect(error.retryAfterSeconds).toBe(30);
    expect(error.message).toBe("rate_limited");
  });

  it("flags auth errors that a refresh may fix", () => {
    expect(
      parseErrorEnvelope(401, { error: { code: "token_expired", message: "" } }).isAuthError,
    ).toBe(true);
    expect(
      parseErrorEnvelope(401, { error: { code: "otp_invalid", message: "" } }).isAuthError,
    ).toBe(false);
    expect(parseErrorEnvelope(404, { error: { code: "not_found", message: "" } }).isModuleOff).toBe(
      true,
    );
  });
});

describe("errorFromResponse", () => {
  it("parses without consuming the response", async () => {
    const response = envelope(409, "duplicate_claim", { claim_id: "c1" });
    const error = await errorFromResponse(response);
    expect(error.code).toBe("duplicate_claim");
    expect(error.details.claim_id).toBe("c1");
    // The body is still readable by the caller.
    await expect(response.json()).resolves.toMatchObject({ error: { code: "duplicate_claim" } });
  });

  it("handles a non-JSON body", async () => {
    const error = await errorFromResponse(new Response("Internal Server Error", { status: 500 }));
    expect(error.code).toBe("network_error");
    expect(error.status).toBe(500);
  });

  it("handles a JSON body that is not the envelope", async () => {
    const error = await errorFromResponse(json(404, { detail: "Not Found" }));
    expect(error.code).toBe("not_found");
  });
});

describe("isApiError / toApiError", () => {
  it("recognises instances and duck-typed copies", () => {
    const real = new ApiError({ status: 400, code: "bad_request", message: "x" });
    expect(isApiError(real)).toBe(true);
    expect(isApiError({ name: "ApiError", code: "x", status: 400 })).toBe(true);
    expect(isApiError({ name: "Error", code: "x" })).toBe(false);
    expect(isApiError(null)).toBe(false);
    expect(isApiError(new Error("x"))).toBe(false);
  });

  it("wraps a fetch failure into network_error and keeps ApiErrors as they are", () => {
    const wrapped = toApiError(new TypeError("fetch failed"));
    expect(wrapped.code).toBe(ApiErrorCode.networkError);
    expect(wrapped.status).toBe(0);
    expect(wrapped.isNetworkError).toBe(true);
    expect(wrapped.message).toBe("fetch failed");

    const original = new ApiError({ status: 404, code: "not_found", message: "x" });
    expect(toApiError(original)).toBe(original);
  });
});
