import { describe, expect, it } from "vitest";

import {
  answered,
  linkOf,
  nextStep,
  previousStep,
  questionNumber,
  type TicketDraft,
} from "../tickets/rules";

const draft = (p: Partial<TicketDraft> = {}): TicketDraft => ({
  subject: "store",
  needsTarget: true,
  proofRequired: true,
  targetId: null,
  link: "",
  reason: null,
  text: "",
  textBad: false,
  proofs: 0,
  ...p,
});

describe("the ticket window", () => {
  it("answers a question only when it is complete", () => {
    expect(answered(draft())).toEqual([true, false, false, false]);
    expect(answered(draft({ link: "https://instagram.com/x" }))[1]).toBe(true);
    const full = draft({
      targetId: "t1",
      reason: "store_pay_first",
      text: "La boutique demande un acompte par D17.",
    });
    // a store needs a proof
    expect(answered(full)[3]).toBe(false);
    expect(answered({ ...full, proofs: 1 })[3]).toBe(true);
    // a label word blocks
    expect(answered({ ...full, proofs: 1, textBad: true })[3]).toBe(false);
  });

  it("skips 'which one' for a subject that points at nothing", () => {
    const account = draft({ subject: "account", needsTarget: false, proofRequired: false });
    expect(nextStep(1, account)).toBe(3);
    expect(previousStep(3, account)).toBe(1);
    expect(questionNumber(3, account)).toEqual({ n: 2, total: 3 });
    expect(questionNumber(2, draft())).toEqual({ n: 2, total: 4 });
  });

  it("keeps a pasted link only when it looks like one", () => {
    expect(linkOf("  abc ")).toBeNull();
    expect(linkOf(" https://x.tn/p/1 ")).toBe("https://x.tn/p/1");
  });
});
