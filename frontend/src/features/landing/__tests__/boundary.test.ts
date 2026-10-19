import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = resolve(process.cwd(), "src");

const isClientModule = (path: string) =>
  /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(
    readFileSync(resolve(SRC, path), "utf8"),
  );

const SERVER_FILES = [
  "features/landing/components/LandingPage.tsx",
  "features/landing/components/HeroSection.tsx",
  "features/landing/components/Crescent.tsx",
  "features/journey/components/Journey.tsx",
  "features/roles/components/RoleCards.tsx",
  "features/roles/components/RoleCard.tsx",
  "components/motion/timing.ts",
];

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
