import { describe, expect, it } from "vitest";

import { type Lookalike, lookalikeHref, lookalikeName, lookalikesOf } from "../lookalike";

const BORN_HERE: Lookalike = {
  platform: "native",
  handle: null,
  name: "Safa Créations",
  verification_kind: "native",
  store_slug: "safa-creations",
  url: "https://trustlink.tn/stores/safa-creations",
};

describe("lookalike helpers", () => {
  it("names a page by its handle, else its own name", () => {
    expect(lookalikeName({ ...BORN_HERE, handle: "chic.store.demo" })).toBe("@chic.store.demo");
    expect(lookalikeName(BORN_HERE)).toBe("Safa Créations");
    expect(lookalikeName({ ...BORN_HERE, name: null })).toBe(BORN_HERE.url);
  });

  it("links to the store page on TrustLinkTN when it has one", () => {
    expect(lookalikeHref(BORN_HERE)).toEqual({ href: "/stores/safa-creations", external: false });
    expect(lookalikeHref({ ...BORN_HERE, store_slug: null })).toEqual({
      href: BORN_HERE.url,
      external: true,
    });
  });

  it("reads an answer without the field as no band", () => {
    expect(lookalikesOf({})).toEqual([]);
    expect(lookalikesOf({ lookalikes: [BORN_HERE] })).toHaveLength(1);
  });
});
