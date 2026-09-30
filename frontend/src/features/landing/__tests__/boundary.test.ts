import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * "Client components only where there is state or motion" (docs/frontend-architecture.md,
 * section 9). The landing is composed on the server: the sections are rendered there and
 * handed to the client scan flow as children. Vitest renders everything in one environment,
 * so it cannot see the boundary; this pins it by reading the directive of each file.
 *
 * A file moves from one list to the other only when it gains (or loses) state or motion of
 * its own. What a server file gives a client one must stay plain data or rendered nodes.
 */
const SRC = resolve(process.cwd(), "src");

const isClientModule = (path: string) =>
  /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(
    readFileSync(resolve(SRC, path), "utf8"),
  );

/** Composed on the server (the page and the sections it renders as children). */
const SERVER_FILES = [
  "features/landing/components/LandingPage.tsx",
  "features/landing/components/HeroSection.tsx",
  "features/landing/components/Crescent.tsx",
  "features/journey/components/Journey.tsx",
  "features/roles/components/RoleCards.tsx",
  "features/roles/components/RoleCard.tsx",
  // Numbers a server component reads (`REVEAL_STEP * index`): a plain module, or the server
  // gets a client reference instead of a number.
  "components/motion/timing.ts",
];

/** The scan flow: the only client part of the landing feature. */
const CLIENT_FILES = [
  "features/landing/components/ScanFlow.tsx",
  "features/landing/components/ScanStage.tsx",
  "features/landing/components/ScanLevelMap.tsx",
];

describe("landing: server / client boundary", () => {
  it.each(SERVER_FILES)("%s is not a client module", (path) => {
    expect(isClientModule(path)).toBe(false);
  });

  it.each(CLIENT_FILES)("%s is a client module", (path) => {
    expect(isClientModule(path)).toBe(true);
  });

  it("the page component holds no state itself: no React hook, no handler", () => {
    const source = readFileSync(
      resolve(SRC, "features/landing/components/LandingPage.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/\buse(State|Effect|Callback|Memo|Ref|Context)\b/);
    expect(source).not.toMatch(/\bon[A-Z]\w*=/);
  });
});
