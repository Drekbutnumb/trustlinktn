import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import {
  ASK_FIELDS,
  NEXTS,
  OPEN_STATUSES,
  PRIVATE_LINES,
  SEES,
  SENT_STEPS,
  type PrivateSet,
} from "../data";
import { hasContent, readDraftData, readStart } from "../start";

const ORDER = "0b6d6f0e-6a41-4b55-9f0e-0d6a1c2b3c4d";
const DRAFT = "5c1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";

const from = (query: string) => {
  const params = new URLSearchParams(query);
  return (key: string) => params.get(key);
};

describe("where the window starts", () => {
  it("reads who, the order, the draft and the related claim from the address", () => {
    expect(readStart(from(`about=company&order=${ORDER}&related=${DRAFT}`))).toEqual({
      about: "company",
      draft: null,
      order: ORDER,
      related: DRAFT,
      proofs: null,
    });
    expect(readStart(from(`draft=${DRAFT}`)).draft).toBe(DRAFT);
    // a purchase of "Mes preuves": its files come in at once
    expect(readStart(from(`about=store&proofs=${ORDER}`)).proofs).toBe(ORDER);
  });

  it("follows the assistant's direction when no 'about' is given", () => {
    expect(readStart(from("direction=to_delivery")).about).toBe("company");
    expect(readStart(from("direction=seller_to_buyer")).about).toBe("buyer");
    expect(readStart(from("about=nobody")).about).toBe("store");
  });

  it("drops anything that is not an id (a number never travels in the address)", () => {
    const start = readStart(from("order=22123456&draft=x&related=../a&proofs=x"));
    expect([start.order, start.draft, start.related, start.proofs]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("a draft read back", () => {
  it("keeps what the window saved", () => {
    const data = readDraftData({
      about: "number",
      provider: "d17",
      title: "Payé par D17, rien reçu",
      text: "J'ai payé 85 DT le 12/09.",
      original: "jai payé 85dt",
      timeline: [{ date: "2026-09-12", time: "10:00", text: "Paiement" }],
      orderId: ORDER,
      names: { e1: "capture.png", e2: 3 },
      reviewed: ["e1", 4],
    });
    expect(data.about).toBe("number");
    expect(data.provider).toBe("d17");
    expect(data.original).toBe("jai payé 85dt");
    expect(data.timeline).toEqual([{ date: "2026-09-12", time: "10:00", text: "Paiement" }]);
    expect(data.orderId).toBe(ORDER);
    expect(data.names).toEqual({ e1: "capture.png" });
    expect(data.reviewed).toEqual(["e1"]);
  });

  it("reads an older draft (the post page's, or before the holes) with defaults", () => {
    const data = readDraftData({ about: "store", title: "Sac", text: "Rien reçu" });
    expect(data.provider).toBe("phone");
    expect(data.companyTarget).toBe("company");
    expect(data.type).toBeNull();
    expect(data.orderId).toBeNull();
    expect(readDraftData(null).about).toBe("store");
  });

  it("asks before closing only when something is written", () => {
    expect(hasContent({ title: "", text: " ", targetInput: "" }, 0)).toBe(false);
    expect(hasContent({ title: "", text: "", targetInput: "" }, 1)).toBe(true);
    expect(hasContent({ title: "Sac", text: "", targetInput: "" }, 0)).toBe(true);
  });
});

describe("every line of the lists has its words", () => {
  const claim = (fr as unknown as { claim: Record<string, unknown> }).claim;
  const has = (path: string) =>
    path
      .split(".")
      .reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], claim) !==
    undefined;

  it("who will see what, what happens next, the sent screen", () => {
    for (const set of ["public", "private"] as const) {
      for (const row of SEES[set]) {
        expect(has(`sees.${set}.${row.key}.k`), row.key).toBe(true);
        expect(has(`sees.${set}.${row.key}.v`), row.key).toBe(true);
      }
      for (const key of NEXTS[set]) expect(has(`nexts.${set}.${key}.v`), key).toBe(true);
      for (const s of SENT_STEPS[set])
        expect(has(`sent.steps.${set}.${s.key}.v`), s.key).toBe(true);
    }
    for (const set of Object.keys(PRIVATE_LINES) as PrivateSet[]) {
      for (const key of PRIVATE_LINES[set]) expect(has(`private.${set}.${key}.v`), key).toBe(true);
    }
  });

  it("what the helper could not find, and the open dispute's status", () => {
    for (const code of ASK_FIELDS.keys()) expect(has(`story.ask.${code}`), code).toBe(true);
    for (const status of OPEN_STATUSES) expect(has(`who.openStatus.${status}`), status).toBe(true);
  });
});
