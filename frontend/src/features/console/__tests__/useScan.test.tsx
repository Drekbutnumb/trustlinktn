// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, checkHealth, lookupStore, type Health } from "@/lib/api";

import { HEALTH_CHECK_TIMEOUT_MS } from "../api";
import { MIN_THEATRE_MS, STEP_MS } from "../data";
import { useScan } from "../hooks/useScan";
import type { ScanMode } from "../types";
import { CORROBORATED, UNKNOWN_STORE, UNRESOLVED } from "./fixtures";

// No network: `POST /lookup/store` and `GET /health` are set per test.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, lookupStore: vi.fn(), checkHealth: vi.fn() };
});

const lookup = vi.mocked(lookupStore);
const health = vi.mocked(checkHealth);

const HEALTHY: Health = { ok: true, report: { status: "ok", checks: {} } };
const STARTING: Health = {
  ok: false,
  report: {
    status: "error",
    checks: { postgres: { status: "error", latency_ms: 3, error: "connection refused" } },
  },
  reason: "starting",
};
const DOWN: Health = { ok: false, report: null, reason: "unreachable" };

function apiError(
  status: number,
  code: string,
  extra: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
) {
  return new ApiError({ status, code, message: code, ...extra });
}

function setup(mode: ScanMode = "buyer") {
  return renderHook(({ mode: m }: { mode: ScanMode }) => useScan(m), { initialProps: { mode } });
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  lookup.mockReset();
  health.mockReset();
  health.mockResolvedValue(HEALTHY);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useScan: theatre + request", () => {
  it("runs the four steps at 520 ms and shows the report after the theatre", async () => {
    lookup.mockResolvedValue(CORROBORATED);
    const { result } = setup();
    expect(result.current.state.phase).toBe("idle");

    act(() => result.current.start({ input: " tiktok.com/@bestdeals.tn.demo " }));
    const { state } = result.current;
    expect(state.phase).toBe("scanning");
    expect(state.input).toBe("tiktok.com/@bestdeals.tn.demo");
    expect(state.kind).toBe("link");
    expect(state.platform).toBe("tiktok");
    expect(state.step).toBe(0);
    expect(state.logs).toEqual([]);
    expect(state.scanId).toMatch(/^[a-z2-9]{5}$/);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup.mock.calls[0][0]).toBe("tiktok.com/@bestdeals.tn.demo");

    await advance(STEP_MS);
    expect(result.current.state.step).toBe(1);
    expect(result.current.state.logs.map((l) => l.key)).toEqual(["recognized"]);
    expect(result.current.state.logs[0].values).toEqual({ platform: "tiktok" });
    expect(result.current.state.logs[0].t).toBe("00:00.5");
    // The answer is already in (mocked): the view is available for the log lines.
    expect(result.current.view?.tier).toBe("corroborated");

    await advance(STEP_MS);
    expect(result.current.state.step).toBe(2);
    expect(result.current.state.logs.map((l) => l.key)).toEqual(["recognized", "identity"]);
    // Only the former-names count: the API never returns linked numbers, so the log never states them.
    expect(result.current.state.logs[1].values).toEqual({ handles: 1 });

    await advance(STEP_MS);
    expect(result.current.state.step).toBe(3);
    expect(result.current.state.logs[2]).toMatchObject({
      key: "aiReport",
      values: { photos: 4, reviewed: 3 },
    });
    expect(result.current.state.phase).toBe("scanning");

    await advance(MIN_THEATRE_MS - 3 * STEP_MS);
    expect(result.current.state.phase).toBe("report");
    expect(result.current.state.step).toBe(4);
    expect(result.current.state.logs.map((l) => l.key)).toEqual([
      "recognized",
      "identity",
      "aiReport",
      "readyReport",
    ]);
    expect(result.current.chrome).toMatchObject({ brackets: "done", segmentsComplete: true });
  });

  it("waits for a slow backend: lines 2-3 need the answer, the result shows once it is in", async () => {
    let resolve!: (value: typeof CORROBORATED) => void;
    lookup.mockImplementation(() => new Promise((r) => (resolve = r)));
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/chic.store.demo" }));

    await advance(MIN_THEATRE_MS + 1000);
    expect(result.current.state.phase).toBe("scanning");
    expect(result.current.state.step).toBe(3);
    expect(result.current.state.logs.map((l) => l.key)).toEqual(["recognized"]);

    await act(async () => {
      resolve(CORROBORATED);
      await Promise.resolve();
    });
    await advance(0);
    expect(result.current.state.phase).toBe("report");
    expect(result.current.state.logs.map((l) => l.key)).toEqual([
      "recognized",
      "identity",
      "aiReport",
      "readyReport",
    ]);
  });

  it("ends in the empty state for a store with nothing on record", async () => {
    lookup.mockResolvedValue(UNKNOWN_STORE);
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/nouvelle.boutique.demo" }));
    await advance(MIN_THEATRE_MS);
    expect(result.current.state.phase).toBe("empty");
    expect(result.current.view?.kind).toBe("empty");
    expect(result.current.state.logs.map((l) => l.key)).toEqual([
      "recognized",
      "identity",
      "aiEmpty",
      "readyEmpty",
    ]);
  });
});

