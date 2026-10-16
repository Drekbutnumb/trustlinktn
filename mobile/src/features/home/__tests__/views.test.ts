import { ROUTES } from "@/lib/routes";

import { HOME_VIEWS, viewHref } from "../views";

describe("the view switch (Litiges / Communautés / Marché)", () => {
  it("lists the website's three views in its order", () => {
    expect(HOME_VIEWS.map((v) => v.id)).toEqual(["disputes", "communities", "market"]);
  });

  it("goes nowhere when the view is the one on screen", () => {
    expect(viewHref("disputes", "disputes")).toBeNull();
    expect(viewHref("communities", "communities")).toBeNull();
  });

  it("switches between the views, the Marché included, from either screen", () => {
    expect(viewHref("disputes", "communities")).toBe("/(tabs)/communities");
    expect(viewHref("communities", "disputes")).toBe("/(tabs)/home");
    expect(viewHref("disputes", "market")).toBe(ROUTES.market);
    expect(viewHref("communities", "market")).toBe(ROUTES.market);
  });

  it("keeps the bar under every view: all three are tabs", () => {
    expect(HOME_VIEWS.every((v) => v.tab)).toBe(true);
  });
});
