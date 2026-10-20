import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { pagesOf } from "../adapters";
import { pageKey, PDF_MIME, proofRequests } from "../rules";

describe("a PDF is read as its rendered pages", () => {
  it("asks for each rendered page, never the PDF file", () => {
    expect(proofRequests({ id: "e1", mime: PDF_MIME, viewable: true, pages: 2 })).toEqual([
      { id: "e1", key: "e1", variant: "page", page: 0 },
      { id: "e1", key: "e1#1", variant: "page", page: 1 },
    ]);
    expect(proofRequests({ id: "e1", mime: PDF_MIME, viewable: false, pages: 2 })).toEqual([
      { id: "e1", key: "e1", variant: "redacted" },
    ]);
    expect(proofRequests({ id: "e1", mime: PDF_MIME, viewable: true, pages: null })).toEqual([
      { id: "e1", key: "e1", variant: undefined },
    ]);
  });

  it("keeps images and videos as they were", () => {
    expect(proofRequests({ id: "i", mime: "image/jpeg", viewable: true })).toEqual([
      { id: "i", key: "i", variant: undefined },
    ]);
    expect(proofRequests({ id: "i", mime: "image/jpeg", viewable: false })).toEqual([
      { id: "i", key: "i", variant: "redacted" },
    ]);
  });

  it("collects the page links in order", () => {
    const urls = { e1: "u0", [pageKey("e1", 1)]: "u1", i: "x" };
    expect(pagesOf({ id: "e1", mime: PDF_MIME, pages: 3 }, urls)).toEqual(["u0", "u1"]);
    expect(pagesOf({ id: "i", mime: "image/jpeg", pages: null }, urls)).toEqual([]);
    expect(pagesOf({ id: "e2", mime: PDF_MIME, pages: 2 }, urls)).toEqual([]);
  });

  it("has its words in every language", () => {
    for (const m of [fr, ar, en]) {
      const viewer = (m as { dispute: { viewer: Record<string, string> } }).dispute.viewer;
      expect(viewer.page).toContain("{n}");
      expect(viewer.pdfPages).toBeTruthy();
    }
  });
});
