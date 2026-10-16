import { describe, expect, it } from "@jest/globals";

import {
  aboutIcon,
  aboutsFor,
  addDays,
  allowedAbout,
  answerDays,
  ASK_STEP,
  CHECK_STEP,
  claimTypesFor,
  completeTime,
  FACT_DAY,
  hoursLeft,
  kindOptions,
  monthGrid,
  needsPicture,
  newDraftId,
  noteKeyOf,
  partyOf,
  previewFacts,
  privateSetOf,
  proofsFromDraft,
  proofStatus,
  sanitizeAmount,
  sanitizeTime,
  shiftMonth,
  splitNumbers,
  START_PARAMS,
  STEPS,
  stepDone,
  stillReading,
  withSuggestions,
  type Proof,
} from "../data";
import { ASK_FIELDS } from "../web/data";
import {
  checklist,
  isPrivateTarget,
  limitReached,
  numbersIn,
  timelineOf,
  type CheckKey,
  type ClaimDraftState,
} from "../web/rules";
import { hasContent, readDraftData, readStart, type DraftData } from "../web/start";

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
  consent: true,
};

const proof = (over: Partial<Proof> = {}): Proof => ({
  key: "k1",
  id: "e1",
  kind: "chat_screenshot",
  image: true,
  toMask: false,
  masked: false,
  name: "capture.png",
  mime: "image/png",
  status: "ready",
  ratio: 1,
  uri: "file:///capture.png",
  local: true,
  suggestions: [],
  boxes: [],
  processing: "done",
  ...over,
});

describe("who it is about", () => {
  it("offers a buyer only to a verified store", () => {
    expect(aboutsFor(false)).toEqual(["store", "number", "company"]);
    expect(aboutsFor(true)).toEqual(["store", "number", "company", "buyer"]);
    expect(allowedAbout("buyer", false)).toBe("store");
    expect(allowedAbout("buyer", true)).toBe("buyer");
    expect(allowedAbout("company", false)).toBe("company");
  });

  it("uses the website's icons", () => {
    expect(aboutIcon("store")).toBe("storefront");
    expect(aboutIcon("company")).toBe("van");
  });

  it("keeps numbers, buyers and agents private (hard rule)", () => {
    expect(isPrivateTarget("store", "company")).toBe(false);
    expect(isPrivateTarget("company", "company")).toBe(false);
    expect(isPrivateTarget("company", "agent")).toBe(true);
    expect(isPrivateTarget("number", "company")).toBe(true);
    expect(isPrivateTarget("buyer", "company")).toBe(true);
    expect(privateSetOf("number")).toBe("number");
    expect(privateSetOf("buyer")).toBe("buyer");
    expect(privateSetOf("company")).toBe("agent");
    expect(partyOf("company")).toBe("company");
    expect(partyOf("store")).toBe("store");
    expect(noteKeyOf("company", "agent")).toBe("agent");
    expect(noteKeyOf("company", "company")).toBe("company");
    expect(noteKeyOf("number", "agent")).toBe("number");
  });
});

