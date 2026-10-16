import { describe, expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

import { dark, light } from "@/shared/tokens";

import { colorKey, levelRows, LIST, resultCodeOf } from "../data";
import { tiers } from "../web/data";

const MOBILE = path.resolve(__dirname, "../../../..");
const LOCALES = ["fr", "ar", "en"] as const;
const words = Object.fromEntries(
  LOCALES.map((l) => [
    l,
    JSON.parse(
      fs.readFileSync(path.join(MOBILE, "src/shared/messages", `${l}.json`), "utf8"),
    ) as Record<string, unknown>,
  ]),
);

function at(o: unknown, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined),
      o,
    );
}

describe("the vertical list", () => {
  it("puts each branch right under the level it leaves from", () => {
    expect(levelRows().map((t) => t.code)).toEqual([
      "no_reports",
      "under_review",
      "single_report",
      "disputed",
      "multiple_reports",
      "resolved",
      "corroborated",
    ]);
  });

  it("shows every tier of the website's map once", () => {
    const rows = levelRows().map((t) => t.code);
    expect([...rows].sort()).toEqual(tiers.map((t) => t.code).sort());
  });

  it("keeps the website's sizes: the axis through the dots' centres", () => {
    expect(LIST.axisStart).toBe(13);
    expect(LIST.dotCenterY).toBe(22);
    expect(LIST.connectorWidth).toBe(LIST.dotColumn + 1);
  });
});

describe("a tier's colour", () => {
  it("is a token of both themes", () => {
    for (const tier of tiers) {
      const key = colorKey(tier.color);
      expect(dark.colors).toHaveProperty(key);
      expect(light.colors).toHaveProperty(key);
    }
    expect(colorKey("--tier-corroborated")).toBe("tierCorroborated");
  });
});

describe("the scan's result", () => {
  it("marks the tier of a link's ?tier=, aliases at their dot", () => {
    expect(resultCodeOf("corroborated")).toBe("corroborated");
    expect(resultCodeOf("under_final_review")).toBe("under_review");
    expect(resultCodeOf(["disputed", "resolved"])).toBe("disputed");
  });

  it("marks nothing for an empty or unknown code", () => {
    expect(resultCodeOf(undefined)).toBeNull();
    expect(resultCodeOf(null)).toBeNull();
    expect(resultCodeOf("")).toBeNull();
    expect(resultCodeOf([])).toBeNull();
    expect(resultCodeOf("trusted")).toBeNull();
  });
});

describe("the words", () => {
  it("exist for every tier in every language", () => {
    for (const l of LOCALES) {
      for (const tier of tiers) {
        expect(typeof at(words[l], `tiers.${tier.code}.label`)).toBe("string");
        expect(typeof at(words[l], `levels.tiers.${tier.code}.text`)).toBe("string");
        const extra = tier.kind === "main" ? "count" : "hint";
        expect(typeof at(words[l], `levels.tiers.${tier.code}.${extra}`)).toBe("string");
      }
      for (const key of [
        "title",
        "badge",
        "scanResult",
        "axis.less",
        "axis.more",
        "legend.moreVertical",
        "legend.contested",
        "legend.resolved",
        "legend.noLabel",
      ]) {
        expect(typeof at(words[l], `levels.${key}`)).toBe("string");
      }
    }
  });
});
