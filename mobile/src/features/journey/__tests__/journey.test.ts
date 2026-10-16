import { describe, expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

import { dark, light } from "@/shared/tokens";

import {
  HOW_WE_VERIFY,
  howWeVerifyHref,
  JOURNEY_STEPS,
  PUBLIC_STATES,
  WEBSITE_SECTION,
} from "../data";
import { JOURNEY_DEMO } from "../web/facts";

const MOBILE = path.resolve(__dirname, "../../../..");
const REPO = path.resolve(MOBILE, "..");
const LOCALES = ["fr", "ar", "en"] as const;

const readJson = (file: string) =>
  JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
const webWords = Object.fromEntries(
  LOCALES.map((l) => [l, readJson(path.join(MOBILE, "src/shared/messages", `${l}.json`))]),
);
const appWords = readJson(path.join(MOBILE, "src/features/journey/messages.json")) as Record<
  string,
  Record<string, unknown>
>;

/** The string at `a.b.c`, or undefined. */
function at(words: unknown, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined),
      words,
    );
}

describe("the five steps", () => {
  it("are the website's steps, in its order, with the same accent", () => {
    const source = fs.readFileSync(
      path.join(REPO, "frontend/src/features/journey/data.ts"),
      "utf8",
    );
    const list = source.slice(source.indexOf("JOURNEY_STEPS"));
    const web = [...list.matchAll(/\{\s*id:\s*"(\w+)"(\s*,\s*accent:\s*true)?/g)].map((m) => ({
      id: m[1],
      accent: Boolean(m[2]),
    }));
    expect(web.length).toBeGreaterThan(0);
    expect(JOURNEY_STEPS.map((s) => ({ id: s.id, accent: Boolean(s.accent) }))).toEqual(web);
  });

  it("have a title and a text in every language", () => {
    for (const l of LOCALES) {
      for (const step of JOURNEY_STEPS) {
        expect(typeof at(webWords[l], `journey.steps.${step.id}.title`)).toBe("string");
        expect(typeof at(webWords[l], `journey.steps.${step.id}.text`)).toBe("string");
      }
    }
  });

  it("find every word their demos read", () => {
    const keys = [
      "chatCapture",
      "receipt",
      "required",
      "quote",
      "classified",
      "confidence",
      "fileReceived",
      "fileFacts",
      "confirm",
      "askEvidence",
      "claimBubble",
      "replyBubble",
      "replyChip",
      "underReview",
      "corroborated",
      "count",
      "privateEvidence",
      ...JOURNEY_DEMO.checks.map((c) => `checks.${c}`),
    ];
    for (const l of LOCALES) {
      for (const key of keys) expect(typeof at(webWords[l], `journey.demo.${key}`)).toBe("string");
      for (const key of ["label", "title", "note", "stepsList"]) {
        expect(typeof at(webWords[l], `journey.${key}`)).toBe("string");
      }
    }
  });
});

describe("the public states of a dispute", () => {
  it("go from the automatic checks to a moderator's check; only the last one counts", () => {
    expect(PUBLIC_STATES.map((s) => s.state)).toEqual(["unverified", "final_review", "verified"]);
    expect(PUBLIC_STATES.filter((s) => s.counts).map((s) => s.state)).toEqual(["verified"]);
  });

  it("use the website's names and the app's explanations in every language", () => {
    for (const l of LOCALES) {
      for (const row of PUBLIC_STATES) {
        expect(typeof at(webWords[l], `home.side.guide.states.${row.state}`)).toBe("string");
        expect(typeof at(appWords[l], `journey.states.${row.state}`)).toBe("string");
      }
      for (const key of ["title", "lead", "counts", "notYet"]) {
        expect(typeof at(appWords[l], `journey.states.${key}`)).toBe("string");
      }
      for (const key of ["back", "web"])
        expect(typeof at(appWords[l], `journey.${key}`)).toBe("string");
    }
  });

  it("only use colours of both themes", () => {
    for (const row of PUBLIC_STATES) {
      for (const tone of [row.tone, row.border]) {
        expect(dark.colors).toHaveProperty(tone);
        expect(light.colors).toHaveProperty(tone);
      }
    }
  });

  it("never use a label word", () => {
    const banned = /scammer|fraud|guilty|arnaqueur|escroc|fraude|coupable/i;
    for (const l of LOCALES) expect(JSON.stringify(appWords[l])).not.toMatch(banned);
  });
});

describe("the screen's links", () => {
  it("is a route of the app", () => {
    expect(HOW_WE_VERIFY).toBe("/how-we-verify");
    expect(fs.existsSync(path.join(MOBILE, "src/app/how-we-verify.tsx"))).toBe(true);
  });

  it("carries a scan's tier when there is one", () => {
    expect(howWeVerifyHref()).toBe("/how-we-verify");
    expect(howWeVerifyHref(null)).toBe("/how-we-verify");
    expect(howWeVerifyHref("  ")).toBe("/how-we-verify");
    expect(howWeVerifyHref("corroborated")).toBe("/how-we-verify?tier=corroborated");
    expect(howWeVerifyHref("a b&c")).toBe("/how-we-verify?tier=a%20b%26c");
  });

  it("points 'Voir sur le site' at the website's section", () => {
    expect(WEBSITE_SECTION).toBe("/#verif");
  });
});
