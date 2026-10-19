import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = resolve(process.cwd(), "src");

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

const globalsCss = stripComments(readFileSync(join(SRC, "app/globals.css"), "utf8"));

function declarations(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^{}]*)\\}`).exec(css)?.[1] ?? "";
  const out: Record<string, string> = {};
  for (const decl of block.split(";")) {
    const at = decl.indexOf(":");
    if (at === -1) continue;
    out[decl.slice(0, at).trim()] = decl
      .slice(at + 1)
      .replace(/\s+/g, " ")
      .trim();
  }
  return out;
}

describe("glass surfaces (backdrop-filter)", () => {
  const files = cssFiles(SRC);

  it("finds the stylesheets", () => {
    expect(files.map((f) => relative(SRC, f).replace(/\\/g, "/"))).toContain("app/globals.css");
  });

  it.each(files.map((f) => [relative(SRC, f).replace(/\\/g, "/"), f]))(
    "%s never writes -webkit-backdrop-filter after backdrop-filter",
    (_name, file) => {
      const css = stripComments(readFileSync(file, "utf8"));
      for (const [, body] of css.matchAll(/\{([^{}]*)\}/g)) {
        const order = [...(body ?? "").matchAll(/(?:^|[;\s])((?:-webkit-)?backdrop-filter)\s*:/g)];
        if (order.length === 0) continue;
        expect(order[order.length - 1]?.[1]).toBe("backdrop-filter");
      }
    },
  );

  it("tl-glass blurs by 14px, as drawn", () => {
    expect(declarations(globalsCss, "@utility tl-glass")["backdrop-filter"]).toBe("blur(14px)");
  });
});

describe("page base (globals.css)", () => {
  const html = declarations(globalsCss, "html");
  const body = declarations(globalsCss, "body");

  it("draws the red glow once and tiles only the dot grid", () => {
    expect(body["background-image"]).toBe("var(--bg-glow), var(--bg-grid)");
    expect(body["background-repeat"]).toBe("no-repeat, repeat");
  });

  it("keeps <html> as tall as the page, so the glow does not move when Lenis mounts", () => {
    expect(html["height"]).toBeUndefined();
    expect(html["min-height"]).toBe("100%");
    expect(body["min-height"]).toMatch(/^100[sd]?vh$/);
  });

  it("keeps focus and anchors clear of the sticky header and the phone tab bar", () => {
    const phoneTop = Number.parseFloat(html["scroll-padding-top"] ?? "");
    const phoneBottom = Number.parseFloat(html["scroll-padding-bottom"] ?? "");
    expect(phoneTop).toBeGreaterThan(63);
    expect(phoneBottom).toBeGreaterThan(64);

    const desktop = /@media \(width >= 80rem\)\s*\{\s*html\s*\{([^{}]*)\}/.exec(globalsCss)?.[1];
    const desktopTop = /scroll-padding-top:\s*([\d.]+)px/.exec(desktop ?? "")?.[1];
    expect(Number.parseFloat(desktopTop ?? "")).toBeGreaterThan(80);
  });

  it("uses the font's own line height by default, like the drawing", () => {
    expect(html["line-height"]).toBe("normal");
  });
});
