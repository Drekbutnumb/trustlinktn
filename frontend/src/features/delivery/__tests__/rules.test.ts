import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import type { Company, CompanyClaims } from "../api";
import { DISPUTE_STATES, DISPUTE_STATUSES, STAT_CELLS } from "../data";
import {
  byName,
  claimCounts,
  companyParam,
  countRows,
  dotOf,
  stateOf,
  statusOf,
  tierOf,
} from "../rules";

const claims = (over: Partial<CompanyClaims> = {}): CompanyClaims => ({
  under_review: 1,
  under_review_by_type: {},
  under_final_review: 2,
  under_final_review_by_type: {},
  reviewed_total: 3,
  by_type: {},
  by_status: {},
  by_outcome: {},
  tier: "multiple_reports",
  ...over,
});

const company = (code: string, name: string): Company => ({
  code,
  name,
  website: null,
  claims: claims(),
  stats: {
    orders: 0,
    delivered: 0,
    refused: 0,
    returned: 0,
    delivered_rate: null,
    avg_days_to_deliver: null,
    enough_data: false,
  },
});

describe("companyParam", () => {
  it("takes a company code from the address, nothing else", () => {
    expect(companyParam("colisexpress")).toBe("colisexpress");
    expect(companyParam(" First_Delivery ")).toBe("first_delivery");
    expect(companyParam("")).toBeNull();
    expect(companyParam(null)).toBeNull();
    expect(companyParam("x")).toBeNull();
    expect(companyParam("+216 22 510 101")).toBeNull();
    expect(companyParam("../admin")).toBeNull();
  });
});

describe("the list", () => {
  it("is in name order, never ranked by facts", () => {
    const list = [company("b", "Zitouna Express"), company("a", "ColisExpress")];
    expect(byName(list, "fr").map((c) => c.code)).toEqual(["a", "b"]);
  });

  it("counts the claims by where they stand", () => {
    expect(claimCounts(claims())).toEqual({ review: 1, final: 2, reviewed: 3, total: 6 });
    expect(claimCounts(claims({ under_final_review: undefined })).final).toBe(0);
  });

  it("reads a tier this build does not know as no reports", () => {
    expect(tierOf(claims({ tier: "corroborated" }))).toBe("corroborated");
    expect(tierOf(claims({ tier: "something_new" }))).toBe("no_reports");
  });

  it("tints the pill's dot by the tier, green only once settled, none with nothing on record", () => {
    expect(dotOf("no_reports")).toBeNull();
    expect(dotOf("resolved")).toBe("var(--green)");
    expect(dotOf("under_review")).toBe("var(--faint)");
    expect(dotOf("under_final_review")).toBe("var(--faint)");
    expect(dotOf("single_report")).toBe("var(--tier-one)");
    for (const tier of ["single_report", "multiple_reports", "corroborated", "disputed"] as const) {
      expect(dotOf(tier)).not.toContain("green");
    }
  });

  it("lists counts largest first, zeros left out", () => {
    expect(countRows({ lost_parcel: 1, cod_not_remitted: 3, delay: 0, damaged: 1 })).toEqual([
      ["cod_not_remitted", 3],
      ["damaged", 1],
      ["lost_parcel", 1],
    ]);
    expect(countRows(null)).toEqual([]);
  });
});

describe("the words", () => {
  const words = fr.delivery as unknown as {
    stats: Record<string, string>;
    disputes: { state: Record<string, string>; status: Record<string, string> };
  };

  it("word every stat, state and status", () => {
    for (const cell of STAT_CELLS) {
      expect(words.stats[cell.key], cell.key).toBeTruthy();
      if (cell.sub) expect(words.stats[cell.sub], cell.sub).toBeTruthy();
    }
    // the list shows the two rates: one row of two tiles, never a half-empty one
    expect(STAT_CELLS.filter((c) => c.inList).map((c) => c.key)).toEqual([
      "deliveredRate",
      "avgDays",
    ]);
    expect(STAT_CELLS.length % 3).toBe(0);
    for (const state of DISPUTE_STATES) expect(words.disputes.state[state], state).toBeTruthy();
    for (const status of DISPUTE_STATUSES) {
      expect(words.disputes.status[status], status).toBeTruthy();
    }
    expect(stateOf("verified")).toBe("verified");
    expect(stateOf("guilty")).toBeNull();
    expect(statusOf("unanswered")).toBe("unanswered");
    expect(statusOf("won")).toBeNull();
  });

  it("never print a label word, and never offer an agent", () => {
    const all = JSON.stringify(fr.delivery);
    expect(all).not.toMatch(/arnaque|escroc|fraude|voleur|coupable|scam/i);
    expect(all).not.toMatch(/livreur [A-Z]|\+216/);
  });
});
