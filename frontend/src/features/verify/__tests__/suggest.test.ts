import { describe, expect, it } from "vitest";

import { fold, matchCarriers, matchRecent, recentStores, suggest } from "../suggest";

const CARRIERS = [
  { code: "colisexpress", name: "ColisExpress" },
  { code: "rapid", name: "Rapid Poste" },
];

const RECENT = [
  {
    url: "tiktok.com/@bestdeals.tn.demo",
    name: "BestDeals TN",
    handle: "bestdeals.tn.demo",
    tier: "corroborated",
  },
  {
    url: "instagram.com/chic.store.demo",
    name: "Chic Store",
    handle: "chic.store.demo",
    tier: "resolved",
  },
];

describe("suggest", () => {
  it("an empty box: the reader's checks, then the tip", () => {
    const s = suggest("", RECENT, CARRIERS);
    expect(s.groups.map((g) => g.key)).toEqual(["recent", "tip"]);
    expect(s.choices).toHaveLength(2);
  });

  it("a store link is checked first", () => {
    const s = suggest("tiktok.com/@bestdeals.tn.demo", RECENT, CARRIERS);
    expect(s.groups[0].key).toBe("check");
    expect(s.choices[0]).toMatchObject({ group: "check", kind: "store", platform: "tiktok" });
    // the same store among the reader's checks
    expect(s.groups.map((g) => g.key)).toEqual(["check", "recent"]);
  });

  it("a number is checked privately and never matched against the checks", () => {
    const s = suggest("29 510 107", RECENT, CARRIERS);
    expect(s.choices[0]).toMatchObject({ group: "check", kind: "phone", value: "+21629510107" });
    expect(s.groups.map((g) => g.key)).toEqual(["check"]);
  });

  it("a delivery company named in words opens its page", () => {
    const s = suggest("colis express", RECENT, CARRIERS);
    expect(s.groups[0].key).toBe("company");
    expect(s.choices[0]).toMatchObject({ group: "company", code: "colisexpress" });
  });

  it("other words are not checked here", () => {
    const s = suggest("robe beige", RECENT, CARRIERS);
    expect(s.groups).toEqual([{ key: "notHere", query: "robe beige" }]);
    expect(s.choices).toEqual([]);
  });

  it("words that fit one of the reader's checks", () => {
    const s = suggest("chic", RECENT, CARRIERS);
    expect(s.groups.map((g) => g.key)).toEqual(["notHere", "recent"]);
    expect(s.choices).toHaveLength(1);
  });
});

describe("helpers", () => {
  it("fold drops accents, case and punctuation", () => {
    expect(fold("  Colis-Éxpress ")).toBe("colis express");
  });

  it("matchCarriers needs three letters and finds names glued or spaced", () => {
    expect(matchCarriers("co", CARRIERS)).toEqual([]);
    expect(matchCarriers("colisexp", CARRIERS)[0].code).toBe("colisexpress");
    expect(matchCarriers("rapid", CARRIERS)[0].code).toBe("rapid");
  });

  it("matchRecent keeps five at most", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ ...RECENT[0], url: `x${i}.demo` }));
    expect(matchRecent("", many)).toHaveLength(5);
  });

  it("recentStores puts followed stores first, each once", () => {
    const row = (url: string) => ({ store: { url, name: url, handle: null }, tier: "no_reports" });
    expect(
      recentStores({ followed: [row("a"), row("b")], recent: [row("b"), row("c")] }).map(
        (r) => r.url,
      ),
    ).toEqual(["a", "b", "c"]);
    expect(recentStores(null)).toEqual([]);
  });
});
