import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  CHAPTERS,
  chapterMinutes,
  chapterSteps,
  chaptersFor,
  nextChapter,
  nextStep,
  positionOf,
  previousStep,
  STEPS,
  stepPath,
  stepsFor,
  type GuideContext,
} from "../data";

const BUYER: GuideContext = { track: "buyer", storeKind: null, storeSlug: null };
const PENDING: GuideContext = { track: "store_pending", storeKind: "social", storeSlug: null };
const SOCIAL: GuideContext = { track: "store", storeKind: "social", storeSlug: "chic-store" };
const NATIVE: GuideContext = { track: "store", storeKind: "native", storeSlug: "safa-creations" };
const NO_PAGE: GuideContext = { track: "store", storeKind: "social", storeSlug: null };

const keys = (ctx: GuideContext, chapter: Parameters<typeof chapterSteps>[1]) =>
  chapterSteps(ctx, chapter).map((s) => s.key);

describe("the steps of each kind of account", () => {
  it("gives a buyer six essentials, then buying, communities and her account", () => {
    expect(keys(BUYER, "essentials")).toEqual([
      "check",
      "feed",
      "states",
      "claim",
      "proofs",
      "privacy",
    ]);
    expect(keys(BUYER, "shop")).toEqual(["market", "orders", "messages"]);
    expect(keys(BUYER, "community")).toEqual(["communities", "saved"]);
    expect(keys(BUYER, "account")).toEqual(["notifications", "help"]);
    expect(chaptersFor(BUYER).map((c) => c.key)).toEqual([
      "essentials",
      "shop",
      "community",
      "account",
    ]);
  });

  it("starts a store not verified yet with its verification, then a buyer's essentials", () => {
    expect(keys(PENDING, "essentials")).toEqual(["verifyStore", ...keys(BUYER, "essentials")]);
    expect(keys(PENDING, "dashboard")).toEqual([]);
    expect(chaptersFor(PENDING).map((c) => c.key)).not.toContain("dashboard");
  });

  it("gives a verified store its day, its orders, its disputes, its facts and the buyer check", () => {
    expect(keys(SOCIAL, "essentials")).toEqual(["today", "board", "answer", "facts", "buyerCheck"]);
    expect(keys(SOCIAL, "shop")).toEqual(["products", "packing", "messages"]);
    expect(keys(SOCIAL, "dashboard")).toEqual([
      "reputation",
      "delivery",
      "analysis",
      "reportBuyer",
    ]);
    expect(keys(SOCIAL, "community")).toEqual(["communities"]);
    expect(keys(SOCIAL, "account")).toEqual(["otherPages", "notifications", "help"]);
  });

  it("shows a store born here how to link its pages, and a store with pages its other pages", () => {
    expect(keys(NATIVE, "essentials")).toEqual([...keys(SOCIAL, "essentials"), "linkPages"]);
    expect(keys(NATIVE, "account")).toEqual(["notifications", "help"]);
    expect(keys(SOCIAL, "essentials")).not.toContain("linkPages");
  });

  it("skips the store page's step while the store has no public page", () => {
    expect(keys(NO_PAGE, "essentials")).toEqual(["today", "board", "answer", "buyerCheck"]);
  });

  it("orders the steps chapter by chapter, essentials first", () => {
    const order = CHAPTERS.map((c) => c.key);
    for (const ctx of [BUYER, PENDING, SOCIAL, NATIVE]) {
      const chapters = stepsFor(ctx).map((s) => order.indexOf(s.chapter));
      expect([...chapters].sort((a, b) => a - b)).toEqual(chapters);
      expect(stepsFor(ctx)[0]!.chapter).toBe("essentials");
    }
  });
});

describe("the pages of the steps", () => {
  const step = (key: string) => STEPS.find((s) => s.key === key)!;

  it("builds the store page from its slug, encoded", () => {
    expect(stepPath(step("facts"), SOCIAL)).toBe("/stores/chic-store");
    expect(stepPath(step("facts"), { ...SOCIAL, storeSlug: "a b" })).toBe("/stores/a%20b");
    expect(stepPath(step("facts"), NO_PAGE)).toBeNull();
  });

  it("gives the phone app its own path where it differs", () => {
    expect(stepPath(step("claim"), BUYER)).toBe("/disputes/new");
    expect(stepPath(step("claim"), BUYER, "app")).toBe("/claim");
    expect(stepPath(step("check"), BUYER, "app")).toBe("/check");
  });

  it("names every page locale-free, under the app's routes", () => {
    for (const s of STEPS) expect(s.path).toMatch(/^\/[a-z/{}A-Z-]+$/);
  });
});

describe("moving inside a chapter", () => {
  const steps = chapterSteps(BUYER, "essentials");

  it("goes to the first step from none, then step by step, and ends after the last", () => {
    expect(nextStep(steps, null)?.key).toBe("check");
    expect(nextStep(steps, "check")?.key).toBe("feed");
    expect(nextStep(steps, "privacy")).toBeNull();
    expect(nextStep(steps, "unknown")?.key).toBe("check");
    expect(nextStep([], null)).toBeNull();
  });

  it("goes back, never before the first", () => {
    expect(previousStep(steps, "feed")?.key).toBe("check");
    expect(previousStep(steps, "check")).toBeNull();
    expect(previousStep(steps, "unknown")).toBeNull();
  });

  it("says where a step stands in its chapter", () => {
    expect(positionOf(steps, "check")).toEqual({ n: 1, total: 6 });
    expect(positionOf(steps, "privacy")).toEqual({ n: 6, total: 6 });
    expect(positionOf(steps, "unknown")).toEqual({ n: 1, total: 6 });
  });

  it("offers the next chapter not done yet", () => {
    expect(nextChapter(BUYER, [])).toBe("essentials");
    expect(nextChapter(BUYER, ["essentials"])).toBe("shop");
    expect(nextChapter(BUYER, ["essentials", "shop", "community", "account"])).toBeNull();
  });

  it("counts about 25 seconds a step, at least a minute", () => {
    expect(chapterMinutes(1)).toBe(1);
    expect(chapterMinutes(3)).toBe(1);
    expect(chapterMinutes(5)).toBe(2);
    expect(chapterMinutes(6)).toBe(3);
  });
});

describe("the list itself", () => {
  it("has one key per step, server-safe (letters only)", () => {
    const all = STEPS.map((s) => s.key);
    expect(new Set(all).size).toBe(all.length);
    for (const k of all) expect(k).toMatch(/^[a-zA-Z]{1,48}$/);
    for (const c of CHAPTERS) expect(c.key).toMatch(/^[a-z]{1,32}$/);
  });

  it("has the words of every step and chapter in the three languages", () => {
    for (const catalog of [fr, ar, en]) {
      const guide = catalog.guide as {
        steps: Record<string, { title: string; text: string }>;
        chapters: Record<string, string>;
      };
      for (const s of STEPS) {
        expect(guide.steps[s.key]?.title, s.key).toBeTruthy();
        expect(guide.steps[s.key]?.text, s.key).toBeTruthy();
      }
      for (const c of CHAPTERS) expect(guide.chapters[c.key], c.key).toBeTruthy();
    }
  });
});
