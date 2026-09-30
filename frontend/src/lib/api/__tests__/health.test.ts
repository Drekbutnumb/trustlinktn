// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { checkHealth, checkLiveness } from "../health";
import { json } from "./helpers";

/** The app client resolves `globalThis.fetch` at call time: stub it per test. */
function stubFetch(respond: (request: Request) => Response | Promise<Response>) {
  const mock = vi.fn(async (request: Request) => respond(request));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkHealth", () => {
  it("200: every service answers", async () => {
    const report = { status: "ok", checks: { postgres: { status: "ok", latency_ms: 2 } } };
    const fetch = stubFetch(() => json(200, report));
    await expect(checkHealth()).resolves.toEqual({ ok: true, report });
    expect(new URL(fetch.mock.calls[0][0].url).pathname).toBe("/health");
  });

  it("503 with the report: the API runs, a service behind it does not yet (starting)", async () => {
    const report = {
      status: "error",
      checks: { postgres: { status: "error", latency_ms: 3, error: "connection refused" } },
    };
    stubFetch(() => json(503, report));
    await expect(checkHealth()).resolves.toEqual({ ok: false, report, reason: "starting" });
  });

  it("the Next rewrite's plain 500 (nothing listens on API_ORIGIN): unreachable", async () => {
    stubFetch(() => new Response("Internal Server Error", { status: 500 }));
    await expect(checkHealth()).resolves.toEqual({
      ok: false,
      report: null,
      reason: "unreachable",
    });
  });

  it("fetch itself fails (offline): unreachable, not a throw", async () => {
    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    await expect(checkHealth()).resolves.toEqual({
      ok: false,
      report: null,
      reason: "unreachable",
    });
  });

  it("an aborted check rejects (the caller gave up, that is not an answer)", async () => {
    stubFetch(() => {
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    await expect(checkHealth()).rejects.toMatchObject({ code: "aborted" });
  });
});

describe("checkLiveness", () => {
  it("is true only while the API process answers", async () => {
    stubFetch(() => json(200, { status: "ok" }));
    await expect(checkLiveness()).resolves.toBe(true);
    stubFetch(() => new Response("Internal Server Error", { status: 500 }));
    await expect(checkLiveness()).resolves.toBe(false);
  });
});
