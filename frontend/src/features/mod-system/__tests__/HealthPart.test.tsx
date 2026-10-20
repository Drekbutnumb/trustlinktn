import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";
import type { HealthPanel } from "../api";
import { HealthPart } from "../components/health/HealthPart";

const api = vi.hoisted(() => ({ getHealthMetrics: vi.fn<() => Promise<HealthPanel>>() }));
vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  getHealthMetrics: api.getHealthMetrics,
}));

afterEach(cleanup);

const minute = (i: number, count: number, errors = 0) => ({
  at: new Date(Date.UTC(2026, 9, 19, 10, i)).toISOString(),
  count,
  errors_5xx: errors,
});

const PANEL: HealthPanel = {
  generated_at: "2026-10-19T10:59:30Z",
  traffic: {
    window_minutes: 60,
    total: 120,
    errors_5xx: 2,
    p50_ms: 25,
    p95_ms: 250,
    buckets_ms: [5, 10, 25, 50, 75, 100, 150, 250, 30000],
    per_minute: Array.from({ length: 60 }, (_, i) => minute(i, 2, i === 59 ? 2 : 0)),
    routes: [
      { route: "GET /api/v1/reference", count: 80, errors_5xx: 0, p50_ms: 10, p95_ms: 25 },
      { route: "POST /api/v1/claims", count: 40, errors_5xx: 2, p50_ms: 150, p95_ms: null },
    ],
  },
  worker: {
    last_seen_at: "2026-10-19T10:58:45Z",
    seconds_ago: 45,
    silent: true,
    silent_after_seconds: 30,
  },
  outbox: { waiting: 3, failing: 1, oldest_waiting_seconds: 150 },
  ai: {
    ai_enabled: true,
    external_enabled: true,
    configured: [],
    engine: "internal",
    provider: null,
  },
  client_errors: {
    last_24h: 1,
    recent: [
      {
        id: "e1",
        at: "2026-10-19T10:50:00Z",
        source: "web",
        context: "boundary",
        message: "TypeError: x is undefined",
        stack: null,
        route: "/disputes/:id",
        build: "dev",
        request_id: "0123456789abcdef",
      },
    ],
  },
};

describe("HealthPart", () => {
  it("shows the tiles, the routes and the client errors as facts", async () => {
    api.getHealthMetrics.mockResolvedValue(PANEL);
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Africa/Tunis">
        <HealthPart />
      </NextIntlClientProvider>,
    );
    const tiles = await screen.findByTestId("health-tiles");
    expect(within(tiles).getByTestId("health-tile-rate")).toHaveTextContent("2");
    expect(within(tiles).getByTestId("health-tile-errors")).toHaveAttribute("data-tone", "red");
    expect(within(tiles).getByTestId("health-tile-p95")).toHaveTextContent("≤ 250 ms");
    const worker = within(tiles).getByTestId("health-tile-worker");
    expect(worker).toHaveTextContent("silent for 45 s");
    expect(worker).toHaveTextContent("uv run arq app.workers.main.WorkerSettings");
    expect(within(tiles).getByTestId("health-tile-outbox")).toHaveTextContent(
      "1 failing · the oldest has waited 3 min",
    );
    expect(within(tiles).getByTestId("health-tile-ai")).toHaveTextContent("Internal");
    const routes = screen.getAllByTestId("health-route");
    expect(routes).toHaveLength(2);
    expect(routes[1]).toHaveTextContent("> 30000 ms");
    const errors = screen.getByTestId("health-client-errors");
    expect(errors).toHaveTextContent("TypeError: x is undefined");
    expect(errors).toHaveTextContent("page block");
    expect(screen.getByTestId("health-chart")).toBeInTheDocument();
  });
});
