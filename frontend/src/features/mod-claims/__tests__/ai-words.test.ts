import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  briefKey,
  CHECK_DETAIL_CODES,
  checkDetailCode,
  checkValues,
  REPORTER_PROBLEMS,
  RESPONDENTS,
  SUMMARY_ANSWERS,
  summaryLines,
  TIMELINE_CODES,
  timelineCode,
  timelineHasTime,
  timelineWho,
  typeRouteKey,
  type CheckWords,
} from "../data";

const catalogs = { fr, ar, en } as const;
type Locale = keyof typeof catalogs;
type T = (key: string, values?: Record<string, string | number>) => string;

function translator(locale: Locale, namespace: string): T {
  return createTranslator({
    locale,
    messages: catalogs[locale] as unknown as typeof fr,
    namespace: namespace as "modClaims",
    onError: (error) => {
      throw error;
    },
  }) as unknown as T;
}

const words: CheckWords = {
  date: (iso) => `d(${iso})`,
  list: (xs, type = "conjunction") => xs.join(type === "disjunction" ? " | " : ", "),
  money: (amount, currency) => `${amount} ${currency ?? ""}`.trim(),
  kind: (code) => `k(${code})`,
  type: (code) => `t(${code})`,
  sanction: (code) => `s(${code})`,
  problem: (code, values) => `${code}[${values.account_days ?? values.strikes ?? ""}]`,
};

const SAMPLES: Record<string, Record<string, unknown>> = {
  kind_mismatch: { screenshots: 1, twice: 1 },
  kinds_ok: { photos: 2 },
  file_dates_far: { odd: 1, files: 2, incident_date: "2026-11-19", window_days: 30 },
  file_dates_near: { files: 2, incident_date: "2026-11-19", window_days: 30 },
  target_found: { target: "profile", files: 2 },
  target_not_found: { target: "phone" },
  no_handle: { target: "carrier" },
  target_unsupported: { target: "delivery_agent" },
  type_not_found: { type: "old_type" },
  kinds_missing: { type: "not_delivered", missing: [["payment_receipt", "chat_screenshot"]] },
  kinds_covered: { type: "not_delivered" },
  files_reused: { count: 2, same_file: 1, same_picture: 1 },
  reporter_problems: {
    problems: ["young_account", "sanctions"],
    account_days: 0,
    min_days: 7,
    sanctions: ["filing_suspended"],
  },
  label_words: { words: ["xxx"], count: 1 },
  date_near: { nearest_days: 0, window_days: 7, incident_date: "2026-10-01", files: 1 },
  dates_far: { nearest_days: 12, window_days: 7, incident_date: "2026-10-01" },
  amount_found: { amount: "89.500", currency: "TND", files: 1 },
  amount_not_found: { amount: "89.500", currency: "TND", read: ["75 DT", "120 DT"] },
  edit_signs: { count: 3, editor_software: 1, two_versions: 2 },
  instruction_text: { files: 1, texts: 0, phrases: ["ignore les instructions"] },
  picture_signs: {
    count: 2,
    clock_before_messages: 1,
    line_compressed_differently: 1,
    not_a_screen_ratio: 0,
  },
  model_agrees: { type: "not_delivered", confidence: 0.91 },
  model_reads_other: { type: "not_delivered", confidence: 0.6, reporter_type: "other" },
  model_type_unfit: { type: "not_delivered", confidence: 0.6 },
  model_unsure: { type: "not_delivered", confidence: 0.42 },
  model_reads: { type: "not_delivered", confidence: 0.88 },
  reported_before: { count: 2, days: 3, case: "TL-2026-0042" },
};

