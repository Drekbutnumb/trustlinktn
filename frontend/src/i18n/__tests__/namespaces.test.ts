// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import globalError from "../../../messages/global-error.json";
import { fileOf, holderOf, scanRouteFiles } from "../../../scripts/scan-namespaces.mjs";
import { ancestorsOf, namespacesWithin, pickNamespaces, WORDS } from "../namespaces";

const scanned = scanRouteFiles() as Record<string, string[]>;
const catalogs = { fr, ar, en } as Record<string, Record<string, unknown>>;

describe("the words each page receives", () => {
  it("scans every route file", () => {
    expect(Object.keys(scanned).length).toBeGreaterThan(60);
    expect(scanned["(app)/orders/page"]).toContain("orders");
  });

  it.each(Object.keys(scanned))("%s receives every namespace it reads", (key) => {
    const within = new Set(namespacesWithin(holderOf(key)));
    const missing = scanned[key].filter((ns) => !within.has(ns));
    expect(missing, `add ${JSON.stringify(missing)} to WORDS["${holderOf(key)}"]`).toEqual([]);
  });

  it.each(Object.keys(WORDS).filter((key) => key !== "layout"))(
    "%s wraps its screen in <Words> with its own key",
    (key) => {
      const file = fileOf(key);
      expect(existsSync(file), file).toBe(true);
      expect(readFileSync(file, "utf8")).toContain(`<Words of="${key}">`);
    },
  );

  it("the root layout gives the shared namespaces", () => {
    expect(readFileSync(fileOf("layout"), "utf8")).toContain("WORDS.layout");
  });

  it("names only namespaces that exist in all three catalogs", () => {
    for (const namespaces of Object.values(WORDS))
      for (const ns of namespaces)
        for (const catalog of Object.values(catalogs)) expect(catalog, ns).toHaveProperty(ns);
  });

  it("never sends the moderator words to a buyer page", () => {
    for (const key of ["(bare)/checkout/page", "(app)/orders/page", "(site)/page"])
      expect(namespacesWithin(key).filter((ns) => ns.startsWith("mod"))).toEqual([]);
  });

  it("finds the layouts above a page", () => {
    expect(ancestorsOf("(console)/moderation/claims/[id]/page")).toEqual([
      "layout",
      "(console)/layout",
      "(console)/moderation/layout",
      "(console)/moderation/claims/layout",
      "(console)/moderation/claims/[id]/layout",
    ]);
    expect(ancestorsOf("layout")).toEqual([]);
    expect(namespacesWithin("(console)/moderation/claims/[id]/page")).toContain("modClaims");
    expect(namespacesWithin("(console)/moderation/claims/[id]/page")).toContain("staffConsole");
  });

  it("picks only the named namespaces", () => {
    const picked = pickNamespaces(fr as never, ["common", "nope"]);
    expect(Object.keys(picked)).toEqual(["common"]);
  });
});

describe("global-error words", () => {
  it("are the catalogs' own words, in fr, ar and en", () => {
    for (const [locale, catalog] of Object.entries(catalogs)) {
      const c = catalog as {
        errors: { generic: { title: string; text: string } };
        common: { actions: { retry: string; backHome: string } };
      };
      expect(globalError[locale as keyof typeof globalError]).toEqual({
        errors: { generic: { title: c.errors.generic.title, text: c.errors.generic.text } },
        common: { actions: { retry: c.common.actions.retry, backHome: c.common.actions.backHome } },
      });
    }
  });

  it("global-error.tsx does not import the full catalogs", () => {
    const source = readFileSync(
      fileOf("layout").replace(/\[locale\][\\/]layout\.tsx$/, "global-error.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/messages\/(fr|ar|en)\.json/);
    expect(source).toContain("messages/global-error.json");
  });
});
