import { describe, expect, it } from "vitest";

import { dayParts, groupOf, progressOf, sentenceOf } from "../rules";

const o = (status: string, received = false, nextAction: string | null = null) => ({
  status,
  received,
  nextAction,
});

describe("the route line", () => {
  it("follows the states, then the buyer's word", () => {
    expect(progressOf(o("pending_confirmation"))).toEqual({ done: 1, current: 1, ended: false });
    expect(progressOf(o("shipped"))).toEqual({ done: 3, current: 3, ended: false });
    expect(progressOf(o("delivered", true))).toEqual({ done: 5, current: -1, ended: false });
    expect(progressOf(o("returned")).ended).toBe(true);
  });
});

describe("groups and sentences", () => {
  it("puts what waits for you first, then on the way, then done", () => {
    expect(groupOf(o("delivered", false, "answer_received"))).toBe("toYou");
    expect(groupOf(o("shipped"))).toBe("onTheWay");
    expect(groupOf(o("pending_confirmation", false, "cancel_possible"))).toBe("onTheWay");
    expect(groupOf(o("delivered", true))).toBe("done");
    expect(groupOf(o("cancelled"))).toBe("done");
  });

  it("says one plain sentence per state", () => {
    expect(sentenceOf(o("pending_confirmation"))).toBe("placed");
    expect(sentenceOf(o("delivered", true))).toBe("received");
    expect(sentenceOf(o("not_picked_up"))).toBe("not_picked_up");
    expect(sentenceOf(o("something_new"))).toBe("placed");
  });

  it("reads the expected day", () => {
    expect(dayParts("2026-10-02")?.day).toBe("02");
    expect(dayParts(null)).toBeNull();
  });
});
