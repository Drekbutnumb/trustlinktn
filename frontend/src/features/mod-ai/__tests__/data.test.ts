import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import {
  activeParam,
  actionOfKey,
  AI_ERROR_CODES,
  AI_PARTS,
  answerSummary,
  FACT_KEYS,
  labelWordsGroup,
  MODEL_LABELS,
  ALERT_HINTS,
  ALERT_KINDS,
  alertCounts,
  alertHint,
  alertLinks,
  alertValues,
  ageTone,
  BRIEF_ITEM_CODES,
  briefLines,
  briefLinesOf,
  categoryChips,
  CLAIM_CHECKS,
  checksOf,
  engineShares,
  evidenceIdsOf,
  f1Delta,
  isForbidden,
  isModelTask,
  KEY_ACTIONS,
  neighbour,
  nextAfter,
  NOTE_CODES,
  partOf,
  restOf,
  RESOLVE_REASONS,
  scoresOf,
  SHORTCUTS,
  sortAlerts,
  targetHref,
  taskChips,
  TERM_CATEGORIES,
  termStateOf,
  TRAIN_EVENTS,
  versionNote,
  type AlertLike,
} from "../data";

const A = "01a1146f-c139-7902-9f46-168655f3e06d";
const B = "01a1146f-ad09-7411-a4ba-6c8e47705467";

function alert(over: Partial<AlertLike>): AlertLike {
  return {
    id: "x",
    kind: "claim_spike",
    severity: "attention",
    subject_type: null,
    subject_id: null,
    detail: {},
    created_at: "2026-10-07T03:00:00Z",
    resolved_at: null,
    ...over,
  };
}

