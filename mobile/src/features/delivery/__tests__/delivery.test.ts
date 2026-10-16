/**
 * The delivery screens' rules on the phone: the stat cells of a card and of a company, the grid's
 * rows, the company's failures, the disputes' pages; and the website's shared rules as the phone
 * reads them (the address's company code, the name order, the counts).
 */
import { describe, expect, it } from "@jest/globals";

import { appendDisputes, failureOf, inRows, statCells } from "../logic";
import type { Company, DisputeCard } from "../web/api";
import { byName, claimCounts, companyParam, countRows } from "../web/rules";

describe("the delivery facts", () => {
  it("shows the rate and the time on a card, all six on a company", () => {
    expect(statCells(true).map((c) => c.key)).toEqual(["deliveredRate", "avgDays"]);
    // the two rates first, then the counts they come from (the website's order)
    expect(statCells(false).map((c) => c.key)).toEqual([
      "deliveredRate",
      "avgDays",
      "orders",
      "delivered",
      "refused",
      "returned",
    ]);
  });

  it("lays the cells in rows", () => {
    expect(inRows([1, 2, 3, 4, 5, 6], 3)).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(inRows([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(inRows([], 2)).toEqual([]);
    expect(inRows([1, 2], 0)).toEqual([[1], [2]]);
  });
});

describe("one company", () => {
  it("says why its facts could not be read", () => {
    expect(failureOf(404)).toBe("missing");
    expect(failureOf(429)).toBe("limited");
    expect(failureOf(500)).toBe("error");
    expect(failureOf(0)).toBe("error");
  });

  it("adds the next page of disputes, a case once", () => {
    const d = (n: string) => ({ case_number: n }) as DisputeCard;
    expect(appendDisputes([d("A"), d("B")], [d("B"), d("C")]).map((x) => x.case_number)).toEqual([
      "A",
      "B",
      "C",
    ]);
  });

  it("reads the company code of the address, never anything else", () => {
    expect(companyParam(" ColisExpress ")).toBe("colisexpress");
    expect(companyParam("colis-express_2")).toBe("colis-express_2");
    expect(companyParam("")).toBeNull();
    expect(companyParam(undefined)).toBeNull();
    expect(companyParam("a")).toBeNull();
    expect(companyParam("../x")).toBeNull();
  });
});

describe("the list", () => {
  it("puts the companies in name order, never by a score", () => {
    const c = (code: string, name: string) => ({ code, name }) as Company;
    expect(
      byName([c("z", "Zitouna"), c("a", "Aramex"), c("c", "ColisExpress")], "fr").map(
        (x) => x.code,
      ),
    ).toEqual(["a", "c", "z"]);
  });

  it("counts the claims under review, in final review and reviewed", () => {
    const claims = {
      under_review: 2,
      under_final_review: 1,
      reviewed_total: 4,
      under_review_by_type: {},
      under_final_review_by_type: {},
      by_type: { late: 3, lost: 1, broken: 0 },
      by_status: {},
      by_outcome: {},
      tier: "verified",
    };
    expect(claimCounts(claims)).toEqual({ review: 2, final: 1, reviewed: 4, total: 7 });
    expect(countRows(claims.by_type)).toEqual([
      ["late", 3],
      ["lost", 1],
    ]);
  });
});
