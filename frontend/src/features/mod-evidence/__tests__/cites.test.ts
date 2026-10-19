import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import type { OcrWord } from "../api";
import {
  citedIds,
  citeMarks,
  MAX_URL_WORDS,
  PARTS,
  partOf,
  SIGN_CODES,
  signLayers,
  signValues,
  wordsParam,
} from "../data";

const word = (id: string, x: number, page: number | null = null): OcrWord => ({
  id,
  text: `line ${id}`,
  x,
  y: 10,
  w: 50,
  h: 20,
  page,
});

describe("cited OCR lines", () => {
  it("reads only plain word ids from the link", () => {
    expect(wordsParam("w1,w2, w2 ,<x>,p0w3")).toEqual(["w1", "w2", "p0w3"]);
    expect(wordsParam(null)).toEqual([]);
    const many = Array.from({ length: 40 }, (_, i) => `w${i}`).join(",");
    expect(wordsParam(many)).toHaveLength(MAX_URL_WORDS);
  });

  it("places the boxes of the chosen lines on the right page", () => {
    const words = [word("w0", 0), word("w1", 100), word("p1w0", 100, 1)];
    const marks = citeMarks(words, new Set(["w1", "p1w0"]), 200, 100);
    expect(marks).toEqual([
      { id: "w1", text: "line w1", frac: { x: 0.5, y: 0.1, w: 0.25, h: 0.2 } },
    ]);
    expect(citeMarks(words, new Set(["p1w0"]), 200, 100, 1).map((m) => m.id)).toEqual(["p1w0"]);
  });

  it("collects the words of every check once", () => {
    expect(citedIds([{ words: ["w1", "w2"] }, { words: ["w2", "w3"] }])).toEqual([
      "w1",
      "w2",
      "w3",
    ]);
  });

  it("has the words in every language", () => {
    for (const m of [fr, ar, en]) {
      const cites = (m as { modEvidence: { cites: Record<string, unknown> } }).modEvidence.cites;
      expect(Object.keys(cites).sort()).toEqual(["checks", "legend", "lines", "linked", "phone"]);
    }
  });
});

describe("signs inside the picture", () => {
  it("offers the error-level layer only when there is one", () => {
    expect(signLayers(true)).toEqual(["lines", "ela", "plain"]);
    expect(signLayers(false)).toEqual(["lines", "plain"]);
  });

  it("keeps only plain values for the words", () => {
    expect(signValues({ clock: "09:12", minutes: 293, words: ["w0"], x: null })).toEqual({
      clock: "09:12",
      minutes: 293,
    });
  });

  it("is its own part", () => {
    expect(PARTS).toContain("signs");
    expect(partOf("signs")).toBe("signs");
  });

  it("has a title and a text for every sign in every language", () => {
    for (const m of [fr, ar, en]) {
      const signs = (m as { modEvidence: { signs: { codes: Record<string, unknown> } } })
        .modEvidence.signs;
      for (const code of SIGN_CODES) expect(signs.codes[code]).toBeTruthy();
    }
  });
});
