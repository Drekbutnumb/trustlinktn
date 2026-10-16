import { describe, expect, it } from "vitest";

import { KINDS, PAGE_MAX, PAGE_SIZE, kindOf } from "../data";

describe("Enregistrés: the tab in the address", () => {
  it("reads ?kind= (the Marché links ?kind=search), else Tout", () => {
    expect(kindOf("search")).toBe("search");
    expect(kindOf("store")).toBe("store");
    expect(kindOf("person")).toBe("all"); // a person is never saved
    expect(kindOf(null)).toBe("all");
    expect(KINDS[0]).toBe("all");
  });

  it("pages within the API's limits", () => {
    expect(PAGE_SIZE).toBeGreaterThan(0);
    expect(PAGE_MAX).toBeLessThanOrEqual(60);
  });
});
