// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";

import { outage, withOutageTracking } from "../outage";

const request = () => new Request("http://test/api/v1/x");
const answer = (status: number, headers: Record<string, string> = {}) =>
  withOutageTracking(async () => new Response("{}", { status, headers }));

afterEach(() => outage.reset());

describe("outage tracking", () => {
  it("one refused answer is not an outage, two in a row are", async () => {
    await answer(503)(request());
    expect(outage.getSnapshot().error).toBeNull();
    await answer(503)(request());
    expect(outage.getSnapshot().error?.status).toBe(503);
    expect(outage.getSnapshot().error?.isRateLimited).toBe(false);
  });

  it("any real answer ends it, even a 404 or a 500", async () => {
    await answer(502)(request());
    await answer(504)(request());
    expect(outage.getSnapshot().error).not.toBeNull();
    await answer(404)(request());
    expect(outage.getSnapshot().error).toBeNull();
    await answer(500)(request());
    await answer(500)(request());
    expect(outage.getSnapshot().error).toBeNull();
  });

  it("names a rate limit with its wait", async () => {
    await answer(429, { "Retry-After": "7" })(request());
    await answer(429, { "Retry-After": "7" })(request());
    const error = outage.getSnapshot().error;
    expect(error?.isRateLimited).toBe(true);
    expect(error?.retryAfterSeconds).toBe(7);
  });

  it("counts a dead network but never an aborted request", async () => {
    const dead = withOutageTracking(async () => {
      throw new TypeError("Failed to fetch");
    });
    const aborted = withOutageTracking(async () => {
      throw new DOMException("stop", "AbortError");
    });
    await expect(aborted(request())).rejects.toThrow();
    await expect(aborted(request())).rejects.toThrow();
    expect(outage.getSnapshot().error).toBeNull();
    await expect(dead(request())).rejects.toThrow();
    await expect(dead(request())).rejects.toThrow();
    expect(outage.getSnapshot().error?.isNetworkError).toBe(true);
  });

  it("tells its listeners", async () => {
    let calls = 0;
    const stop = outage.subscribe(() => (calls += 1));
    await answer(503)(request());
    await answer(503)(request());
    await answer(200)(request());
    stop();
    expect(calls).toBe(2);
  });
});
