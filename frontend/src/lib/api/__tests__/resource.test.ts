// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { createResource } from "../resource";

describe("createResource", () => {
  it("loads once, shares the in-flight promise and caches the value", async () => {
    const load = vi.fn(async () => ({ label_words: ["x"] }));
    const resource = createResource(load);
    const listener = vi.fn();
    resource.subscribe(listener);

    expect(resource.getSnapshot().status).toBe("idle");
    const [a, b] = await Promise.all([resource.ensure(), resource.ensure()]);

    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(resource.getSnapshot()).toEqual({ status: "ready", data: a, error: null });
    expect(listener).toHaveBeenCalledTimes(2); // loading, ready

    await resource.ensure();
    expect(load).toHaveBeenCalledTimes(1);

    await resource.reload();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps the previous data and exposes the ApiError when a reload fails", async () => {
    let fail = false;
    const resource = createResource(async () => {
      if (fail) throw new TypeError("fetch failed");
      return 42;
    });
    await resource.ensure();
    fail = true;
    await expect(resource.reload()).rejects.toMatchObject({ code: "network_error" });
    const snapshot = resource.getSnapshot();
    expect(snapshot.status).toBe("error");
    expect(snapshot.data).toBe(42);
    expect(snapshot.error?.isNetworkError).toBe(true);

    resource.reset();
    expect(resource.getSnapshot()).toEqual({ status: "idle", data: null, error: null });
  });
});
