import { describe, expect, it } from "vitest";

import type { FindingKind, FindingVerdictRow } from "../api";
import {
  briefFinding,
  checkFinding,
  fileFinding,
  findingKey,
  kindGroup,
  nextVerdict,
  sortKinds,
  verdictMap,
} from "../data";

const EV = "0199a5b2-0000-7000-8000-000000000001";

describe("finding references", () => {
  it("a check is its code alone", () => {
    expect(checkFinding("amount_in_evidence")).toEqual({
      section: "checks",
      code: "amount_in_evidence",
      cites: [],
      text: null,
    });
  });

  it("a brief item sorts its cites and keeps its text only without a code", () => {
    const coded = briefFinding("differences", {
      code: "amount_differs",
      cites: ["evidence:b", "evidence:a"],
      text: "The claim gives 250 DT",
    });
    expect(coded).toEqual({
      section: "differences",
      code: "amount_differs",
      cites: ["evidence:a", "evidence:b"],
      text: null,
    });
    const free = briefFinding("questions", { code: null, cites: [], text: "Ask for the slip" });
    expect(free).toMatchObject({ code: null, text: "Ask for the slip" });
  });

  it("a file item is cited by its file", () => {
    expect(fileFinding("shows", EV, { code: "amounts", text: "64 DT" })).toEqual({
      section: "file.shows",
      code: "amounts",
      cites: [`evidence:${EV}`],
      text: null,
    });
  });

  it("the same finding gives the same key whatever the cite order", () => {
    const a = briefFinding("missing", {
      code: "ask_kind",
      cites: ["entry:2", "entry:1"],
      text: "",
    });
    const b = {
      section: "missing" as const,
      code: "ask_kind",
      cites: ["entry:1", "entry:2"],
      text: null,
    };
    expect(findingKey(a)).toBe(findingKey(b));
    expect(findingKey(a)).not.toBe(findingKey({ ...b, section: "differences" }));
  });
});

describe("verdicts", () => {
  const row = (code: string, verdict: FindingVerdictRow["verdict"]): FindingVerdictRow => ({
    finding: { source: "check", section: "checks", code, cites: [], text: null },
    kind: code,
    verdict,
    by_me: true,
    at: "2026-10-19T10:00:00Z",
  });

  it("maps the latest verdicts and leaves taken-back ones out", () => {
    const map = verdictMap([row("dates_consistent", "right"), row("no_edit_signs", "cleared")]);
    expect(map.get(findingKey(checkFinding("dates_consistent")))).toBe("right");
    expect(map.has(findingKey(checkFinding("no_edit_signs")))).toBe(false);
  });

  it("pressing the chosen verdict again takes it back", () => {
    expect(nextVerdict(null, "right")).toBe("right");
    expect(nextVerdict("right", "wrong")).toBe("wrong");
    expect(nextVerdict("wrong", "wrong")).toBe("cleared");
  });
});

describe("precision rows", () => {
  const kind = (over: Partial<FindingKind>): FindingKind => ({
    kind: "target_in_evidence",
    source: "check",
    section: "checks",
    code: "target_in_evidence",
    state: "passed",
    right: 1,
    wrong: 0,
    precision: 1,
    ...over,
  });

  it("groups files together and puts checks first, the least right first", () => {
    const rows = sortKinds([
      kind({ kind: "file.shows:amounts", source: "brief", section: "file.shows", state: null }),
      kind({ kind: "differences:amount_differs", source: "brief", section: "differences" }),
      kind({ kind: "no_edit_signs", code: "no_edit_signs", right: 1, wrong: 1, precision: 0.5 }),
      kind({}),
    ]);
    expect(rows.map((r) => r.kind)).toEqual([
      "no_edit_signs",
      "target_in_evidence",
      "differences:amount_differs",
      "file.shows:amounts",
    ]);
    expect(kindGroup(rows[3]!)).toBe("files");
  });
});