describe("the steps", () => {
  it("has one screen per part of the window; every check and every missing fact has its screen", () => {
    expect(STEPS).toEqual(["who", "story", "proofs", "review"]);
    const keys: CheckKey[] = checklist(base, "2026-10-05").map((c) => c.key);
    for (const key of keys) expect(STEPS).toContain(CHECK_STEP[key]);
    for (const field of ASK_FIELDS.values()) expect(STEPS).toContain(ASK_STEP[field]);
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

  it("asks for the required kinds on the proofs screen", () => {
    const missing = checklist({ ...base, required: [["delivery_slip"]] }, "2026-10-05");
    expect(stepDone("proofs", missing)).toBe(false);
  });

  it("waits for 'J'ai compris qui verra quoi' before sending", () => {
    const noConsent = checklist({ ...base, consent: false }, "2026-10-05");
    expect(stepDone("review", noConsent)).toBe(false);
    expect(noConsent.find((c) => c.key === "consent")?.state).toBe("todo");
  });

  it("lets masking only warn, never block the review", () => {
    const masking = checklist(
      { ...base, proofs: [{ ...base.proofs[0], toMask: true }] },
      "2026-10-05",
    );
    expect(stepDone("review", masking)).toBe(true);
  });
});

describe("what happened", () => {
  const types = [
    { code: "not_received", direction: "buyer_to_seller", reporter_roles: null },
    { code: "fake_listing", direction: "either", reporter_roles: null },
    { code: "refused", direction: "seller_to_buyer", reporter_roles: null },
    { code: "lost_parcel", direction: "to_delivery", reporter_roles: ["store", "buyer"] },
    { code: "cod_withheld", direction: "to_delivery", reporter_roles: ["store"] },
  ];
  const codes = (list: { code: string }[]) => list.map((x) => x.code);

  it("offers the direction's types and the 'either' ones, not for a delivery report", () => {
    expect(codes(claimTypesFor(types, "buyer_to_seller", "buyer"))).toEqual([
      "not_received",
      "fake_listing",
    ]);
    expect(codes(claimTypesFor(types, "seller_to_buyer", "buyer"))).toEqual([
      "fake_listing",
      "refused",
    ]);
  });

  it("filters a delivery report's types by the reporter's role", () => {
    expect(codes(claimTypesFor(types, "to_delivery", "buyer"))).toEqual(["lost_parcel"]);
    expect(codes(claimTypesFor(types, "to_delivery", "store"))).toEqual([
      "lost_parcel",
      "cod_withheld",
    ]);
  });

  it("counts the days to answer like the website", () => {
    expect(answerDays(7, 14)).toBe(7);
    expect(answerDays(null, 14)).toBe(14);
    expect(answerDays(undefined, "x")).toBe(10);
  });

  it("filters the amount", () => {
    expect(sanitizeAmount("1 250,500 DT")).toBe("1250.500");
  });

  it("cuts the story around the numbers the public never reads", () => {
    const text = "Appelé le 98 100 200 deux fois.";
    expect(splitNumbers(text, numbersIn(text))).toEqual([
      { text: "Appelé le ", masked: false },
      { text: "98 100 200", masked: true },
      { text: " deux fois.", masked: false },
    ]);
    expect(splitNumbers("", [])).toEqual([]);
    expect(splitNumbers("Rien ici", [])).toEqual([{ text: "Rien ici", masked: false }]);
  });
});

describe("the storyline", () => {
  it("types an hour with its colon, within a day", () => {
    expect(sanitizeTime("")).toBe("");
    expect(sanitizeTime("1")).toBe("1");
    expect(sanitizeTime("14")).toBe("14");
    expect(sanitizeTime("143")).toBe("14:3");
    expect(sanitizeTime("1430")).toBe("14:30");
    expect(sanitizeTime("14:30x")).toBe("14:30");
    expect(sanitizeTime("09:301")).toBe("09:30");
    // an hour that cannot have two digits is read as one
    expect(sanitizeTime("9")).toBe("9");
    expect(sanitizeTime("93")).toBe("09:3");
    expect(sanitizeTime("930")).toBe("09:30");
    expect(sanitizeTime("2575")).toBe("02:57");
    expect(sanitizeTime("1475")).toBe("14:59");
  });

  it("completes the hour when the box is left", () => {
    expect(completeTime("")).toBe("");
    expect(completeTime("9")).toBe("09:00");
    expect(completeTime("14")).toBe("14:00");
    expect(completeTime("930")).toBe("09:30");
    expect(completeTime("14:3")).toBe("14:30");
    expect(completeTime("14:30")).toBe("14:30");
  });

  it("sends the lines the website's way", () => {
    expect(
      timelineOf([
        { date: "2026-10-01", time: completeTime("9"), text: "Colis remis au livreur" },
        { date: "2026-10-03", time: "", text: "Marqué livré" },
        { date: "", time: "", text: "sans jour" },
      ]),
    ).toEqual([
      { at: "2026-10-01T09:00:00", event: "Colis remis au livreur" },
      { at: "2026-10-03T00:00:00", event: "Marqué livré" },
    ]);
  });
});

describe("the daily limit", () => {
  it("says the hours left, at least one", () => {
    expect(hoursLeft(null)).toBeNull();
    expect(hoursLeft(undefined)).toBeNull();
    expect(hoursLeft(30)).toBe(1);
    expect(hoursLeft(3 * 3600 + 1)).toBe(4);
    expect(limitReached({ filed_today: 3, claims_per_user_per_day: 3 })).toBe(true);
    expect(limitReached({ filed_today: 2, claims_per_user_per_day: 3 })).toBe(false);
  });
});

describe("the address and the draft", () => {
  it("reads the website's address, the assistant's direction included", () => {
    const get = (q: Record<string, string>) => (k: string) => q[k] ?? null;
    const order = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(readStart(get({ about: "buyer", order }))).toEqual({
      about: "buyer",
      draft: null,
      order,
      related: null,
      proofs: null,
    });
    expect(readStart(get({ direction: "to_delivery" })).about).toBe("company");
    expect(readStart(get({ order: "not-a-uuid" })).order).toBeNull();
    // a purchase of "Mes preuves" whose files come in at once (an id only)
    expect(readStart(get({ about: "store", proofs: order })).proofs).toBe(order);
    expect(readStart(get({ proofs: "../x" })).proofs).toBeNull();
  });

  it("shows the public card's day as the dispute's facts do, never the stored date", () => {
    const day = (d: Date) =>
      new Intl.DateTimeFormat("fr", { ...FACT_DAY, timeZone: "Africa/Tunis" }).format(d);
    const words = {
      amount: "MONTANT",
      date: "DATE",
      type: "TYPE",
      amountValue: (a: string) => `${a} DT`,
      day,
    };
    expect(
      previewFacts(
        { amount: "89", incidentDate: "2026-10-15", typeName: "Payé, rien reçu" },
        words,
      ),
    ).toEqual([
      { k: "MONTANT", v: "89 DT" },
      { k: "DATE", v: "15/10/2026" },
      { k: "TYPE", v: "Payé, rien reçu" },
    ]);
    // only what was given
    expect(previewFacts({ amount: "", incidentDate: "2026-01-01", typeName: null }, words)).toEqual(
      [{ k: "DATE", v: "01/01/2026" }],
    );
  });

  it("hands the flow every key the address is read with (`?proofs=` included)", () => {
    const read = new Set<string>();
    readStart((k) => {
      read.add(k);
      return null;
    });
    expect([...read].sort()).toEqual([...START_PARAMS].sort());
  });

  it("keeps the same draft keys as the website, so a draft opens in either", () => {
    const data: DraftData = {
      about: "company",
      provider: "phone",
      companyTarget: "agent",
      carrier: "colisexpress",
      targetInput: "+216 98 100 200",
      title: "Colis jamais livré",
      text: "Le livreur a marqué livré le 3/10.",
      original: "il a dit livré mais rien",
      incidentDate: "2026-10-03",
      amount: "45.5",
      type: "lost_parcel",
      timeline: [{ date: "2026-10-03", time: "09:00", text: "Marqué livré" }],
      orderId: null,
      related: "0f8fad5b-d9cb-469f-a165-70867728950e",
      names: { e1: "capture.png" },
      reviewed: ["e1"],
    };
    const back = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
    expect(readDraftData(back)).toEqual(data);
    expect(hasContent(data, 0)).toBe(true);
    expect(hasContent({ title: " ", text: "", targetInput: "" }, 0)).toBe(false);
    expect(hasContent({ title: "", text: "", targetInput: "" }, 1)).toBe(true);
  });

  it("makes uuid-shaped ids", () => {
    let seed = 0;
    const id = newDraftId(() => (seed += 0.37) % 1);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newDraftId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("the proofs", () => {
  it("brings a draft's files back with their names and masking", () => {
    const list = proofsFromDraft(
      [
        { id: "e9", kind: "chat_screenshot", mime: "image/png", processing_status: "done" },
        { id: "e8", kind: "other", mime: "application/pdf", processing_status: "done" },
      ],
      { e9: "capture.png" },
      ["e9"],
    );
    expect(list[0]).toMatchObject({
      key: "e9",
      id: "e9",
      name: "capture.png",
      image: true,
      masked: true,
      status: "ready",
      uri: null,
      local: false,
    });
    expect(list[1]).toMatchObject({ name: "", image: false, masked: false });
  });

  it("opens a restored picture only when the account lets me", () => {
    expect(needsPicture({ mime: "image/jpeg", viewable: true })).toBe(true);
    expect(needsPicture({ mime: "image/jpeg" })).toBe(true);
    expect(needsPicture({ mime: "image/jpeg", viewable: false })).toBe(false);
    expect(needsPicture({ mime: "video/mp4", viewable: true })).toBe(false);
  });

  it("takes the proposed zones and the saved masks", () => {
    const zone = { x: 0.1, y: 0.4, w: 0.3, h: 0.05 };
    const s = {
      suggestions: [{ ...zone, kind: "phone" as const, source: "ocr" as const, confidence: 0.9 }],
      boxes: [zone],
      processing_status: "done",
    };
    const p = withSuggestions(proof(), s);
    expect(p).toMatchObject({ toMask: true, boxes: [zone], processing: "done" });
    expect(
      withSuggestions(proof(), { suggestions: [], boxes: [], processing_status: "done" }),
    ).toMatchObject({ toMask: false });
    expect(stillReading("pending")).toBe(true);
    expect(stillReading("processing")).toBe(true);
    expect(stillReading("done")).toBe(false);
  });

  it("says the website's line under a proof", () => {
    const zone = { x: 0, y: 0, w: 0.5, h: 0.5 };
    const suggestion = {
      ...zone,
      kind: "face" as const,
      source: "face_detector" as const,
      confidence: null,
    };
    expect(proofStatus(proof({ image: false }))).toBeNull();
    expect(proofStatus(proof({ status: "uploading" }))).toEqual({ key: "sending" });
    expect(proofStatus(proof({ masked: true, boxes: [zone] }))).toEqual({ key: "maskedN", n: 1 });
    expect(proofStatus(proof({ suggestions: [suggestion] }))).toEqual({ key: "toMaskN", n: 1 });
    expect(proofStatus(proof({ processing: "pending" }))).toEqual({ key: "reading" });
    expect(proofStatus(proof())).toEqual({ key: "nothing" });
  });

  it("offers every active kind, the proof's own first when it is not one", () => {
    expect(kindOptions(["chat_screenshot", "other"], "other")).toEqual([
      "chat_screenshot",
      "other",
    ]);
    expect(kindOptions(["chat_screenshot"], "old_kind")).toEqual(["old_kind", "chat_screenshot"]);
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