describe("the checks' results", () => {
  it("knows a result by its check, else falls back to the API's text", () => {
    expect(checkDetailCode({ code: "target_in_evidence", detail_code: "target_found" })).toEqual({
      check: "target_in_evidence",
      detail: "target_found",
    });
    expect(checkDetailCode({ code: "target_in_evidence", detail_code: null })).toBeNull();
    expect(checkDetailCode({ code: "target_in_evidence", detail_code: "dates_far" })).toBeNull();
    expect(checkDetailCode({ code: "brand_new_check", detail_code: "x" })).toBeNull();
    expect(checkDetailCode({ code: "no_edit_signs" })).toBeNull();
  });

  it("words its values: types, money, lists, groups of kinds, the reporter's record", () => {
    expect(
      checkValues(
        {
          type: "not_delivered",
          reporter_type: "other",
          amount: "89.500",
          currency: "TND",
          read: ["75 DT"],
          missing: [["payment_receipt", "chat_screenshot"], ["delivery_slip"]],
          sanctions: ["filing_suspended"],
          problems: ["young_account", "unknown_problem", "strikes"],
          account_days: 2,
          strikes: 1,
          incident_date: "2026-10-01",
          files: 3,
          words: ["xxx"],
          teacher: true,
        },
        words,
      ),
    ).toEqual({
      target: "other",
      type: "t(not_delivered)",
      reporter_type: "t(other)",
      amount: "89.500 TND",
      read: "75 DT",
      missing: "k(payment_receipt) | k(chat_screenshot), k(delivery_slip)",
      sanctions: "s(filing_suspended)",
      problems: "young_account[2], strikes[2]",
      account_days: 2,
      strikes: 1,
      incident_date: "d(2026-10-01)",
      files: 3,
    });
    expect(checkValues({ target: "phone" }, words)).toEqual({ target: "phone" });
    expect(checkValues({ count: 1, days: 0, case: "TL-2026-0042" }, words)).toEqual({
      target: "other",
      count: 1,
      days: 0,
      case: "TL-2026-0042",
    });
    expect(checkValues(undefined, words)).toEqual({ target: "other" });
  });

  it("says what the type model's check adds about the external AI", () => {
    expect(typeRouteKey({ teacher: true, teacher_type: "not_delivered" })).toEqual({
      key: "teacherReads",
      type: "not_delivered",
    });
    expect(typeRouteKey({ teacher: true, teacher_type: null })).toEqual({
      key: "teacherNone",
      type: null,
    });
    expect(typeRouteKey({ not_recorded: true })).toEqual({ key: "notRecorded", type: null });
    expect(typeRouteKey({})).toBeNull();
    expect(typeRouteKey(undefined)).toBeNull();
  });

  it("has words for every result, problem and router note in fr, ar and en", () => {
    for (const locale of Object.keys(catalogs) as Locale[]) {
      const t = translator(locale, "modClaims.ai");
      for (const [check, codes] of Object.entries(CHECK_DETAIL_CODES)) {
        for (const code of codes) {
          const values = checkValues(SAMPLES[code] ?? {}, words);
          const text = t(`details.${check}.${code}`, values);
          expect(text, `${locale}: ${check}.${code}`).not.toMatch(/[{}]/);
          expect(text).not.toContain("xxx");
        }
      }
      for (const p of REPORTER_PROBLEMS) {
        const text = t(`problems.${p}`, {
          account_days: 3,
          min_days: 7,
          strikes: 2,
          dismissed: 1,
          sanctions: "s",
        });
        expect(text, `${locale}: problems.${p}`).not.toMatch(/[{}]/);
      }
      for (const key of ["teacherReads", "teacherNone", "notRecorded"]) {
        expect(t(`typeRoute.${key}`, { type: "T" })).not.toMatch(/[{}]/);
      }
    }
  });

  it("writes plurals, percents and the reported party's kind in each language", () => {
    const fr = translator("fr", "modClaims.ai");
    expect(
      fr("details.target_in_evidence.target_found", checkValues(SAMPLES.target_found, words)),
    ).toBe("La boutique signalée apparaît dans 2 fichiers");
    expect(fr("details.target_in_evidence.target_not_found", { target: "profile" })).toContain(
      "trouvée",
    );
    expect(fr("details.type_confident.model_agrees", { type: "T", confidence: 0.91 })).toMatch(
      /91\s?%/,
    );
    expect(fr("details.dates_consistent.date_near", checkValues(SAMPLES.date_near, words))).toBe(
      "Une date des preuves est le jour de l'incident (d(2026-10-01) ; marge : 7 jours)",
    );
    const en = translator("en", "modClaims.ai");
    expect(
      en("details.evidence_not_reused.files_reused", checkValues(SAMPLES.files_reused, words)),
    ).toBe("2 files already used in another reporter's claim (same file: 1; same picture: 1)");
    const ar = translator("ar", "modClaims.ai");
    expect(ar("details.target_in_evidence.target_found", { target: "phone", files: 1 })).toBe(
      "الرقم المُبلَّغ عنه يظهر في ملف واحد",
    );
  });
});

