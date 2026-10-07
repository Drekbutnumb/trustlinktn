import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import {
  AGE_HOURS,
  DECISIONS,
  ERROR_CODES,
  NAV_KEYS,
  READY_REASONS,
  REPORT_REASONS,
  SHOWN_COMMENT_STATUSES,
  STATUS_NOTES,
  ageHours,
  ageTone,
  caseKey,
  countBy,
  decisionForKey,
  decisionsFor,
  filterOf,
  initials,
  matches,
  moveCursor,
  navActionOf,
  nextAfter,
  partOf,
  reasonProblem,
  shares,
  shortId,
  shownStatus,
  statusNoteOf,
  statusOf,
  storeState,
  targetOf,
  type CaseFacts,
} from "../data";

const HOUR = 3_600_000;
const ids = (c: CaseFacts | null) => decisionsFor(c).map((d) => d.id);

describe("URL values", () => {
  it("fall back to the defaults on unknown values", () => {
    expect(partOf("products")).toBe("products");
    expect(partOf("nope")).toBe("reports");
    expect(statusOf(null)).toBe("open");
    expect(statusOf("dismissed")).toBe("dismissed");
    expect(filterOf("pcomment")).toBe("pcomment");
    expect(filterOf("post")).toBe("all");
    expect(targetOf("product")).toBe("product");
    expect(targetOf("comment")).toBeNull();
  });
});

describe("age", () => {
  const now = Date.parse("2026-10-07T12:00:00Z");
  it("counts hours since a date", () => {
    expect(ageHours("2026-10-07T10:00:00Z", now)).toBe(2);
    expect(ageHours(null, now)).toBeNull();
    expect(ageHours("not a date", now)).toBeNull();
  });
  it("turns amber, then red, at the thresholds", () => {
    expect(ageTone(null)).toBe("calm");
    expect(ageTone(AGE_HOURS.warn - 1)).toBe("calm");
    expect(ageTone(AGE_HOURS.warn)).toBe("warn");
    expect(ageTone(AGE_HOURS.red)).toBe("red");
    expect(ageTone(ageHours(new Date(now - 100 * HOUR).toISOString(), now))).toBe("red");
  });
});

