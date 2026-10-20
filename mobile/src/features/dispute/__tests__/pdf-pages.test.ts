import { describe, expect, it } from "@jest/globals";

import ar from "@/shared/messages/ar.json";
import en from "@/shared/messages/en.json";
import fr from "@/shared/messages/fr.json";

import { pagesOf } from "../web/adapters";
import { pageKey, PDF_MIME, proofRequests } from "../web/rules";

describe("a PDF proof in the app is its rendered pages", () => {
  it("asks for the pages, never the PDF file", () => {
    const asked = proofRequests({ id: "e1", mime: PDF_MIME, viewable: true, pages: 2 });
    expect(asked.map((r) => [r.variant, r.page])).toEqual([
      ["page", 0],
      ["page", 1],
    ]);
  });

  it("shows the pages in order", () => {
    const urls = { e1: "u0", [pageKey("e1", 1)]: "u1" };
    expect(pagesOf({ id: "e1", mime: PDF_MIME, pages: 2 }, urls)).toEqual(["u0", "u1"]);
  });

  it("has its words in every language", () => {
    for (const m of [fr, ar, en]) {
      const viewer = (m as { dispute: { viewer: Record<string, string> } }).dispute.viewer;
      expect(viewer.page).toBeTruthy();
      expect(viewer.pdfPages).toBeTruthy();
    }
  });
});
