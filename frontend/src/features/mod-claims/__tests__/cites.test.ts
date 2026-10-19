import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { citeKind, foundByFile, viewerQuery, wordsByFile } from "../data";

describe("cites with the words read", () => {
  it("keys the cited lines by file and drops empty ones", () => {
    const found = foundByFile([
      { evidence_id: "e1", words: ["w3", "w4"], quote: "89 dt", kind: "amount" },
      { evidence_id: "e2", words: [], quote: null, kind: "phone" },
    ]);
    expect(Object.keys(found)).toEqual(["e1"]);
    expect(found.e1?.quote).toBe("89 dt");
    expect(foundByFile(undefined)).toEqual({});
  });

  it("turns brief item words into the same shape", () => {
    expect(wordsByFile({ e1: ["w1"], e2: [] })).toEqual({ e1: { words: ["w1"] } });
  });

  it("links to the viewer with the word ids, or without them", () => {
    expect(viewerQuery({ words: ["w1", "w2"] })).toBe("?words=w1,w2");
    expect(viewerQuery({ words: [] })).toBe("");
    expect(viewerQuery(undefined)).toBe("");
  });

  it("knows the kinds of what was read", () => {
    expect(citeKind("amount")).toBe("amount");
    expect(citeKind("verdict")).toBeNull();
  });

  it("has the words in every language", () => {
    for (const m of [fr, ar, en]) {
      const cites = (m as { modClaims: { cites: Record<string, string> } }).modClaims.cites;
      expect(Object.keys(cites).sort()).toEqual(["lines", "open", "phone"]);
    }
  });
});
