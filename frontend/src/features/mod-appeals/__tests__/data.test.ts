import { describe, expect, it } from "vitest";

import type { Appeal } from "../api";
import {
  APPEAL_FILTERS,
  canOverturn,
  DECISIONS,
  readContext,
  READY_REASONS,
  readyReasons,
  searchable,
  SHORTCUTS,
  TARGET_LOOK,
  TARGET_TYPES,
  targetOf,
} from "../data";

function appeal(over: Partial<Appeal> = {}): Appeal {
  return {
    id: "01a1146f-861a-7d43-a279-fa82932ba661",
    target_type: "claim_outcome",
    target_id: "t1",
    text: "J'ai la vidéo d'ouverture du colis qui montre l'étiquette M.",
    status: "open",
    decision_reason: null,
    created_at: "2026-10-07T03:36:33Z",
    decided_at: null,
    appellant_id: "u1",
    context: {
      claim_id: "c1",
      title: "Taille différente de la commande",
      direction: "buyer_to_seller",
      status: "closed_by_moderation",
      outcome_code: "contradicted",
      outcome_reason: "Le bon de livraison indique la taille L.",
      outcome_set_at: "2026-10-07T03:36:46Z",
      appellant_role: "claimant",
    },
    decision_current: true,
    ...over,
  };
}

describe("what can be appealed", () => {
  it("has a look for every kind", () => {
    for (const k of TARGET_TYPES) expect(TARGET_LOOK[k].icon).toBeTruthy();
    expect(targetOf(appeal())).toBe("claim_outcome");
    expect(targetOf(appeal({ target_type: "something_new" }))).toBeNull();
  });

  it("reads the context of each kind, missing parts as null", () => {
    expect(readContext(appeal())).toMatchObject({
      type: "claim_outcome",
      claimId: "c1",
      outcome: "contradicted",
      appellantRole: "claimant",
    });
    expect(
      readContext(
        appeal({
          target_type: "ownership_rejection",
          context: { handle: "shop", evidence_id: "e1", decision_reason: "Code absent" },
        }),
      ),
    ).toMatchObject({ type: "ownership_rejection", handle: "shop", evidenceId: "e1", url: null });
    expect(
      readContext(appeal({ target_type: "sanction", context: { kind: "filing_suspended" } })),
    ).toMatchObject({ type: "sanction", kind: "filing_suspended", endsAt: null });
    expect(readContext(appeal({ target_type: "other" }))).toBeNull();
  });

  it("searches the text and what the appeal is about", () => {
    expect(searchable(appeal())).toContain("Taille différente de la commande");
  });
});

describe("filters and decisions", () => {
  it("filters by kind and by a decision that changed since", () => {
    const changed = appeal({ id: "2", decision_current: false });
    const test = (id: string, a: Appeal) =>
      (APPEAL_FILTERS.find((f) => f.id === id)!.test as (a: Appeal, now: number) => boolean)(a, 0);
    expect(test("claim_outcome", appeal())).toBe(true);
    expect(test("sanction", appeal())).toBe(false);
    expect(test("changed", changed)).toBe(true);
    expect(test("changed", appeal())).toBe(false);
  });

  it("refuses to overturn a decision that changed since", () => {
    expect(canOverturn(appeal())).toBe(true);
    expect(canOverturn(appeal({ decision_current: false }))).toBe(false);
    expect(canOverturn(appeal({ status: "upheld" }))).toBe(false);
  });

  it("offers the ready reasons that fit the decision and the kind", () => {
    expect(readyReasons("uphold", "claim_outcome", true)).toEqual([
      "factsStand",
      "nothingNew",
      "fileNew",
    ]);
    expect(readyReasons("uphold", "sanction", false)).toEqual([
      "changedSince",
      "factsStand",
      "sanctionMatches",
    ]);
    expect(readyReasons("overturn", "ownership_rejection", true)).toEqual(["codeVisible"]);
    // every kind has at least one ready reason for each decision
    for (const k of TARGET_TYPES)
      for (const d of DECISIONS) expect(readyReasons(d.id, k, true).length).toBeGreaterThan(0);
    expect(new Set(READY_REASONS.map((r) => r.id)).size).toBe(READY_REASONS.length);
  });

  it("has one key per decision, shown in the shortcuts", () => {
    const keys = DECISIONS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(SHORTCUTS.some((s) => s.keys.includes(k))).toBe(true);
    expect(keys).not.toContain("J");
    expect(keys).not.toContain("K");
  });
});
