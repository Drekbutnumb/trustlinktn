/**
 * The names of the page transitions (viewTransitions.ts) and the CSS that animates them
 * (src/app/globals.css "Page transitions", timings in src/styles/tokens.css) must stay in sync:
 * a renamed class or a lost rule makes the transition silently fall back to the browser's
 * default crossfade, and nothing else fails.
 *
 * Also: without React's `<ViewTransition>` (the npm React of Vitest, like a React that does not
 * ship it) `PageTransition` / `SharedElement` render their children and nothing else.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import * as motion from "../index";
import { PageTransition, SharedElement } from "../PageTransition";
import {
  FOOTER_TRANSITION_NAME,
  GLIDE_CLASS,
  GUIDE_TRANSITION_NAME,
  HEADER_TRANSITION_NAME,
  MORPH_CLASS,
  morphClass,
  PAGE_TRANSITION_CLASS,
  SHARED_ELEMENTS,
  STILL_CLASS,
  STILL_PARTS,
  stillPart,
  TAB_INK_NAME,
} from "../viewTransitions";

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const globalsCss = stripComments(
  readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8"),
);
const tokensCss = stripComments(
  readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8"),
);

/** The declarations of the first rule whose selector list contains `selector` exactly. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|[},;\\s])${escaped}\\s*(?:,[^{]*)?\\{([^}]*)\\}`).exec(globalsCss);
  if (!match) throw new Error(`No rule for ${selector} in globals.css`);
  return match[1]!;
}

function token(name: string): string {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(tokensCss);
  if (!match) throw new Error(`No ${name} in tokens.css`);
  return match[1]!.trim();
}

describe("view transition names", () => {
  it("are plain CSS identifiers, all different", () => {
    const names = [
      PAGE_TRANSITION_CLASS,
      MORPH_CLASS,
      HEADER_TRANSITION_NAME,
      FOOTER_TRANSITION_NAME,
      GUIDE_TRANSITION_NAME,
      STILL_CLASS,
      GLIDE_CLASS,
      TAB_INK_NAME,
      ...Object.values(STILL_PARTS),
      ...Object.values(SHARED_ELEMENTS),
    ];
    for (const name of names) expect(name).toMatch(/^tl-[a-z][a-z-]*$/);
    expect(new Set(names).size).toBe(names.length);
  });

  it("give a shared element the morph class plus the class of its kind", () => {
    expect(morphClass("trigger")).toBe(`${MORPH_CLASS} ${MORPH_CLASS}-trigger`);
    expect(morphClass("panel")).toBe(`${MORPH_CLASS} ${MORPH_CLASS}-panel`);
  });

  it("are exported by @/components/motion", () => {
    expect(motion.PAGE_TRANSITION_CLASS).toBe(PAGE_TRANSITION_CLASS);
    expect(motion.HEADER_TRANSITION_NAME).toBe(HEADER_TRANSITION_NAME);
    expect(motion.FOOTER_TRANSITION_NAME).toBe(FOOTER_TRANSITION_NAME);
    expect(motion.GUIDE_TRANSITION_NAME).toBe(GUIDE_TRANSITION_NAME);
    expect(motion.SHARED_ELEMENTS).toBe(SHARED_ELEMENTS);
    expect(motion.morphClass).toBe(morphClass);
  });
});

describe("globals.css 'Page transitions'", () => {
  it("fades the old page out and the new one in, rising, on the page timing tokens", () => {
    expect(ruleBody(`::view-transition-old(.${PAGE_TRANSITION_CLASS})`)).toMatch(
      /animation:\s*tl-page-out\b.*var\(--dur-page\).*var\(--ease-out\)/,
    );
    expect(ruleBody(`::view-transition-new(.${PAGE_TRANSITION_CLASS})`)).toMatch(
      /animation:\s*tl-page-in\s+var\(--dur-page\)\s+var\(--ease-out\)/,
    );
    expect(globalsCss).toMatch(/@keyframes tl-page-in\s*\{[^}]*translate:\s*0 var\(--page-rise\)/);
    expect(globalsCss).toMatch(/@keyframes tl-page-out\s*\{[^}]*opacity:\s*0/);
  });

  it("keeps the header still: no group animation, the old picture never drawn", () => {
    expect(ruleBody(`::view-transition-group(${HEADER_TRANSITION_NAME})`)).toMatch(
      /animation:\s*none/,
    );
    expect(ruleBody(`::view-transition-old(${HEADER_TRANSITION_NAME})`)).toMatch(/display:\s*none/);
    expect(ruleBody(`::view-transition-new(${HEADER_TRANSITION_NAME})`)).toMatch(
      /animation:\s*none/,
    );
  });

  it("keeps the guide's layer live and above the pages", () => {
    const group = ruleBody(`::view-transition-group(${GUIDE_TRANSITION_NAME})`);
    expect(group).toMatch(/animation:\s*none/);
    expect(group).toMatch(/z-index:\s*102/);
    expect(ruleBody(`::view-transition-old(${GUIDE_TRANSITION_NAME})`)).toMatch(/display:\s*none/);
    expect(ruleBody(`::view-transition-new(${GUIDE_TRANSITION_NAME})`)).toMatch(
      /animation:\s*none/,
    );
  });

  it("keeps the frame still: the left menu, the title row, the tab rows, the bottom bar", () => {
    expect(ruleBody(`::view-transition-group(.${STILL_CLASS})`)).toMatch(/animation:\s*none/);
    expect(ruleBody(`::view-transition-group(.${STILL_CLASS})`)).toMatch(/z-index:\s*100/);
    expect(ruleBody(`::view-transition-old(.${STILL_CLASS})`)).toMatch(/display:\s*none/);
    expect(ruleBody(`::view-transition-new(.${STILL_CLASS})`)).toMatch(/animation:\s*none/);
    // a part with no partner on the other page moves with its page
    expect(ruleBody(`::view-transition-old(.${STILL_CLASS}):only-child`)).toMatch(/tl-page-out/);
    expect(ruleBody(`::view-transition-new(.${STILL_CLASS}):only-child`)).toMatch(/tl-page-in/);
    expect(stillPart(STILL_PARTS.rail)).toEqual({
      viewTransitionName: "tl-rail",
      viewTransitionClass: STILL_CLASS,
    });
  });

  it("glides the active tab's underline above the still tab row", () => {
    const group = ruleBody(`::view-transition-group(.${GLIDE_CLASS})`);
    expect(group).toMatch(/z-index:\s*101/);
    expect(group).toMatch(/animation-duration:\s*var\(--dur-ink\)/);
    expect(group).toMatch(/animation-timing-function:\s*var\(--ease-emph\)/);
  });

  it("brings the footer in with the new page", () => {
    expect(ruleBody(`::view-transition-old(${FOOTER_TRANSITION_NAME})`)).toMatch(/display:\s*none/);
    expect(ruleBody(`::view-transition-new(${FOOTER_TRANSITION_NAME})`)).toMatch(/tl-page-in/);
  });

  it("styles the morph and both of its directions", () => {
    expect(ruleBody(`::view-transition-group(.${MORPH_CLASS})`)).toMatch(
      /animation-duration:\s*var\(--dur-morph\)/,
    );
    for (const kind of ["panel", "trigger"] as const) {
      expect(ruleBody(`::view-transition-old(.${MORPH_CLASS}-${kind})`)).toMatch(/tl-morph-out/);
      expect(ruleBody(`::view-transition-new(.${MORPH_CLASS}-${kind})`)).toMatch(/tl-morph-in/);
    }
  });

  it("lets clicks through the transition overlay", () => {
    expect(ruleBody("::view-transition")).toMatch(/pointer-events:\s*none/);
  });

  it("switches pages at once under reduced motion, unless `?motion=on`, and with `?motion=off`", () => {
    const reduced =
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root:not\(\[data-motion="on"\]\)::view-transition-group\(\*\)[^{]*\{\s*animation-duration:\s*0s !important;/;
    expect(globalsCss).toMatch(reduced);
    expect(ruleBody(':root[data-motion="off"]::view-transition-group(*)')).toMatch(
      /animation-duration:\s*0s !important/,
    );
  });
});

describe("tokens.css page transition timings", () => {
  it("defines the crossfade, the rise, the morph and the sweep", () => {
    expect(token("--dur-page")).toMatch(/^\d+ms$/);
    expect(token("--page-rise")).toMatch(/^\d+px$/);
    expect(token("--dur-morph")).toMatch(/^\d+ms$/);
    expect(token("--dur-sweep")).toMatch(/^\d+ms$/);
  });

  it("keeps the page crossfade short: a slight rise, under a third of a second", () => {
    expect(parseInt(token("--dur-page"), 10)).toBeLessThanOrEqual(320);
    expect(parseInt(token("--page-rise"), 10)).toBeLessThanOrEqual(16);
  });
});

describe("without React's <ViewTransition>", () => {
  it("PageTransition renders the page alone", () => {
    const { container } = render(
      <PageTransition>
        <main id="main">page</main>
      </PageTransition>,
    );
    expect(container.innerHTML).toBe('<main id="main">page</main>');
  });

  it("SharedElement renders its element alone", () => {
    const { container } = render(
      <SharedElement name={SHARED_ELEMENTS.signUpCard} kind="panel">
        <section aria-label="card" />
      </SharedElement>,
    );
    expect(screen.getByRole("region", { name: "card" })).toBeInTheDocument();
    expect(container.innerHTML).toBe('<section aria-label="card"></section>');
  });
});