describe("the brief's timeline, summary and file signs", () => {
  it("knows the timeline's codes, who wrote an entry and whether a date has a time", () => {
    expect(timelineCode({ code: "fast_tracked" })).toBe("fast_tracked");
    expect(timelineCode({ code: "brand_new" })).toBeNull();
    expect(timelineCode({ code: null })).toBeNull();
    expect(timelineWho({ role: "claimant", entry_type: "opening" })).toBe("claimant");
    expect(timelineWho({ role: "respondent", respondent: "store" })).toBe("store");
    expect(timelineWho({ role: "respondent", respondent: "nobody" })).toBe("seller");
    expect(timelineHasTime("2026-10-01T14:30+01:00")).toBe(true);
    expect(timelineHasTime("2026-10-01")).toBe(false);
  });

  it("builds the rules' summary from its values, or nothing without its code", () => {
    const facts = { type: "TYPE", facts: "FACTS", display: "@shop" };
    expect(summaryLines(null, {}, facts)).toBeNull();
    expect(summaryLines("something_else", {}, facts)).toBeNull();
    const lines = summaryLines(
      "case_summary",
      {
        reporter: "buyer",
        target: "profile",
        files: 3,
        respondent: "store",
        answer: "answered",
        answers: 2,
        respondent_files: 1,
        hidden: 1,
        checks_run: true,
        checks_passed: 6,
        checks_failed: 2,
        checks_open: 1,
      },
      facts,
    );
    expect(lines?.map((l) => l.key)).toEqual(["reported", "answered", "hidden", "checks"]);
    expect(lines?.[0]?.values).toEqual({
      reporter: "buyer",
      type: "TYPE",
      target: "profile",
      target_display: "@shop",
      facts: "FACTS",
      files: 3,
    });
    const waiting = summaryLines(
      "case_summary",
      { answer: "not_published", checks_run: false },
      facts,
    );
    expect(waiting?.map((l) => l.key)).toEqual(["reported", "not_published", "checks_none"]);
    expect(summaryLines("case_summary", { answer: "?" }, facts)?.[1]?.key).toBe("none");
  });

  it("picks the precise words of an edit sign or a reused file, else the general ones", () => {
    const sign = (params: Record<string, unknown>) =>
      briefKey("file", { code: "edit_sign", by: "rules", params });
    expect(sign({ sign: "edited with x", sign_code: "editor_software", software: "x" })).toBe(
      "edit_sign_editor",
    );
    expect(sign({ sign: "two versions", sign_code: "two_versions" })).toBe("edit_sign_versions");
    expect(sign({ sign: "old" })).toBe("edit_sign");
    expect(sign({ sign_code: "brand_new" })).toBe("edit_sign");
    expect(
      briefKey("file", { code: "reused", by: "rules", params: { how_code: "same_picture" } }),
    ).toBe("reused_picture");
    expect(briefKey("file", { code: "reused", by: "ai", params: { how_code: "same_file" } })).toBe(
      null,
    );
  });

  it("has words for every line, who, sentence and the plain reading in fr, ar and en", () => {
    for (const locale of Object.keys(catalogs) as Locale[]) {
      const t = translator(locale, "modClaims.brief");
      for (const code of TIMELINE_CODES) {
        const text = t(`timeline.${code}`, { text: "T", who: "W", entry_type: "E", file: "P1" });
        expect(text, `${locale}: timeline.${code}`).not.toMatch(/[{}]/);
      }
      for (const who of ["claimant", ...RESPONDENTS]) {
        expect(t(`who.${who}`), `${locale}: who.${who}`).toBeTruthy();
      }
      const summary = { reporter: "store", type: "T", target: "carrier", target_display: "X" };
      for (const respondent of [...RESPONDENTS, "unknown"]) {
        for (const key of ["reported", ...SUMMARY_ANSWERS, "hidden", "checks", "checks_none"]) {
          const text = t(`summary.${key}`, {
            ...summary,
            facts: "F",
            files: 2,
            respondent,
            answers: 1,
            respondent_files: 0,
            hidden: 2,
            passed: 1,
            failed: 0,
            open: 3,
          });
          expect(text, `${locale}: summary.${key} (${respondent})`).not.toMatch(/[{}]/);
        }
      }
      for (const key of ["summary.type", "summary.noType", "head.timeline", "head.summary"]) {
        expect(t(key, { type: "T" }), `${locale}: ${key}`).not.toMatch(/[{}]/);
      }
      for (const key of ["plain.title", "plain.note", "plain.terms"]) {
        expect(t(key), `${locale}: ${key}`).toBeTruthy();
      }
      for (const key of [
        "edit_sign_editor",
        "edit_sign_versions",
        "reused_file",
        "reused_picture",
      ]) {
        expect(t(`file.${key}`, { software: "S" }), `${locale}: file.${key}`).not.toMatch(/[{}]/);
      }
    }
  });

  it("agrees the verb with who answered", () => {
    const fr = translator("fr", "modClaims.brief");
    expect(fr("summary.none", { respondent: "delivery_agent" })).toBe(
      "Pas encore de réponse du livreur.",
    );
    expect(fr("summary.answered", { respondent: "store", answers: 2, respondent_files: 1 })).toBe(
      "La boutique a répondu 2 fois avec 1 fichier.",
    );
    const ar = translator("ar", "modClaims.brief");
    expect(
      ar("summary.answered", { respondent: "delivery_company", answers: 1, respondent_files: 0 }),
    ).toBe("ردّت شركة التوصيل مرّة واحدة بلا ملف.");
  });
});
