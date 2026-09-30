import { describe, expect, it } from "vitest";

import { TIERS, isTier } from "@/lib/api";
import { TIER_LOOK } from "@/lib/tiers";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  BRANCH_Y,
  MAIN_Y,
  branchTiers,
  branchesOf,
  mainTiers,
  resolveLevelTier,
  tierByCode,
  tiers,
} from "../data";
import { axis, branchPath, cardLeft, cardTop, labelTop, pct, resultTagTop } from "../geometry";

describe("level map data", () => {
  it("has the drawing's 7 tiers: 5 on the line, 2 branches, in evidence order", () => {
    expect(tiers).toHaveLength(7);
    expect(mainTiers.map((t) => t.code)).toEqual([
      "no_reports",
      "under_review",
      "single_report",
      "multiple_reports",
      "corroborated",
    ]);
    expect(branchTiers.map((t) => t.code)).toEqual(["disputed", "resolved"]);
    expect(mainTiers.every((t) => t.y === MAIN_Y)).toBe(true);
    expect(branchTiers.every((t) => t.y === BRANCH_Y)).toBe(true);
    // x grows with the evidence, left to right.
    const xs = mainTiers.map((t) => t.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("uses backend tier codes only, and covers every code the API can return", () => {
    for (const tier of tiers) {
      expect(isTier(tier.code)).toBe(true);
      for (const alias of tier.aliases) expect(isTier(alias)).toBe(true);
    }
    for (const code of TIERS) {
      expect(resolveLevelTier(code)?.code, code).toBeDefined();
    }
    // Fast-tracked claims a moderator has not confirmed yet show as "En examen".
    expect(resolveLevelTier("under_final_review")?.code).toBe("under_review");
    expect(resolveLevelTier("corroborated")?.code).toBe("corroborated");
  });

  it("highlights nothing for no scan or an unknown code", () => {
    expect(resolveLevelTier(null)).toBeNull();
    expect(resolveLevelTier(undefined)).toBeNull();
    expect(resolveLevelTier("")).toBeNull();
    expect(resolveLevelTier("scammer")).toBeNull();
  });

  it("branches leave from a main-line dot", () => {
    for (const branch of branchTiers) {
      expect(tierByCode(branch.branchFrom).kind).toBe("main");
    }
    expect(branchesOf("single_report").map((t) => t.code)).toEqual(["disputed"]);
    expect(branchesOf("multiple_reports").map((t) => t.code)).toEqual(["resolved"]);
    expect(branchesOf("corroborated")).toEqual([]);
    expect(() => tierByCode("nope" as never)).toThrow();
  });

  it("takes each dot's colour from the shared tier look (one table for the whole app)", () => {
    for (const tier of tiers) {
      expect(tier.color, tier.code).toBe(TIER_LOOK[tier.code].color);
      // An alias is shown at the same dot, so it has the same colour everywhere.
      for (const alias of tier.aliases) expect(TIER_LOOK[alias].color, alias).toBe(tier.color);
    }
  });

  it("has exactly the strings the map reads, in the three catalogs", () => {
    // The short name is shared (`tiers.<code>.label`, read by the scan console too); the map
    // adds `text` plus `count` for a dot on the line or `hint` for a branch. Exact shapes on
    // purpose: the unused-keys scan matches `tiers.${code}.count` as a template, so it cannot
    // see a `count` left on a branch or a whole entry for a code that has no dot.
    for (const [locale, catalog] of Object.entries({ fr, ar, en })) {
      const strings = catalog.levels.tiers as Record<string, Record<string, string>>;
      expect(Object.keys(strings).sort(), locale).toEqual(tiers.map((t) => t.code).sort());
      for (const tier of tiers) {
        const own = tier.kind === "main" ? ["count", "text"] : ["hint", "text"];
        expect(Object.keys(strings[tier.code]).sort(), `${locale} ${tier.code}`).toEqual(own);
        for (const key of own) expect(strings[tier.code][key], `${locale} ${key}`).toBeTruthy();
      }
      // The shape of the shared `tiers` namespace is checked in src/lib/__tests__/tiers.test.ts.
      const names = catalog.tiers as Record<string, { label?: string } | undefined>;
      for (const tier of tiers) {
        expect(names[tier.code]?.label, `${locale} ${tier.code}`).toBeTruthy();
      }
    }
    // Facts only: no label word in the tier wording.
    const all = JSON.stringify([fr.levels.tiers, fr.tiers]).toLowerCase();
    for (const word of ["arnaqueur", "escroc", "fraude", "coupable", "de confiance"]) {
      expect(all).not.toContain(word);
    }
  });

  it("never prints a label word anywhere in the level map, not even quoted (badge, legend)", () => {
    // The drawing's badge line quoted « de confiance » to say the badge is not that; "trusted" is
    // on the never-shown list (api map 2.7), so the line states the fact instead (decisions.md).
    const words: Record<string, string[]> = {
      fr: ["arnaqueur", "escroc", "fraude", "coupable", "de confiance"],
      en: ["scammer", "scam", "fraud", "guilty", "trusted"],
      // "موثوق" (trusted) is not "موثَّق" (verified): the badge name itself stays.
      ar: ["نصّاب", "نصاب", "محتال", "موثوق"],
    };
    for (const [locale, catalog] of Object.entries({ fr, en, ar })) {
      const all = JSON.stringify(catalog.levels).toLowerCase();
      for (const word of words[locale]) expect(all, `${locale}: ${word}`).not.toContain(word);
    }
    expect(fr.levels.badge).toContain("Propriétaire vérifié");
  });
});

describe("level map geometry (drawing units)", () => {
  it("draws the line from the first dot to 36 px past the last one, arrow after", () => {
    expect(axis).toMatchObject({ x1: 100, x2: 1196, y: 34, labelStart: 100, labelEnd: 1160 });
  });

  it("reproduces the drawing's branch curves", () => {
    expect(branchPath(tierByCode("disputed") as never)).toBe("M630,34 C630,90 505,70 505,126");
    expect(branchPath(tierByCode("resolved") as never)).toBe("M895,34 C895,90 1000,70 1000,126");
  });

  it("places labels above main dots and below branch dots, the tag the other way", () => {
    const main = tierByCode("corroborated");
    const branch = tierByCode("disputed");
    expect(labelTop(main)).toBe(4);
    expect(labelTop(branch)).toBe(152);
    expect(resultTagTop(main)).toBe(-16);
    expect(resultTagTop(branch)).toBe(170);
    expect(cardTop(main)).toBe(-66);
    expect(cardTop(branch)).toBe(170);
  });

  it("converts canvas x to a percentage of the box and clamps the card inside it", () => {
    expect(pct(630)).toBe("50.0000%");
    expect(pct(1260)).toBe("100.0000%");
    expect(cardLeft(tierByCode("no_reports"))).toBe("clamp(170px, 7.9365%, calc(100% - 170px))");
  });
});
