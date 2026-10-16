import { describe, expect, it } from "@jest/globals";

import {
  aboutsFor,
  addDays,
  CHECK_STEP,
  draftData,
  evidenceKindFor,
  isPublicAbout,
  maskNumbers,
  masksPending,
  monthGrid,
  needsPicture,
  newDraftId,
  parsePhone,
  proofFromEvidence,
  readDraft,
  sanitizeAmount,
  shiftMonth,
  STEPS,
  stepDone,
  withMasks,
} from "../data";
import { checklist, numbersIn, type ClaimDraftState } from "../web/rules";

const base: ClaimDraftState = {
  about: "store",
  targetOk: true,
  title: "Robe reçue dans une autre couleur",
  text: "Commandée beige le 12/09, reçue marron le 15/09, la boutique dit que c'est la lumière.",
  incidentDate: "2026-09-12",
  labels: [],
  required: [],
  proofs: [{ id: "e1", kind: "chat_screenshot", image: true, toMask: false, masked: false }],
  minPhotos: 1,
};

describe("who it is about", () => {
  it("offers a buyer only to a verified store", () => {
    expect(aboutsFor(false)).toEqual(["store", "number", "company"]);
    expect(aboutsFor(true)).toEqual(["store", "number", "company", "buyer"]);
  });

  it("keeps numbers and buyers private", () => {
    expect(isPublicAbout("store")).toBe(true);
    expect(isPublicAbout("company")).toBe(true);
    expect(isPublicAbout("number")).toBe(false);
    expect(isPublicAbout("buyer")).toBe(false);
  });

  it("reads a Tunisian number like the website", () => {
    expect(parsePhone("98 100 200")).toEqual({ e164: "+21698100200", display: "+216 98 100 200" });
    expect(parsePhone("+216 22 123 456")?.e164).toBe("+21622123456");
    expect(parsePhone("0021622123456")?.e164).toBe("+21622123456");
    expect(parsePhone("2212345")).toBeNull();
    expect(parsePhone("+33 6 12 34 56 78")).toBeNull();
    expect(parsePhone("facebook.com/x")).toBeNull();
  });
});

describe("the steps", () => {
  it("has one screen per part of the window, then the review", () => {
    expect(STEPS).toEqual(["who", "story", "proofs", "review"]);
    for (const step of Object.values(CHECK_STEP)) expect(STEPS).toContain(step);
  });

  it("ticks a step from the website's checklist", () => {
    const ready = checklist(base, "2026-10-05");
    expect(STEPS.every((s) => stepDone(s, ready))).toBe(true);
    const noPhoto = checklist(
      { ...base, proofs: [{ ...base.proofs[0], image: false }] },
      "2026-10-05",
    );
    expect(stepDone("proofs", noPhoto)).toBe(false);
    expect(stepDone("review", noPhoto)).toBe(false);
    expect(stepDone("story", checklist({ ...base, incidentDate: "" }, "2026-10-05"))).toBe(false);
  });

  it("lets masking only warn, never block the review", () => {
    const masking = checklist(
      { ...base, proofs: [{ ...base.proofs[0], toMask: true }] },
      "2026-10-05",
    );
    expect(stepDone("review", masking)).toBe(true);
  });
});

