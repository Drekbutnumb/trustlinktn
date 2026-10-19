import type { Entry, Proof, ThreadView } from "../types";

/** A proof P{n} (no image). */
export function proof(number: number, extra: Partial<Proof> = {}): Proof {
  return {
    number,
    kindLabel: "Capture d'écran",
    src: null,
    awaitingMask: false,
    masked: false,
    file: "image",
    afterReview: false,
    ...extra,
  };
}

/** An entry on the thread. */
export function entry(extra: Partial<Entry> & Pick<Entry, "id" | "side">): Entry {
  return {
    kind: "reply",
    turn: 1,
    at: "2026-09-17T10:00:00Z",
    title: null,
    text: [{ kind: "text", text: "Le même lot, en lumière naturelle." }],
    proofs: [],
    ...extra,
  };
}

/** A public, verified dispute against a store, the store's turn to answer (overrides on top). */
export function makeView(extra: Partial<ThreadView> = {}): ThreadView {
  return {
    claimId: "c-1",
    caseNumber: "TL-2026-0143",
    viewer: "reporter",
    state: "verified",
    status: "awaiting",
    typeLabel: "Article non conforme",
    title: [{ kind: "text", text: "Robe reçue dans une autre couleur" }],
    amount: "89.000",
    currency: "TND",
    incidentDate: "2026-09-12",
    createdAt: "2026-09-15T09:00:00Z",
    target: {
      kind: "store",
      name: "Chic Store",
      initials: "CS",
      platform: "Instagram",
      href: null,
      verified: true,
      link: "instagram.com/chic.store.demo",
      reportHref: null,
    },
    order: null,
    claimantSince: 2025,
    blocks: [
      { type: "rule", label: "check" },
      {
        type: "system",
        line: { id: "s1", at: "2026-09-15T09:00:00Z", key: "filed", tone: "neutral" },
      },
      { type: "rule", label: "turn", turn: 1 },
      {
        type: "entry",
        entry: entry({
          id: "e1",
          side: "buyer",
          kind: "claim",
          turn: 0,
          at: "2026-09-15T09:00:00Z",
          title: [{ kind: "text", text: "Robe reçue dans une autre couleur" }],
          proofs: [proof(1), proof(2)],
        }),
      },
    ],
    turn: {
      awaited: "seller",
      until: "2026-09-26T12:00:00Z",
      canWrite: false,
      canAdd: false,
      late: false,
      limit: false,
    },
    ending: null,
    canPropose: false,
    counts: { entries: 1, proofs: 2 },
    ...extra,
  };
}
