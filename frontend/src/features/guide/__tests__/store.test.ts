import { describe, expect, it, vi } from "vitest";

import type { GuideServer } from "../api";
import { createGuideStore, type GuideApi } from "../store";

function server(over: Partial<GuideServer> = {}): GuideServer {
  return {
    status: "new",
    track: "buyer",
    store_kind: null,
    store_slug: null,
    chapter: null,
    step: null,
    chapters_done: [],
    later_count: 0,
    later_max: 3,
    auto_open: true,
    open_reason: "first",
    ...over,
  };
}

function fakeApi(first = server()) {
  const calls: string[] = [];
  let current = first;
  const io: GuideApi = {
    get: vi.fn(async () => current),
    put: vi.fn(async (action, chapter, step) => {
      calls.push([action, chapter, step].filter(Boolean).join(":"));
      // slower answers first: the queue still sends and applies them in order
      await new Promise((r) => setTimeout(r, action === "restart" ? 20 : 0));
      current = { ...current, status: action === "later" ? "later" : "active" };
      return current;
    }),
  };
  return { io, calls };
}

describe("the guide's store", () => {
  it("loads once while a load is in flight", async () => {
    const { io } = fakeApi();
    const store = createGuideStore(io);
    await Promise.all([store.load(), store.load()]);
    expect(io.get).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().server?.status).toBe("new");
  });

  it("loads first when an entry point is used before the answer", async () => {
    const { io } = fakeApi();
    const store = createGuideStore(io);
    await store.send({ type: "open" });
    expect(store.getSnapshot().view).toEqual({ kind: "welcome", reason: "menu" });
  });

  it("sends the calls in order, even when one answers slowly", async () => {
    const { io, calls } = fakeApi(server({ status: "active" }));
    const store = createGuideStore(io);
    await store.load();
    store.dispatch({ type: "restart" });
    store.dispatch({ type: "next" });
    await vi.waitFor(() => expect(calls).toHaveLength(3));
    expect(calls).toEqual(["restart", "step:essentials:check", "step:essentials:feed"]);
  });

  it("tells every reader, and forgets everything on reset", async () => {
    const { io } = fakeApi();
    const store = createGuideStore(io);
    const seen = vi.fn();
    store.subscribe(seen);
    await store.load();
    store.dispatch({ type: "auto" });
    expect(seen).toHaveBeenCalled();
    store.reset();
    expect(store.getSnapshot().server).toBeNull();
    expect(store.getSnapshot().view).toEqual({ kind: "closed" });
  });

  it("keeps the step on screen when a call fails", async () => {
    const { io } = fakeApi();
    io.put = vi.fn(async () => {
      throw new Error("down");
    });
    const store = createGuideStore(io);
    await store.load();
    store.dispatch({ type: "begin" });
    await new Promise((r) => setTimeout(r, 0));
    expect(store.getSnapshot().view).toMatchObject({ kind: "tour", step: "check" });
  });
});