describe("the draft", () => {
  it("round-trips the website's fields", () => {
    const fields = {
      about: "company" as const,
      title: "Colis jamais livré",
      text: "Le livreur a marqué livré le 3/10.",
      incidentDate: "2026-10-03",
      amount: "45.5",
      targetInput: "colisexpress",
    };
    expect(readDraft(draftData(fields), false)).toEqual(fields);
  });

  it("falls back for what an account may not use or a bad value", () => {
    const f = readDraft(
      { about: "buyer", incidentDate: "3 oct", amount: "12,5 DT", title: 4 },
      false,
    );
    expect(f.about).toBe("store");
    expect(f.incidentDate).toBe("");
    expect(f.amount).toBe("12.5");
    expect(f.title).toBe("");
    expect(readDraft({ about: "buyer" }, true).about).toBe("buyer");
    expect(readDraft(null, false).about).toBe("store");
  });

  it("makes uuid-shaped ids", () => {
    let seed = 0;
    const id = newDraftId(() => (seed += 0.37) % 1);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newDraftId()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("brings a draft's files back as proofs", () => {
    const p = proofFromEvidence({ id: "e9", kind: "chat_screenshot", mime: "image/png" });
    expect(p).toMatchObject({ id: "e9", image: true, name: "", uri: null, masked: false });
    expect(proofFromEvidence({ id: "e8", kind: "other", mime: "application/pdf" }).image).toBe(
      false,
    );
  });

  it("opens a restored picture only when the account lets me", () => {
    expect(needsPicture({ mime: "image/jpeg", viewable: true })).toBe(true);
    expect(needsPicture({ mime: "image/jpeg" })).toBe(true);
    expect(needsPicture({ mime: "image/jpeg", viewable: false })).toBe(false);
    expect(needsPicture({ mime: "video/mp4", viewable: true })).toBe(false);
  });

  it("gives a restored proof its masks back", () => {
    const p = proofFromEvidence({ id: "e9", kind: "chat_screenshot", mime: "image/png" });
    const zone = { x: 0.1, y: 0.4, w: 0.3, h: 0.05 };
    const other = { x: 0.5, y: 0.1, w: 0.2, h: 0.2 };
    // masked by me: shown masked, my zones filled
    const mine = withMasks(p, {
      boxes: [zone],
      suggestions: [{ ...other, kind: "face" } as typeof other],
      processing_status: "done",
    });
    expect(mine).toMatchObject({ masked: true, toMask: true, boxes: [zone] });
    // proposed only: still to mask
    const proposed = withMasks(p, { boxes: [], suggestions: [other], processing_status: "done" });
    expect(proposed).toMatchObject({ masked: false, toMask: true, boxes: [other] });
    // nothing found, or no answer: unchanged
    expect(withMasks(p, { boxes: [], suggestions: [], processing_status: "done" })).toBe(p);
    expect(withMasks(p, null)).toBe(p);
    // the checklist counts a masked proof as done
    const checks = checklist({ ...base, proofs: [mine, proposed] }, "2026-10-16");
    expect(checks.find((c) => c.key === "masking")).toMatchObject({ state: "warn", n: 1 });
  });

  it("asks again while the file is still being read", () => {
    expect(masksPending({ boxes: [], suggestions: [], processing_status: "pending" })).toBe(true);
    expect(masksPending({ boxes: [], suggestions: [], processing_status: "processing" })).toBe(
      true,
    );
    expect(masksPending({ boxes: [], suggestions: [], processing_status: "done" })).toBe(false);
    const zone = { x: 0, y: 0, w: 1, h: 1 };
    expect(masksPending({ boxes: [zone], suggestions: [], processing_status: "pending" })).toBe(
      false,
    );
    expect(masksPending(null)).toBe(false);
  });
});

describe("fields", () => {
  it("filters the amount and masks numbers in the preview", () => {
    expect(sanitizeAmount("1 250,500 DT")).toBe("1250.500");
    const text = "Appelé le 98 100 200 deux fois.";
    expect(maskNumbers(text, numbersIn(text))).toBe("Appelé le ••• deux fois.");
  });

  it("gives a file the website's kind", () => {
    expect(evidenceKindFor("image/jpeg")).toBe("chat_screenshot");
    expect(evidenceKindFor("video/mp4")).toBe("other");
  });
});

describe("the date sheet", () => {
  it("counts days across months and years", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("lays a month out in weeks from Monday", () => {
    // October 2026 starts on a Thursday: three blanks, then 31 days, padded to whole weeks.
    const cells = monthGrid(2026, 9);
    expect(cells.slice(0, 4)).toEqual([null, null, null, "2026-10-01"]);
    expect(cells.length % 7).toBe(0);
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(cells.filter(Boolean).at(-1)).toBe("2026-10-31");
  });

  it("moves between months", () => {
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
  });
});
