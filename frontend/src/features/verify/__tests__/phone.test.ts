import { describe, expect, it } from "vitest";

import { phoneFocus, rowFacts, sideHasReports } from "../phone";
import { timelineInOrder } from "../timeline";
import { phoneResult, side } from "./fixtures";

const buyer = (total: number) => ({
  reported: total > 0,
  total,
  distinct_stores: total,
  items: [],
  tier: total > 1 ? ("multiple_reports" as const) : ("no_reports" as const),
  orders_delivered_confirmed: 0,
  stores_delivered: 0,
  watermark: "W",
});
const agent = (total: number) => ({
  reported: total > 0,
  total,
  distinct_reporters: total,
  items: [],
  tier: "single_report" as const,
  watermark: "W",
});

describe("phoneFocus", () => {
  it("a reader without a private report reads the number", () => {
    expect(phoneFocus(phoneResult())).toBe("number");
  });
  it("a store reads the buyer report, even an empty one", () => {
    expect(phoneFocus(phoneResult({ buyer_report: buyer(2) }))).toBe("buyer");
    expect(phoneFocus(phoneResult({ buyer_report: buyer(0) }))).toBe("buyer");
  });
  it("an agent's number leads with the agent report, unless the buyer report has reports", () => {
    expect(
      phoneFocus(phoneResult({ buyer_report: buyer(0), delivery_agent_report: agent(1) })),
    ).toBe("agent");
    expect(
      phoneFocus(phoneResult({ buyer_report: buyer(2), delivery_agent_report: agent(1) })),
    ).toBe("buyer");
  });
});

describe("sideHasReports", () => {
  it("counts reviewed claims and the ones still under review", () => {
    expect(sideHasReports(side())).toBe(false);
    expect(sideHasReports(side({ under_final_review: 1 }))).toBe(true);
  });
});

describe("rowFacts", () => {
  it("says the outcome when there is one, else the status", () => {
    expect(
      rowFacts({ status: "resolved_by_agreement", outcome: "refunded", replied: true }),
    ).toEqual({ state: { kind: "outcome", code: "refunded" }, replied: true });
    expect(rowFacts({ status: "awaiting_response", outcome: null, replied: false })).toEqual({
      state: { kind: "status", code: "awaiting_response" },
      replied: false,
    });
  });
  it("never repeats 'no answer' after a state that already says it", () => {
    expect(rowFacts({ status: "unanswered", outcome: "unanswered", replied: false }).replied).toBe(
      null,
    );
    expect(rowFacts({ status: "disputed", outcome: null, replied: true }).replied).toBe(null);
  });
});

describe("timelineInOrder", () => {
  it("inside one month the page is seen before it is reported", () => {
    const events = [
      { kind: "first_report" as const, at: "2026-09-01T00:00:00Z", values: {} },
      { kind: "first_seen" as const, at: "2026-09-01T16:35:24Z", values: {} },
      { kind: "first_public_dispute" as const, at: "2026-10-16T16:34:48Z", values: {} },
      { kind: "name_change" as const, at: "2026-03-02T10:00:00Z", values: {} },
    ];
    expect(timelineInOrder(events).map((e) => e.kind)).toEqual([
      "name_change",
      "first_seen",
      "first_report",
      "first_public_dispute",
    ]);
  });
});
