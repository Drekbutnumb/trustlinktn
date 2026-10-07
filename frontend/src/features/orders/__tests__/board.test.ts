import { describe, expect, it } from "vitest";

import { BOARD_COLUMNS, BOARD_DOT, CHANNELS } from "../data";

describe("the Commandes board", () => {
  it("has the drawing's five columns, each with a colour token", () => {
    expect(BOARD_COLUMNS).toEqual([
      "to_confirm",
      "to_prepare",
      "with_carrier",
      "awaiting_buyer",
      "done",
    ]);
    for (const c of BOARD_COLUMNS) expect(BOARD_DOT[c]).toMatch(/^var\(--/);
  });

  it("offers the channels of the lookup, Facebook first", () => {
    expect(CHANNELS[0]).toBe("facebook");
    expect(new Set(CHANNELS).size).toBe(CHANNELS.length);
  });
});
