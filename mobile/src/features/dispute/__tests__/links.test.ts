import { describe, expect, it } from "@jest/globals";

import { canPasteShots, levelWords, pastedAsset, signInNext } from "../logic";
import { communityShareHref, deliveryReportHref, translatableText } from "../web/rules";
import type { ThreadView } from "../web/types";

function view(over: Partial<ThreadView> = {}): ThreadView {
  return {
    claimId: "c1",
    caseNumber: "TL-2026-0001",
    viewer: "reporter",
    state: "unverified",
    status: "awaiting",
    typeLabel: null,
    typeCode: "paid_not_received",
    title: [{ kind: "text", text: "Colis vide" }],
    amount: "80.000",
    currency: "TND",
    incidentDate: "2026-09-30",
    createdAt: "2026-10-01T10:00:00Z",
    target: {
      kind: "store",
      name: "Chic Store",
      initials: "CS",
      platform: "Instagram",
      href: null,
      verified: true,
      link: null,
      reportHref: null,
    },
    order: null,
    claimantSince: 2025,
    blocks: [],
    turn: null,
    ending: null,
    canPropose: false,
    counts: { entries: 1, proofs: 0 },
    ...over,
  };
}

describe("the thread's links", () => {
  it("offers the delivery company's own claim to a party of a parcel problem", () => {
    expect(deliveryReportHref(view(), false)).toBe("/disputes/new?about=company&related=c1");
    expect(deliveryReportHref(view({ viewer: "store" }), false)).toBe(
      "/disputes/new?about=company&related=c1",
    );
  });

  it("does not offer it to the public, on the public view, nor for another problem", () => {
    expect(deliveryReportHref(view({ viewer: "public" }), false)).toBeNull();
    expect(deliveryReportHref(view(), true)).toBeNull();
    expect(deliveryReportHref(view({ typeCode: "counterfeit" }), false)).toBeNull();
    expect(deliveryReportHref(view({ typeCode: null }), false)).toBeNull();
    const company = view({ target: { ...view().target!, kind: "company" } });
    expect(deliveryReportHref(company, false)).toBeNull();
  });

  it("shares a public dispute in a community, through sign-in for a guest", () => {
    const href = communityShareHref("TL-2026-0001");
    expect(href).toBe("/home?feed=community&share_dispute=TL-2026-0001");
    expect(signInNext(href)).toBe(
      "/sign-in?next=%2Fhome%3Ffeed%3Dcommunity%26share_dispute%3DTL-2026-0001",
    );
  });

  it("translates the entry as the reader sees it (masked parts stay masked)", () => {
    expect(
      translatableText({
        title: [{ kind: "text", text: "Colis vide" }],
        text: [
          { kind: "text", text: "Appelez le " },
          { kind: "mask", what: "phone" },
        ],
      } as never),
    ).toBe("Colis vide\n\nAppelez le •••");
    expect(translatableText({ title: null, text: [] } as never)).toBe("");
  });
});

describe("a screenshot pasted from the clipboard", () => {
  const size = { width: 1080, height: 2340 };

  it("becomes a proof with its type and a file name", () => {
    expect(pastedAsset({ data: "data:image/png;base64,iVBOR", size }, 2)).toEqual({
      uri: "data:image/png;base64,iVBOR",
      width: 1080,
      height: 2340,
      type: "image",
      mimeType: "image/png",
      fileName: "capture-2.png",
    });
    expect(pastedAsset({ data: "data:image/jpeg;base64,/9j/", size }, 1)?.fileName).toBe(
      "capture-1.jpg",
    );
  });

  it("is refused when it is not a proof type", () => {
    expect(pastedAsset({ data: "data:image/gif;base64,R0lG", size }, 1)).toBeNull();
    expect(pastedAsset({ data: "not a data uri", size }, 1)).toBeNull();
  });

  it("is offered where the upload can read it (not on Android)", () => {
    expect(canPasteShots("ios")).toBe(true);
    expect(canPasteShots("web")).toBe(true);
    expect(canPasteShots("android")).toBe(false);
  });
});

describe("the store's public level", () => {
  const words: Record<string, string> = { "corroborated.label": "Corroborés" };
  const tiers = Object.assign((key: never) => words[key as string] ?? String(key), {
    has: (key: never) => (key as string) in words,
  });

  it("words a known tier, never a score", () => {
    expect(levelWords("corroborated", tiers)).toBe("Corroborés");
  });

  it("is null for an unknown code or none", () => {
    expect(levelWords("score_87", tiers)).toBeNull();
    expect(levelWords(null, tiers)).toBeNull();
  });
});
