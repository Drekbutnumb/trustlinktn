import { describe, expect, it } from "vitest";

import { withMore } from "../rules";

describe("the conversation list with 'Voir plus'", () => {
  it("keeps the refreshed first page on top, then the older pages", () => {
    const first = [{ id: "a" }, { id: "b" }];
    const more = [{ id: "c" }, { id: "d" }];
    expect(withMore(first, more).map((c) => c.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("shows a conversation once when a new message moved it up to the first page", () => {
    const first = [{ id: "d" }, { id: "a" }];
    const more = [{ id: "c" }, { id: "d" }];
    expect(withMore(first, more).map((c) => c.id)).toEqual(["d", "a", "c"]);
  });

  it("is the first page alone before 'Voir plus'", () => {
    expect(withMore([{ id: "a" }], [])).toEqual([{ id: "a" }]);
  });
});
