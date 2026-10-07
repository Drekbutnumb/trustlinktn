import { describe, expect, it } from "vitest";

import {
  blockOrder,
  monthBars,
  moveBlock,
  outOfTen,
  replyFill,
  replySpeed,
  togglePin,
} from "../rules";

describe("the store page", () => {
  it("keeps the owner's block order, drops unknown blocks, falls back to the default", () => {
    expect(blockOrder(["most_ordered", "pinned", "nope"])).toEqual(["most_ordered", "pinned"]);
    expect(blockOrder([])).toEqual(["pinned", "new", "most_ordered", "latest_posts"]);
  });

  it("moves a block and stays inside the list", () => {
    expect(moveBlock(["pinned", "new"], "new", -1)).toEqual(["new", "pinned"]);
    expect(moveBlock(["pinned", "new"], "pinned", -1)).toEqual(["pinned", "new"]);
  });

  it("pins at most five products, the newest pin first", () => {
    expect(togglePin(["a", "b"], "c")).toEqual(["c", "a", "b"]);
    expect(togglePin(["a", "b"], "a")).toEqual(["b"]);
    expect(togglePin(["a", "b", "c", "d", "e"], "f")).toHaveLength(5);
  });

  it("reads the facts' small instruments", () => {
    expect(outOfTen(87, 96)).toBe(9);
    expect(outOfTen(0, 0)).toBeNull();
    expect(
      monthBars([
        { month: "2026-08", n: 2 },
        { month: "2026-09", n: 4 },
      ]).map((b) => b.h),
    ).toEqual([0.5, 1]);
    expect(replyFill(0)).toBe(1);
    expect(replyFill(null)).toBe(0);
  });

  it("names the reply speed under the dial, as drawn", () => {
    expect(replySpeed(1.85)).toBe("fast");
    expect(replySpeed(3)).toBe("fast");
    expect(replySpeed(6)).toBe("day");
    expect(replySpeed(20)).toBe("slow");
    expect(replySpeed(null)).toBeNull();
  });
});
