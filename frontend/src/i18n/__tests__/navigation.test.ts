import { describe, expect, it } from "vitest";

import { ROUTES } from "@/lib/routes";

import { prefetchFor } from "../navigation";

describe("prefetchFor", () => {
  it("keeps Next's default for a built page", () => {
    expect(prefetchFor(ROUTES.home)).toBeUndefined();
    expect(prefetchFor(`${ROUTES.setup}?x=1#top`)).toBeUndefined();
    expect(prefetchFor({ pathname: ROUTES.signIn })).toBeUndefined();
    expect(prefetchFor("/")).toBeUndefined();
    expect(prefetchFor("/settings/tickets")).toBeUndefined();
    expect(prefetchFor("/dashboard/orders")).toBeUndefined();
    expect(prefetchFor(ROUTES.notifications)).toBeUndefined();
  });

  it("never prefetches a page that does not exist yet (the catch-all 404)", () => {
    expect(prefetchFor("/dashboard/posts")).toBe(false);
    expect(prefetchFor("/settings/nowhere")).toBe(false);
    expect(prefetchFor("/nowhere/else")).toBe(false);
  });

  it("leaves external and relative links to Next", () => {
    expect(prefetchFor("https://trustlink.tn/stores/x")).toBeUndefined();
    expect(prefetchFor("#verif")).toBeUndefined();
  });
});
