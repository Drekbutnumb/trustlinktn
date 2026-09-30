/**
 * `cn()` must treat the token utilities of src/app/globals.css like Tailwind's own scales: the
 * caller's class replaces the primitive's default. The list of names is read from globals.css,
 * so a new radius / shadow / easing token without its tailwind-merge entry fails here.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { cn } from "../utils";

const globalsCss = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Names declared as `--<namespace>-<name>:` in the @theme block (`--radius-tile` -> `tile`). */
function themeNames(namespace: string): string[] {
  const names = [...globalsCss.matchAll(new RegExp(`--${namespace}-([a-z0-9-]+)\\s*:`, "g"))].map(
    (m) => m[1]!,
  );
  if (names.length === 0) throw new Error(`No --${namespace}-* in globals.css`);
  return names;
}

/** Names declared as `@utility <prefix>-<name>` (`duration-normal` -> `normal`). */
function utilityNames(prefix: string): string[] {
  const names = [...globalsCss.matchAll(new RegExp(`@utility ${prefix}-([a-z0-9-]+)`, "g"))].map(
    (m) => m[1]!,
  );
  if (names.length === 0) throw new Error(`No @utility ${prefix}-* in globals.css`);
  return names;
}

describe("cn", () => {
  it("joins conditionals and drops falsy values", () => {
    expect(cn("a", false, null, undefined, ["b", { c: true, d: false }])).toBe("a b c");
  });

  it("lets a later Tailwind class replace an earlier one", () => {
    expect(cn("px-3 text-sm", "px-4")).toBe("text-sm px-4");
  });

  it.each(themeNames("radius"))("knows the radius token rounded-%s", (name) => {
    expect(cn("rounded-[7px]", `rounded-${name}`)).toBe(`rounded-${name}`);
    expect(cn(`rounded-${name}`, "rounded-[7px]")).toBe("rounded-[7px]");
    expect(cn(`rounded-${name}`, "rounded-full")).toBe("rounded-full");
    // a side radius after the full one is kept (chat bubble corner)
    expect(cn(`rounded-${name}`, "rounded-es-[2px]")).toBe(`rounded-${name} rounded-es-[2px]`);
  });

  it("replaces one radius token with another", () => {
    expect(cn("rounded-tile", "rounded-md")).toBe("rounded-md");
    expect(cn("rounded-lg", "rounded-strip")).toBe("rounded-strip");
    expect(cn("rounded-t-xl", "rounded-t-tile")).toBe("rounded-t-tile");
  });

  it.each(themeNames("shadow"))("knows the shadow token shadow-%s", (name) => {
    expect(cn("shadow-none", `shadow-${name}`)).toBe(`shadow-${name}`);
    expect(cn(`shadow-${name}`, "shadow-none")).toBe("shadow-none");
  });

  it("keeps a shadow colour next to a shadow token", () => {
    expect(cn("shadow-md", "shadow-hover")).toBe("shadow-hover");
    expect(cn("shadow-chip", "shadow-red/15")).toBe("shadow-chip shadow-red/15");
  });

  it.each(themeNames("ease"))("knows the easing token ease-%s", (name) => {
    expect(cn("ease-linear", `ease-${name}`)).toBe(`ease-${name}`);
    expect(cn(`ease-${name}`, "ease-linear")).toBe("ease-linear");
  });

  it.each(utilityNames("duration"))("knows the duration token duration-%s", (name) => {
    expect(cn("duration-200", `duration-${name}`)).toBe(`duration-${name}`);
    expect(cn(`duration-${name}`, "duration-200")).toBe("duration-200");
  });
});