describe("decisions", () => {
  const comment = (status: string, openReports = 2): CaseFacts => ({
    kind: "pcomment",
    status,
    openReports,
    canDecide: true,
  });
  it("a visible comment: hide, dismiss, remove", () => {
    expect(ids(comment("visible"))).toEqual(["hide", "dismiss", "remove"]);
  });
  it("a hidden comment: restore, dismiss, remove", () => {
    expect(ids(comment("hidden"))).toEqual(["restore", "dismiss", "remove"]);
  });
  it("a removed comment without open reports: restore only", () => {
    expect(ids(comment("removed", 0))).toEqual(["restore"]);
    expect(ids({ ...comment("removed", 0), removedBy: "moderator" })).toEqual(["restore"]);
  });
  it("a comment its author deleted is never restored; a removal takes it over", () => {
    const deleted = { ...comment("removed"), removedBy: "author", authorDeleted: true };
    expect(ids(deleted)).toEqual(["dismiss", "remove"]);
    const takenOver = { ...comment("removed", 0), removedBy: "moderator", authorDeleted: true };
    expect(ids(takenOver)).toEqual([]);
    expect(decisionForKey(deleted, "u")).toBeNull();
  });
  it("the state shown: the author's own delete is its own fact", () => {
    expect(shownStatus({ status: "removed", removed_by: "author" })).toBe("author_deleted");
    expect(shownStatus({ status: "removed", removed_by: "moderator" })).toBe("removed");
    expect(shownStatus({ status: "removed", removed_by: null })).toBe("removed");
    expect(shownStatus({ status: "published" })).toBe("published");
    expect(statusNoteOf({ status: "visible" })).toBeNull();
    expect(statusNoteOf({ status: "hidden" })).toBe("hidden");
    expect(statusNoteOf({ status: "removed", removed_by: "moderator" })).toBe("removed");
    expect(statusNoteOf({ status: "removed", removed_by: "author", author_deleted: true })).toBe(
      "author_deleted",
    );
    expect(
      statusNoteOf({ status: "removed", removed_by: "moderator", author_deleted: true }),
    ).toBe("taken_over");
  });
  it("a reported product: dismiss, take down (never hide or remove here)", () => {
    expect(ids({ kind: "product", status: "published", openReports: 1, canDecide: true })).toEqual([
      "dismiss",
      "takeDown",
    ]);
    expect(ids({ kind: "product", status: "removed", openReports: 0, canDecide: true })).toEqual(
      [],
    );
  });
  it("a product to check: approve, refuse, take down", () => {
    expect(ids({ kind: "review", status: "review", openReports: 0, canDecide: true })).toEqual([
      "approve",
      "refuse",
      "takeDown",
    ]);
  });
  it("nothing on one's own content", () => {
    expect(ids({ ...comment("visible"), canDecide: false })).toEqual([]);
    expect(ids(null)).toEqual([]);
  });
  it("a key opens the decision it shows, whatever the case", () => {
    expect(decisionForKey(comment("visible"), "H")?.id).toBe("hide");
    expect(decisionForKey(comment("visible"), "x")?.id).toBe("remove");
    expect(
      decisionForKey({ kind: "product", status: "published", openReports: 1, canDecide: true }, "x")
        ?.id,
    ).toBe("takeDown");
    expect(decisionForKey(comment("visible"), "u")).toBeNull();
  });
  it("keys never clash on one case", () => {
    const cases: CaseFacts[] = [
      comment("visible"),
      comment("hidden"),
      { kind: "product", status: "published", openReports: 1, canDecide: true },
      { kind: "review", status: "review", openReports: 0, canDecide: true },
    ];
    for (const c of cases) {
      const keys = decisionsFor(c).map((d) => d.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it("decision keys never take a list key", () => {
    const nav = new Set(NAV_KEYS.flatMap((k) => k.keys));
    for (const d of DECISIONS) expect(nav.has(d.key)).toBe(false);
  });
});

describe("written reasons", () => {
  const def = (id: string) => DECISIONS.find((d) => d.id === id)!;
  it("required reasons follow the API's minimum lengths", () => {
    expect(reasonProblem(def("hide"), "")).toBe("required");
    expect(reasonProblem(def("hide"), " abc ")).toBe("short");
    expect(reasonProblem(def("hide"), "Montre un numéro")).toBeNull();
    expect(reasonProblem(def("takeDown"), "abc")).toBeNull();
    expect(reasonProblem(def("refuse"), "ab")).toBe("short");
  });
  it("optional reasons may stay empty, never too long", () => {
    expect(reasonProblem(def("dismiss"), "")).toBeNull();
    expect(reasonProblem(def("approve"), "x".repeat(1001))).toBe("long");
  });
});

describe("words for every code", () => {
  const m = fr.modMarket as unknown as Record<string, Record<string, unknown>>;
  it("every decision has its words and its ready reasons", () => {
    for (const d of DECISIONS) {
      const words = m.decisions![d.id] as Record<string, string>;
      for (const k of ["label", "title", "text", "confirm", "placeholder", "done"])
        expect(words[k], `${d.id}.${k}`).toBeTruthy();
      const ready = m.ready![d.id] as Record<string, string>;
      for (const code of READY_REASONS[d.id]) expect(ready[code], `${d.id}.${code}`).toBeTruthy();
    }
  });
  it("every shown state and status note has words", () => {
    for (const s of SHOWN_COMMENT_STATUSES) expect(m.status![s], s).toBeTruthy();
    const notes = (m.case as Record<string, Record<string, string>>).statusNote!;
    for (const n of STATUS_NOTES) expect(notes[n], n).toBeTruthy();
  });
  it("every reason, error and key has words", () => {
    for (const r of REPORT_REASONS) expect(m.reasons![r]).toBeTruthy();
    for (const e of ERROR_CODES) expect(m.errors![e]).toBeTruthy();
    for (const k of NAV_KEYS)
      expect((m.keys!.nav as Record<string, string>)[k.action]).toBeTruthy();
  });
  it("ready reasons never ask to remove a message for asking to be paid first", () => {
    const all = Object.values(READY_REASONS).flat();
    expect(all.some((code) => /pay/.test(code))).toBe(false);
  });
});

describe("the queue", () => {
  const keys = ["a", "b", "c"];
  it("moves the cursor and stops at the ends", () => {
    expect(moveCursor(3, -1, 1)).toBe(0);
    expect(moveCursor(3, -1, -1)).toBe(2);
    expect(moveCursor(3, 0, -1)).toBe(0);
    expect(moveCursor(3, 2, 1)).toBe(2);
    expect(moveCursor(0, 0, 1)).toBe(-1);
  });
  it("opens the next case once one is decided", () => {
    expect(nextAfter(keys, "a")).toBe("b");
    expect(nextAfter(keys, "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(keys, null)).toBe("a");
    expect(nextAfter(keys, "zz")).toBe("a");
  });
  it("reads keys", () => {
    expect(navActionOf("J")).toBe("next");
    expect(navActionOf("ArrowUp")).toBe("prev");
    expect(navActionOf("Enter")).toBe("open");
    expect(navActionOf("?")).toBe("help");
    expect(navActionOf("h")).toBeNull();
  });
});

describe("helpers", () => {
  it("case keys and short ids", () => {
    expect(caseKey("pcomment", "01a1-22")).toBe("pcomment:01a1-22");
    expect(shortId("01a1146f-adc1-7c28-80a5-71241f0abbf2")).toBe("1f0abbf2");
  });
  it("filters ignore accents and case", () => {
    expect(matches("creme", ["Crème visage"])).toBe(true);
    expect(matches("DAR", [null, "Dar Rayhana"])).toBe(true);
    expect(matches("jasmin", ["Robe"])).toBe(false);
    expect(matches("  ", ["x"])).toBe(true);
  });
  it("counts, shares, initials, store states", () => {
    expect(countBy([{ t: "product" }, { t: "pcomment" }, { t: "product" }], (x) => x.t)).toEqual({
      product: 2,
      pcomment: 1,
    });
    expect(shares([{ count: 3 }, { count: 1 }])).toEqual([0.75, 0.25]);
    expect(shares([])).toEqual([]);
    expect(initials("Dar Rayhana")).toBe("DR");
    expect(initials("@sana.team")).toBe("ST");
    expect(initials("")).toBe("·");
    expect(storeState("paused")).toBe("paused");
    expect(storeState("weird")).toBe("other");
  });
});
