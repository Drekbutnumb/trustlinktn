import { describe, expect, it, vi } from "vitest";

import { parseErrorEnvelope, type Health } from "@/lib/api";

import { needsHealthCheck, refineScanError, toScanError } from "../api";

const HEALTHY: Health = { ok: true, report: { status: "ok", checks: {} } };
const STARTING: Health = { ok: false, report: null, reason: "starting" };
const DOWN: Health = { ok: false, report: null, reason: "unreachable" };

/** Exactly what the Next rewrite answers when nothing listens on `API_ORIGIN`. */
const proxyDown = () => parseErrorEnvelope(500, "Internal Server Error");
/** The API's own 500: the envelope with `internal_error`. */
const apiBug = () =>
  parseErrorEnvelope(500, { error: { code: "internal_error", message: "something went wrong" } });

describe("toScanError", () => {
  it("backend down behind the Next rewrite (plain 500) is unreachable, not the generic error", () => {
    const error = toScanError(proxyDown());
    expect(error).toMatchObject({
      kind: "unreachable",
      code: "network_error",
      status: 500,
      starting: false,
    });
    // A gateway in front (502 / 504 without the envelope) reads the same way.
    expect(toScanError(parseErrorEnvelope(502, "<html>bad gateway</html>")).kind).toBe(
      "unreachable",
    );
    expect(toScanError(parseErrorEnvelope(504, undefined)).kind).toBe("unreachable");
  });

  it("a fetch failure is unreachable; a 503 is unreachable and already known as starting", () => {
    expect(toScanError(new TypeError("fetch failed"))).toMatchObject({
      kind: "unreachable",
      status: 0,
      starting: false,
    });
    expect(toScanError(parseErrorEnvelope(503, ""))).toMatchObject({
      kind: "unreachable",
      code: "service_unavailable",
      starting: true,
    });
  });

  it("the API's own 500 (envelope) stays the generic error with its code", () => {
    expect(toScanError(apiBug())).toMatchObject({
      kind: "generic",
      code: "internal_error",
      status: 500,
    });
  });
});

describe("refineScanError", () => {
  it("proxy 500, then `/health` 503: the services are starting", async () => {
    const health = vi.fn().mockResolvedValue(STARTING);
    const error = toScanError(proxyDown());
    expect(needsHealthCheck(error)).toBe(true);
    await expect(refineScanError(error, { health })).resolves.toMatchObject({
      kind: "unreachable",
      starting: true,
    });
    expect(health).toHaveBeenCalledTimes(1);
  });

  it("proxy 500, `/health` also unreachable: stays unreachable", async () => {
    const health = vi.fn().mockResolvedValue(DOWN);
    await expect(refineScanError(toScanError(proxyDown()), { health })).resolves.toMatchObject({
      kind: "unreachable",
      starting: false,
    });
  });

  it("the API's own 500: starting when `/health` says 503, generic when it is healthy", async () => {
    await expect(
      refineScanError(toScanError(apiBug()), { health: vi.fn().mockResolvedValue(STARTING) }),
    ).resolves.toMatchObject({ kind: "unreachable", code: "internal_error", starting: true });
    await expect(
      refineScanError(toScanError(apiBug()), { health: vi.fn().mockResolvedValue(HEALTHY) }),
    ).resolves.toMatchObject({ kind: "generic", code: "internal_error", starting: false });
  });

  it("never asks `/health` for a client-side failure or when starting is already known", async () => {
    const health = vi.fn().mockResolvedValue(STARTING);
    const rateLimited = toScanError(
      parseErrorEnvelope(429, {
        error: { code: "rate_limited", message: "", retry_after_seconds: 9 },
      }),
    );
    expect(await refineScanError(rateLimited, { health })).toBe(rateLimited);
    const starting = toScanError(parseErrorEnvelope(503, ""));
    expect(await refineScanError(starting, { health })).toBe(starting);
    expect(health).not.toHaveBeenCalled();
  });

  it("an aborted scan does not start the check", async () => {
    const health = vi.fn().mockResolvedValue(STARTING);
    const controller = new AbortController();
    controller.abort();
    const error = toScanError(proxyDown());
    expect(await refineScanError(error, { health, signal: controller.signal })).toBe(error);
    expect(health).not.toHaveBeenCalled();
  });
});
