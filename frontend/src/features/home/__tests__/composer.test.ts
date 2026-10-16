import { describe, expect, it } from "vitest";

import { COMMUNITY_TABS, COMPOSE_MODES, QUALITY } from "../data";
import { composeMissing, disputeChoices, priceOf, wordCount } from "../rules";

const claim = (over: Record<string, unknown>) => ({
  id: "c1",
  title: "Robe reçue dans une autre couleur",
  case_number: "TL-2026-0143",
  public_state: "verified" as const,
  content_hidden: false,
  target: { kind: "store", name: "Chic Store" },
  ...over,
});

describe("disputeChoices", () => {
  it("public disputes can be shared, a claim about a person never", () => {
    const out = disputeChoices(
      [
        claim({
          id: "p",
          case_number: null,
          public_state: null,
          target: { kind: "person", name: null },
        }),
        claim({}),
      ],
      [claim({ id: "a", case_number: "TL-2026-0200", title: "", content_hidden: true })],
    );
    expect(out.map((d) => [d.key, d.shareable, d.role])).toEqual([
      ["TL-2026-0143", true, "reporter"],
      ["TL-2026-0200", true, "store"],
      ["p", false, "reporter"],
    ]);
    // a person is never named; a hidden title shows its case number
    expect(out[2].name).toBeNull();
    expect(out[1].title).toBe("TL-2026-0200");
  });

  it("the same dispute listed twice shows once", () => {
    expect(disputeChoices([claim({})], [claim({ id: "x" })])).toHaveLength(1);
  });
});

describe("composeMissing", () => {
  it("a question waits for its title", () => {
    expect(composeMissing("question", { title: "Une", body: "", picked: false }, 8)).toBe("title");
    expect(
      composeMissing("store", { title: "Robe en lin", body: "", picked: false }, 8),
    ).toBeNull();
  });

  it("a shared dispute waits for the dispute, then for her words", () => {
    expect(composeMissing("dispute", { title: "", body: "Bonjour", picked: false }, 8)).toBe(
      "dispute",
    );
    expect(composeMissing("dispute", { title: "", body: " ", picked: true }, 8)).toBe("question");
    expect(
      composeMissing("dispute", { title: "", body: "Des avis ?", picked: true }, 8),
    ).toBeNull();
  });
});

describe("the composer's small readers", () => {
  it("counts words", () => {
    expect(wordCount("  Quelqu'un a déjà commandé  ")).toBe(4);
    expect(wordCount("")).toBe(0);
  });

  it("reads a price the way people write it", () => {
    expect(priceOf("89")).toBe("89");
    expect(priceOf("12,500 DT")).toBe("12.500");
    expect(priceOf("1 250 dt")).toBe("1250");
    expect(priceOf("gratuit")).toBeNull();
    expect(priceOf("")).toBeNull();
  });

  it("lists are data: tabs, modes, quality dots", () => {
    expect(COMMUNITY_TABS).toContain("shared");
    expect(COMPOSE_MODES.find((m) => m.key === "store")?.storeOnly).toBe(true);
    expect(COMPOSE_MODES.find((m) => m.key === "dispute")?.kind).toBe("shared_dispute");
    expect(QUALITY.map((q) => q.ok("Un titre assez long", "x".repeat(60), 1))).toEqual([
      true,
      true,
      true,
    ]);
  });
});
