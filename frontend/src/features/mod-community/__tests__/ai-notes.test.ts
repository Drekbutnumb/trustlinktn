/**
 * The notes of AI reports in words (`note_code` + `note_params`, backend community_ai.py
 * AI_NOTE_CODES), in fr, ar and en; a person's note, or a note without a known code, stays as
 * written.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { AI_FLAG_CODES, AI_NOTE_CODES, aiNoteOf } from "../data";

const catalogs = { fr, ar, en } as const;
type Locale = keyof typeof catalogs;
type T = (key: string, values?: Record<string, string | number>) => string;

function translator(locale: Locale, namespace: string): T {
  return createTranslator({
    locale,
    messages: catalogs[locale] as unknown as typeof fr,
    namespace: namespace as "modCommunity",
    onError: (error) => {
      throw error;
    },
  }) as unknown as T;
}

describe("aiNoteOf", () => {
  it("reads what the AI read a text as", () => {
    expect(
      aiNoteOf({
        source: "ai",
        note_code: "reads_as",
        note_params: { label: "accusation", confidence: 0.93, words: ["nassab", ""] },
      }),
    ).toEqual({
      key: "reads_as",
      values: { label: "accusation", confidence: 0.93, count: 1 },
      words: ["nassab"],
      where: null,
    });
    expect(
      aiNoteOf({
        source: "ai",
        note_code: "reads_as",
        note_params: { label: "insult", confidence: null, words: [] },
      })?.key,
    ).toBe("reads_as_external");
  });

  it("reads the photos seen elsewhere, with the store page", () => {
    expect(
      aiNoteOf({
        source: "ai",
        note_code: "photo_registered_elsewhere",
        note_params: { count: 2, where: "instagram chic.store" },
      }),
    ).toMatchObject({
      key: "photo_registered_elsewhere",
      values: { count: 2 },
      where: "instagram chic.store",
    });
  });

  it("leaves a person's note and unknown codes as written", () => {
    expect(aiNoteOf({ source: "user", note_code: "reads_as", note_params: {} })).toBeNull();
    expect(aiNoteOf({ source: "ai", note_code: null, note_params: {} })).toBeNull();
    expect(aiNoteOf({ source: "ai", note_code: "added_later", note_params: {} })).toBeNull();
  });
});

describe.each(Object.keys(catalogs) as Locale[])("the words in %s", (locale) => {
  const t = translator(locale, "modCommunity.case.reports.aiNotes");
  const codes = translator(locale, "modCommunity.codes.aiFlag");

  it("has a sentence for every note code and label", () => {
    for (const key of [...AI_NOTE_CODES, "reads_as_external"]) {
      for (const label of ["accusation", "insult", "other_label"]) {
        const text = t(key, { label, confidence: "93 %", count: 2 });
        expect(text, `${key} ${label}`).not.toMatch(/[{}]/);
      }
    }
    expect(t("reads_as", { label: "accusation", confidence: "93 %", count: 1 })).toContain("93 %");
    expect(t("words", { words: "a, b" })).toContain("a, b");
  });

  it("names every AI flag", () => {
    for (const code of AI_FLAG_CODES) expect(codes(code), code).not.toMatch(/[{}]/);
  });
});