describe("parts and keys", () => {
  it("reads the part from the address, the overview otherwise", () => {
    expect(partOf("watcher")).toBe("watcher");
    expect(partOf("nope")).toBe("overview");
    expect(partOf(null)).toBe("overview");
  });

  it("gives every part words and every key action words", () => {
    const words = fr.modAi;
    for (const p of AI_PARTS) expect(words.parts[p]).toBeTruthy();
    for (const a of KEY_ACTIONS) expect(words.keys[a]).toBeTruthy();
  });

  it("maps a key to its action in a part, letters in any case", () => {
    expect(actionOfKey("watcher", "R")).toBe("resolve");
    expect(actionOfKey("watcher", "j")).toBe("next");
    expect(actionOfKey("overview", "j")).toBeNull();
    expect(actionOfKey("predictions", "Enter")).toBe("open");
  });

  it("never binds one key twice in a part", () => {
    for (const p of AI_PARTS) {
      const keys = SHORTCUTS[p].map((s) => s.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("moves in a list without leaving it, and opens the next case after a decision", () => {
    const ids = ["a", "b", "c"];
    expect(neighbour(ids, null, 1)).toBe("a");
    expect(neighbour(ids, "a", 1)).toBe("b");
    expect(neighbour(ids, "c", 1)).toBe("c");
    expect(neighbour(ids, "a", -1)).toBe("a");
    expect(neighbour([], "a", 1)).toBeNull();
    expect(nextAfter(ids, "b")).toBe("c");
    expect(nextAfter(ids, "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
  });
});

describe("age of what waits", () => {
  const now = Date.parse("2026-10-07T12:00:00Z");
  it("turns warn after the first threshold and red after the second", () => {
    expect(ageTone("2026-10-07T11:00:00Z", now)).toBe("fresh");
    expect(ageTone("2026-10-07T07:00:00Z", now)).toBe("warn");
    expect(ageTone("2026-10-06T10:00:00Z", now)).toBe("late");
    expect(ageTone("not a date", now)).toBe("fresh");
  });
});

describe("AI outputs", () => {
  it("collects the evidence ids an output cites, never other ids", () => {
    const output = {
      read_evidence_ids: [A, A.toUpperCase()],
      points: [{ text: "x", cites: [`[${B}]`] }],
      target_id: "01a1146f-0000-7000-8000-000000000000",
      label: "wrong_variant",
    };
    expect(evidenceIdsOf(output).sort()).toEqual([A, B].sort());
    expect(evidenceIdsOf({ checks: { a: true } })).toEqual([]);
  });

  it("orders scores from a map (the log) or a list (a try)", () => {
    expect(scoresOf({ a: 0.1, b: 0.8, c: "x" }).map((s) => s.label)).toEqual(["b", "a"]);
    expect(
      scoresOf([
        { label: "x", score: 0.2 },
        { label: "y", score: 0.7 },
      ])[0],
    ).toEqual({ label: "y", score: 0.7 });
    expect(scoresOf(null)).toEqual([]);
  });

  it("reads checks from a map or a list, in the checks' order", () => {
    const rows = checksOf({
      no_edit_signs: false,
      target_in_evidence: true,
      dates_consistent: null,
    });
    expect(rows.map((r) => r.code)).toEqual([
      "target_in_evidence",
      "dates_consistent",
      "no_edit_signs",
    ]);
    expect(rows[1]!.passed).toBeNull();
    expect(checksOf([{ code: "type_confident", passed: true }])).toEqual([
      { code: "type_confident", passed: true },
    ]);
  });

  it("has words for every claim check", () => {
    for (const c of CLAIM_CHECKS) expect(fr.modAi.checks.code[c]).toBeTruthy();
  });

  it("lists the other facts of an output, not the ones shown in their own block", () => {
    expect(restOf({ label: "x", scores: {}, code: "photo_seen_elsewhere", matches: [] })).toEqual([
      ["code", "photo_seen_elsewhere"],
      ["matches", []],
    ]);
  });

  it("links a target to the staff page of its kind", () => {
    expect(targetHref("claim", A)).toBe(`/moderation/claims/${A}`);
    expect(targetHref("evidence", A)).toBe(`/moderation/evidence/${A}`);
    expect(targetHref("user", A)).toBe(`/moderation/users/${A}`);
    expect(targetHref("playground", A)).toBeNull();
    expect(targetHref(null, A)).toBeNull();
  });

  it("knows which tasks are internal models", () => {
    expect(isModelTask("claim_type")).toBe(true);
    expect(isModelTask("claim_checks")).toBe(false);
  });

  it("shows counted tasks and the current filter as chips, known tasks first", () => {
    expect(taskChips({ community_photo: 1, claim_type: 3, zzz: 2 }, "translate")).toEqual([
      "claim_type",
      "community_photo",
      "translate",
      "zzz",
    ]);
  });

  it("gives the macro-F1 change in points", () => {
    expect(f1Delta(0.7625, 0.7636)).toBe(-0.1);
    expect(f1Delta(0.8, null)).toBeNull();
  });
});

describe("a version's note", () => {
  it("reads the code, the event and the values the API gives", () => {
    expect(
      versionNote("activated", {
        event: "nightly",
        macro_f1: 0.7612,
        compared_macro_f1: 0.7598,
        compared_version: 1,
      }),
    ).toEqual({
      code: "activated",
      event: "nightly",
      rawEvent: "nightly",
      f1: 0.7612,
      before: 0.7598,
      version: 1,
    });
    expect(versionNote("first_version", { event: "first_use" })).toMatchObject({
      code: "first_version",
      event: "first_use",
      f1: null,
    });
  });

  it("keeps an event it has no words for as its code", () => {
    expect(versionNote("first_version", { event: "test_run" })).toMatchObject({
      event: null,
      rawEvent: "test_run",
    });
  });

  it("has no words for an unknown code or a comparison without its numbers", () => {
    expect(versionNote("something_new", {})).toBeNull();
    expect(versionNote(null, null)).toBeNull();
    expect(versionNote("kept_inactive", { macro_f1: 0.7 })).toBeNull();
  });

  it("has words for every code and every event", () => {
    const note = fr.modAi.models.note as {
      codes: Record<string, string>;
      events: Record<string, string>;
    };
    for (const c of NOTE_CODES) expect(note.codes[c], c).toBeTruthy();
    for (const e of TRAIN_EVENTS) expect(note.events[e], e).toBeTruthy();
  });
});

describe("watcher", () => {
  it("puts open alerts oldest first and handled ones newest first", () => {
    const items = [
      alert({ id: "new", created_at: "2026-10-07T05:00:00Z" }),
      alert({ id: "old", created_at: "2026-10-06T05:00:00Z" }),
      alert({
        id: "done",
        created_at: "2026-10-05T05:00:00Z",
        resolved_at: "2026-10-05T06:00:00Z",
      }),
    ];
    expect(sortAlerts(items, "open").map((a) => a.id)).toEqual(["old", "new"]);
    expect(sortAlerts(items, "resolved").map((a) => a.id)).toEqual(["done"]);
    expect(sortAlerts(items, "all").map((a) => a.id)).toEqual(["old", "new", "done"]);
    expect(alertCounts(items)).toEqual({
      open: 2,
      resolved: 1,
      all: 3,
      kinds: { claim_spike: 3 },
    });
  });

  it("names the claims and accounts of a finding, as ids only", () => {
    const a = alert({
      subject_type: "user",
      subject_id: B,
      detail: { accounts: [A, "nope"], claim_ids: [B] },
    });
    expect(alertLinks(a)).toEqual({ claims: [B], users: [B, A] });
  });

  it("reads the numbers of a finding's sentence", () => {
    const v = alertValues(
      alert({
        detail: { claims_24h: 3, baseline_per_day: 0, baseline_days: 14, target: "facebook: @x" },
      }),
    );
    expect(v).toMatchObject({ claims: 3, base: 0, days: 14, target: "facebook: @x" });
    expect(alertValues(alert({ detail: { carrier: "colisexpress" } })).target).toBe("colisexpress");
    expect(alertValues(alert({ detail: { accounts: [A, B], votes: 9 } })).accounts).toBe(2);
    expect(
      alertValues(
        alert({
          kind: "staff_access",
          detail: { originals: 21, outside_case: 4, cases: 2, window_hours: 24, accounts: [A] },
        }),
      ),
    ).toMatchObject({ originals: 21, outside: 4, cases: 2, hours: 24 });
  });

  it("has a title and a sentence for every kind, and words for every ready reason", () => {
    const kinds = fr.modAi.watcher.kinds as Record<string, { title: string; fact: string }>;
    for (const k of ALERT_KINDS) {
      expect(kinds[k.kind]?.title).toBeTruthy();
      expect(kinds[k.kind]?.fact).toBeTruthy();
    }
    const reasons = fr.modAi.watcher.reasons as Record<string, string>;
    for (const r of RESOLVE_REASONS) {
      expect(reasons[r]).toBeTruthy();
      expect(reasons[`${r}Short`]).toBeTruthy();
    }
    const hints = fr.modAi.watcher.hints as Record<string, string>;
    for (const h of ALERT_HINTS) expect(hints[h.code], h.code).toBeTruthy();
  });

  it("reads a finding's hint from its code, or from its kind for an older English hint", () => {
    const command = "uv run arq app.workers.main.WorkerSettings";
    expect(
      alertHint(
        alert({
          kind: "outbox_stuck",
          detail: { hint_code: "worker_not_running", hint_params: { command } },
        }),
      ),
    ).toEqual({ code: "worker_not_running", command });
    expect(
      alertHint(
        alert({ kind: "outbox_stuck", detail: { hint: `is the worker running? (${command})` } }),
      ),
    ).toEqual({ code: "worker_not_running", command });
    expect(
      alertHint(alert({ kind: "outbox_stuck", detail: { hint_code: "new_hint" } })),
    ).toBeNull();
    expect(alertHint(alert({ kind: "claim_spike", detail: { hint: "x" } }))).toBeNull();
    expect(alertHint(alert({ detail: {} }))).toBeNull();
  });
});

describe("briefing", () => {
  it("turns the numbers into lines, attention alerts first", () => {
    const lines = briefLines({
      open_attention_alerts: 1,
      open_alerts: { "claim_spike:attention": 1, "claims_backlog:info": 2 },
      claims_waiting_review: 3,
      oldest_waiting_hours: 21,
      waiting_final_review: 1,
      open_content_reports: { user: 1, ai: 1 },
    });
    expect(lines.map((l) => l.key)).toEqual(["alerts", "waitingOld", "finalReview", "reports"]);
    expect(lines[0]!.kinds).toEqual(["claim_spike"]);
    expect(lines[1]!.extra).toBe(21);
    expect(lines[3]).toMatchObject({ n: 2, extra: 1 });
  });

  it("says so when nothing needs attention", () => {
    expect(briefLines({}).map((l) => l.key)).toEqual(["calm"]);
    expect(briefLines(null).map((l) => l.key)).toEqual(["calm"]);
  });

  it("words the facts the API counted, as codes, and leaves the last 24 h to the tiles", () => {
    const lines = briefLinesOf(
      [
        { code: "alerts_attention", params: { n: 1, kinds: ["outbox_stuck"] } },
        { code: "claims_waiting", params: { n: 2, oldest_hours: 21 } },
        { code: "final_review_waiting", params: { n: 1 } },
        { code: "content_reports", params: { n: 3, ai: 2 } },
        { code: "something_new", params: { n: 9 } },
        { code: "last_24h", params: { claims: 3, fast_tracked: 1, posts: 4, comments: 5 } },
      ],
      {},
    );
    expect(lines.map((l) => l.key)).toEqual(["alerts", "waitingOld", "finalReview", "reports"]);
    expect(lines[0]).toMatchObject({ n: 1, kinds: ["outbox_stuck"], section: "watcher" });
    expect(lines[1]!.extra).toBe(21);
    expect(lines[3]).toMatchObject({ n: 3, extra: 2 });
    expect(
      briefLinesOf([{ code: "claims_waiting", params: { n: 2, oldest_hours: null } }], {}),
    ).toEqual([{ key: "waiting", n: 2, section: "claims" }]);
    const calm = briefLinesOf([{ code: "calm" }, { code: "last_24h", params: {} }], {});
    expect(calm.map((l) => l.key)).toEqual(["calm"]);
    for (const code of BRIEF_ITEM_CODES)
      expect(briefLinesOf([{ code, params: { n: 1 } }], {}).length).toBe(1);
  });

  it("falls back to the numbers when the API gives no codes", () => {
    const stats = { claims_waiting_review: 2 };
    expect(briefLinesOf(undefined, stats)).toEqual(briefLines(stats));
    expect(briefLinesOf([], stats).map((l) => l.key)).toEqual(["waiting"]);
  });
});

describe("glossary and router", () => {
  it("maps the state chips to the API's active filter", () => {
    expect(activeParam("active")).toBe(true);
    expect(activeParam("suggested")).toBe(false);
    expect(activeParam("all")).toBeUndefined();
    expect(termStateOf("x")).toBe("all");
  });

  it("keeps known categories first and adds the counted new ones", () => {
    const chips = categoryChips({ payment: 3, zz_new: 1 });
    expect(chips[0]).toBe("payment");
    expect(chips.at(-1)).toBe("zz_new");
    for (const c of TERM_CATEGORIES)
      expect((fr.modAi.glossary.categories as Record<string, string>)[c]).toBeTruthy();
  });

  it("splits calls between the engines, zeros when nothing was called", () => {
    const s = engineShares({ local: 1, teacher: 1, rules: 2 });
    expect(s.map((x) => x.share)).toEqual([0.25, 0.25, 0.5]);
    expect(engineShares({ local: 0, teacher: 0, rules: 0 }).every((x) => x.share === 0)).toBe(true);
  });
});

describe("words of classes, answers and facts", () => {
  it("names every class of the models and the codes other tasks answer", () => {
    const labels = fr.modAi.labels as Record<string, Record<string, string>>;
    for (const [group, codes] of Object.entries(MODEL_LABELS))
      for (const c of codes) expect(labels[group]?.[c], `${group}.${c}`).toBeTruthy();
    for (const k of FACT_KEYS) expect(fr.modAi.predictions.facts[k]).toBeTruthy();
    for (const c of AI_ERROR_CODES) expect(fr.modAi.common.apiCodes[c]).toBeTruthy();
  });

  it("finds whose words a class uses, and none for an unknown class", () => {
    expect(labelWordsGroup("claim_type_prefill", "wrong_variant")).toBe("claim_type");
    expect(labelWordsGroup("accusation_flag", "insult")).toBe("accusation");
    expect(labelWordsGroup("label_hint", "none")).toBe("label_hint");
    expect(labelWordsGroup("community_photo", "photo_seen_elsewhere")).toBe("community_photo");
    expect(labelWordsGroup("claim_type", "new_type_later")).toBeNull();
    expect(labelWordsGroup("translate", "none")).toBeNull();
  });

  it("sums up the brief and the name masks, nothing else", () => {
    expect(
      answerSummary("claim_brief", {
        missing: ["no_answer"],
        questions: ["a", "b"],
        differences: ["amount_differs"],
      }),
    ).toEqual({ key: "brief", values: { d: 1, m: 1, q: 2 } });
    expect(answerSummary("name_masks", { boxes: 3, files: 2, per_file: {} })).toEqual({
      key: "masks",
      values: { boxes: 3, files: 2 },
    });
    expect(answerSummary("name_masks", { boxes: "x" })).toEqual({
      key: "masks",
      values: { boxes: 0, files: 0 },
    });
    expect(answerSummary("claim_checks", { checks: [] })).toBeNull();
    expect(answerSummary("claim_brief", null)).toBeNull();
  });
});

describe("errors", () => {
  it("treats a 403 or a refusal code as 'admins only'", () => {
    expect(isForbidden({ status: 403, code: "forbidden" })).toBe(true);
    expect(isForbidden({ status: 400, code: "admin_only" })).toBe(true);
    expect(isForbidden({ status: 404, code: "not_found" })).toBe(false);
    expect(isForbidden(null)).toBe(false);
  });
});
