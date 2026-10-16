// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { STEPS } from "../data";
import { isAt, webPlace } from "../web";

describe("the steps' pages on the website", () => {
  it("replaces a page that sends on elsewhere by where it lands", () => {
    expect(webPlace("/dashboard")).toEqual({ pathname: "/dashboard/today", query: {} });
    expect(webPlace("/communities")).toEqual({ pathname: "/home", query: { feed: "community" } });
    expect(webPlace("/check")).toEqual({ pathname: "/check", query: {} });
  });

  it("opens Mes envois for 'Filmez vos colis'", () => {
    expect(webPlace("/proofs", "packing")).toEqual({
      pathname: "/proofs",
      query: { side: "store" },
    });
    expect(webPlace("/proofs", "proofs")).toEqual({ pathname: "/proofs", query: {} });
  });

  it("is at a step's page only with the same path and the same query", () => {
    const home = webPlace("/home");
    expect(isAt(home, "/home", "")).toBe(true);
    expect(isAt(home, "/home", "?feed=community")).toBe(false);
    const community = webPlace("/communities");
    expect(isAt(community, "/home", "?feed=community")).toBe(true);
    expect(isAt(community, "/home", "")).toBe(false);
    expect(isAt(webPlace("/stores/a%20b"), "/stores/a b", "")).toBe(true);
  });
});

/** Every source file of the app (no tests). */
function sources(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== "__tests__") sources(full, acc);
    } else if (/\.tsx?$/.test(name)) acc.push(full);
  }
  return acc;
}

describe("the parts the steps light up", () => {
  const text = sources(resolve(process.cwd(), "src"))
    .filter((f) => !f.includes(`${join("features", "guide")}`))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");

  it("each anchor of data.ts is on a real page (data-guide, or a part's `guide` prop)", () => {
    for (const anchor of new Set(STEPS.map((s) => s.anchor))) {
      const found =
        text.includes(`data-guide="${anchor}"`) ||
        text.includes(`guide="${anchor}"`) ||
        text.includes(`"${anchor}" : undefined`);
      expect(found, anchor).toBe(true);
    }
  });
});
