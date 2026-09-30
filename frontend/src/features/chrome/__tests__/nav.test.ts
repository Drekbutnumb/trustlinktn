import { describe, expect, it } from "vitest";

import { NAV_ITEMS, TAB_ITEMS } from "../data";
import { initials, isNavActive, normalizePath } from "../nav";

describe("normalizePath", () => {
  it("drops query, hash and trailing slashes", () => {
    expect(normalizePath("/delivery/")).toBe("/delivery");
    expect(normalizePath("/communities?tab=hot#top")).toBe("/communities");
    expect(normalizePath("")).toBe("/");
    expect(normalizePath("/")).toBe("/");
  });
});

describe("isNavActive", () => {
  const byId = (id: string) => {
    const item = NAV_ITEMS.find((x) => x.id === id);
    if (!item) throw new Error(`no nav item ${id}`);
    return item;
  };

  it("marks Scanner only on the landing", () => {
    expect(isNavActive(byId("scanner"), "/")).toBe(true);
    expect(isNavActive(byId("scanner"), "/delivery")).toBe(false);
  });

  it("marks a section on its page and below it", () => {
    expect(isNavActive(byId("delivery"), "/delivery")).toBe(true);
    expect(isNavActive(byId("delivery"), "/delivery/colisexpress")).toBe(true);
    expect(isNavActive(byId("delivery"), "/deliveryman")).toBe(false);
    expect(isNavActive(byId("communities"), "/")).toBe(false);
  });

  it("never marks the in-page anchor", () => {
    expect(isNavActive(byId("howWeVerify"), "/")).toBe(false);
    expect(isNavActive(byId("howWeVerify"), "/#verif")).toBe(false);
  });

  it("keeps the tab bar in the mobile drawing's order", () => {
    expect(TAB_ITEMS.map((t) => t.id)).toEqual(["scanner", "communities", "delivery", "account"]);
  });
});

describe("initials", () => {
  it("takes the first letter of the first two words", () => {
    expect(initials("Amira B.")).toBe("AB");
    expect(initials("chic store demo")).toBe("CS");
    expect(initials("  Élodie ")).toBe("É");
    expect(initials("أميرة بن")).toBe("أب");
  });

  it("is empty for a masked phone number", () => {
    expect(initials("+216 •• ••• 107")).toBe("");
  });
});