describe("useScan: gates and unknown input (no API call)", () => {
  it("shows the phone gate for a number in buyer mode", () => {
    const { result } = setup("buyer");
    act(() => result.current.start({ input: "+216 22 123 456" }));
    expect(result.current.state.phase).toBe("phone-gate");
    // The header shows `#xxxxx` for gates too (drawing: `#7f3k9` in every done state).
    expect(result.current.state.scanId).toMatch(/^[a-z2-9]{5}$/);
    expect(result.current.chrome).toMatchObject({
      brackets: "locked",
      led2: true,
      led3: true,
      segmentsComplete: true,
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("shows the store gate for a number in store mode, unknown for a link", () => {
    const { result } = setup("store");
    act(() => result.current.start({ input: "+216 29 510 107" }));
    expect(result.current.state.phase).toBe("store-gate");
    act(() => result.current.start({ input: "instagram.com/chic.store.demo" }));
    expect(result.current.state.phase).toBe("unknown");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("shows unknown for text that is neither a link nor a number, ignores empty input", () => {
    const { result } = setup();
    act(() => result.current.start({ input: "bestdeals" }));
    expect(result.current.state.phase).toBe("unknown");
    act(() => result.current.reset());
    act(() => result.current.start({ input: "   " }));
    expect(result.current.state.phase).toBe("idle");
  });
});

describe("useScan: errors", () => {
  it("rate limited: error after the first step with the retry delay", async () => {
    lookup.mockRejectedValue(apiError(429, "rate_limited", { retryAfterSeconds: 45 }));
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS - 1);
    expect(result.current.state.phase).toBe("scanning");
    await advance(1);
    expect(result.current.state.phase).toBe("error");
    expect(result.current.state.error).toMatchObject({
      kind: "rate_limited",
      code: "rate_limited",
      retryAfterSeconds: 45,
    });
    expect(result.current.state.errorAt).toBe(Date.now());
    expect(result.current.state.logs.at(-1)).toMatchObject({
      key: "failed",
      values: { code: "rate_limited" },
    });
    expect(result.current.chrome).toMatchObject({
      brackets: "locked",
      led2: true,
      led3: true,
      segmentsComplete: true,
      glow: "0%",
    });
  });

  it("backend unreachable or starting", async () => {
    lookup.mockRejectedValue(new TypeError("fetch failed"));
    health.mockResolvedValue(DOWN);
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS);
    expect(result.current.state.error).toMatchObject({
      kind: "unreachable",
      code: "network_error",
      starting: false,
    });
    expect(health).toHaveBeenCalledTimes(1);

    lookup.mockRejectedValue(apiError(503, "service_unavailable"));
    act(() => result.current.retry());
    expect(result.current.state.phase).toBe("scanning");
    await advance(STEP_MS);
    expect(result.current.state.error).toMatchObject({ kind: "unreachable", starting: true });
    // Already known to be starting: `/health` is not asked again.
    expect(health).toHaveBeenCalledTimes(1);
  });

  it("backend down behind the Next rewrite (plain 500, no envelope) -> unreachable", async () => {
    // What `parseErrorEnvelope(500, "Internal Server Error")` gives: see lib/api/errors.ts.
    lookup.mockRejectedValue(apiError(500, "network_error"));
    health.mockResolvedValue(DOWN);
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS);
    expect(result.current.state.error).toMatchObject({
      kind: "unreachable",
      code: "network_error",
      status: 500,
      starting: false,
    });
  });

  it("the API answers its own 500 while `/health` says 503 -> services starting", async () => {
    lookup.mockRejectedValue(apiError(500, "internal_error"));
    health.mockResolvedValue(STARTING);
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS);
    expect(result.current.state.phase).toBe("error");
    expect(result.current.state.error).toMatchObject({
      kind: "unreachable",
      code: "internal_error",
      starting: true,
    });
    expect(health.mock.calls[0][0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("a slow health check holds the error no longer than its timeout", async () => {
    lookup.mockRejectedValue(new TypeError("fetch failed"));
    let signal: AbortSignal | undefined;
    health.mockImplementation((options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(HEALTH_CHECK_TIMEOUT_MS - 1);
    expect(result.current.state.phase).toBe("scanning");
    await advance(1);
    expect(result.current.state.error).toMatchObject({ kind: "unreachable", starting: false });
    expect(signal?.aborted).toBe(true);
  });

  it("a health check that fails keeps the scan's own error; other failures never ask", async () => {
    lookup.mockRejectedValue(apiError(500, "internal_error"));
    health.mockRejectedValue(new Error("boom"));
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS);
    expect(result.current.state.error).toMatchObject({ kind: "generic", code: "internal_error" });
    expect(health).toHaveBeenCalledTimes(1);

    lookup.mockRejectedValue(apiError(429, "rate_limited", { retryAfterSeconds: 5 }));
    act(() => result.current.retry());
    await advance(STEP_MS);
    expect(result.current.state.error?.kind).toBe("rate_limited");
    lookup.mockRejectedValue(apiError(422, "invalid_identifier"));
    act(() => result.current.retry());
    await advance(STEP_MS);
    expect(result.current.state.phase).toBe("unknown");
    expect(health).toHaveBeenCalledTimes(1);
  });

  it("a share link the backend could not open -> blocked, after the theatre", async () => {
    lookup.mockResolvedValue(UNRESOLVED);
    const { result } = setup();
    act(() => result.current.start({ input: "vm.tiktok.com/ZMabc123" }));
    await advance(MIN_THEATRE_MS);
    expect(result.current.state.phase).toBe("error");
    expect(result.current.state.error?.kind).toBe("blocked");
  });

  it("auth_required (a wa.me link) -> phone gate; invalid_identifier -> unknown", async () => {
    lookup.mockRejectedValue(apiError(401, "auth_required"));
    const { result } = setup();
    act(() => result.current.start({ input: "wa.me/21622123456" }));
    await advance(STEP_MS);
    expect(result.current.state.phase).toBe("phone-gate");
    expect(result.current.state.error).toBeNull();

    lookup.mockRejectedValue(apiError(422, "invalid_identifier"));
    act(() => result.current.start({ input: "example.com/not-a-store" }));
    await advance(STEP_MS);
    expect(result.current.state.phase).toBe("unknown");
  });

  it("any other code -> generic error with the code", async () => {
    lookup.mockRejectedValue(apiError(500, "internal_error"));
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS);
    expect(result.current.state.error).toMatchObject({
      kind: "generic",
      code: "internal_error",
      status: 500,
    });
  });
});

describe("useScan: reset, mode change, stale runs", () => {
  it("reset aborts the request and ignores its late answer and timers", async () => {
    let signal: AbortSignal | undefined;
    lookup.mockImplementation((_url, options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(STEP_MS);
    expect(result.current.state.step).toBe(1);

    act(() => result.current.reset());
    expect(result.current.state.phase).toBe("idle");
    expect(signal?.aborted).toBe(true);
    await advance(MIN_THEATRE_MS);
    expect(result.current.state.phase).toBe("idle");
    expect(result.current.state.logs).toEqual([]);
  });

  it("a mode change empties the console", async () => {
    lookup.mockResolvedValue(CORROBORATED);
    const { result, rerender } = setup("buyer");
    act(() => result.current.start({ input: "instagram.com/x" }));
    await advance(MIN_THEATRE_MS);
    expect(result.current.state.phase).toBe("report");
    rerender({ mode: "store" });
    expect(result.current.state.phase).toBe("idle");
    expect(result.current.state.mode).toBe("store");
    expect(result.current.view).toBeNull();
  });

  it("a second scan supersedes the first: only the latest run changes the state", async () => {
    lookup.mockResolvedValueOnce(CORROBORATED).mockResolvedValueOnce(UNKNOWN_STORE);
    const { result } = setup();
    act(() => result.current.start({ input: "instagram.com/a" }));
    await advance(STEP_MS);
    act(() => result.current.start({ input: "instagram.com/b", nonce: 2 }));
    expect(result.current.state.run).toBe(2);
    expect(result.current.state.step).toBe(0);
    await advance(MIN_THEATRE_MS);
    expect(result.current.state.phase).toBe("empty");
    expect(result.current.state.input).toBe("instagram.com/b");
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
