"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Chip, Mono } from "@/components/ui";
import { useLookupWords, wordIn, type LookupList, type Words } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import { LIMITS, WORD_LANGS, type WordLang, type WordsDraft } from "../../data";

/**
 * The name of a code in the page's locale: the row's own words when the page has the row (the
 * admin lists, fresher than the cached reference), else the reference's, else the app's own
 * words (messages `claimTypes` / `evidenceKinds` / `outcomes`); null when none.
 */
export function useAppLabel(ns: LookupList) {
  const words = useLookupWords();
  const locale = useLocale();
  return (code: string, own?: Words | null): string | null =>
    wordIn(own, locale) ?? words.name(ns, code);
}

/** A row's description in the page's locale, else its English description. */
export function useRowDescription() {
  const locale = useLocale();
  return (row: { description: string; descriptions?: Words | null }): string =>
    wordIn(row.descriptions, locale) ?? row.description;
}

/**
 * A row's words in the three languages (they live in the database; the pages show the one of
 * their locale): per language, its short name and its description (`descriptions` null: the list
 * has none, the names only). Arabic is written right to left. Every name and description is
 * needed.
 */
export function WordsFields({
  idPrefix,
  name,
  descriptions,
  onName,
  onDescriptions,
  maxDescription,
  hint,
}: {
  idPrefix: string;
  name: WordsDraft;
  descriptions: WordsDraft | null;
  onName: (lang: WordLang, value: string) => void;
  onDescriptions: (lang: WordLang, value: string) => void;
  maxDescription: number;
  hint?: ReactNode;
}) {
  const t = useTranslations("modSystem.lists");
  return (
    <section className="flex flex-col gap-3" data-testid="list-words">
      <div className="flex flex-col gap-1">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("fields.name")}
          {descriptions ? ` · ${t("fields.description")}` : null}
        </span>
        <p className="m-0 text-[12px] text-muted">{hint ?? t("wordsHint")}</p>
      </div>
      {WORD_LANGS.map((lang) => {
        const language = t(`langs.${lang}`);
        const blank = !name[lang].trim();
        return (
          <div
            key={lang}
            className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 max-[640px]:grid-cols-1"
            data-testid={`list-words-${lang}`}
          >
            <label
              htmlFor={`${idPrefix}-name-${lang}`}
              className="pt-2.5 text-[12.5px] font-bold text-text"
            >
              {language}
            </label>
            <div className="flex min-w-0 flex-col gap-1.5">
              <input
                id={`${idPrefix}-name-${lang}`}
                value={name[lang]}
                onChange={(e) => onName(lang, e.target.value)}
                maxLength={LIMITS.name}
                dir={lang === "ar" ? "rtl" : "ltr"}
                lang={lang}
                autoComplete="off"
                placeholder={t("namePlaceholder")}
                aria-label={t("nameIn", { language })}
                aria-invalid={blank || undefined}
                className={cn(
                  "h-10 w-full rounded-md border border-line bg-input px-3 text-[13.5px] font-bold text-text outline-none focus:border-line-hi",
                  lang === "ar" && "font-arabic",
                )}
                data-testid={`list-name-${lang}`}
              />
              {descriptions ? (
                <DescriptionField
                  id={`${idPrefix}-description-${lang}`}
                  value={descriptions[lang]}
                  onChange={(v) => onDescriptions(lang, v)}
                  max={maxDescription}
                  label={t("descriptionIn", { language })}
                  lang={lang}
                  testId={`list-description-${lang}`}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </section>
  );
}

const OUTCOME_FACT_WORDS = {
  category: "categories",
  set_by: "setBy",
  applies_to: "directions",
} as const;

/** The words of an outcome's category, who sets it and the claims it is for (the code if new). */
export function useOutcomeFact() {
  const t = useTranslations("modSystem.lists");
  return (fact: keyof typeof OUTCOME_FACT_WORDS, code: string): string => {
    const key = `${OUTCOME_FACT_WORDS[fact]}.${code}`;
    return t.has(key as never) ? t(key as never) : code;
  };
}

/** A labelled field of an editor (mono uppercase label, the input, a hint under it). */
export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={htmlFor}
        className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="m-0 text-[12px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** A description box with its character count (the API's maximum). */
export function DescriptionField({
  id,
  value,
  onChange,
  max,
  label,
  lang,
  testId = "list-description",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  label: string;
  lang?: WordLang;
  testId?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <textarea
        id={id}
        rows={2}
        maxLength={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        dir={lang === "ar" ? "rtl" : lang ? "ltr" : undefined}
        lang={lang}
        className={cn(
          "w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text outline-none focus:border-line-hi",
          lang === "ar" && "font-arabic",
        )}
        data-testid={testId}
      />
      <Mono
        className={cn(
          "self-end text-[10.5px]",
          value.length > max * 0.9 ? "text-warn-text" : "text-faint",
        )}
      >
        {value.length}/{max}
      </Mono>
    </div>
  );
}

/** A code typed for a new row: lowercase letters, digits and _ (2 to 32), checked as typed. */
export function CodeField({
  value,
  onChange,
  valid,
  taken,
}: {
  value: string;
  onChange: (v: string) => void;
  valid: boolean;
  taken: boolean;
}) {
  const t = useTranslations("modSystem.lists");
  const bad = value !== "" && (!valid || taken);
  return (
    <Field
      label={t("codeK")}
      htmlFor="list-code"
      hint={
        <span className={bad ? "text-red-text" : undefined}>
          {taken ? t("codeTaken") : t("codeHint")}
        </span>
      }
    >
      <input
        id="list-code"
        value={value}
        onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
        maxLength={32}
        autoComplete="off"
        spellCheck={false}
        dir="ltr"
        aria-invalid={bad || undefined}
        data-autofocus
        className={cn(
          "h-10 w-full max-w-[320px] rounded-md border border-line bg-input px-3 font-mono text-[13.5px] text-text outline-none focus:border-line-hi",
          bad && "border-red-text",
        )}
        data-testid="list-code"
      />
    </Field>
  );
}

/** "Actif" / "Inactif" chip of a row. */
export function ActiveChip({ active }: { active: boolean }) {
  const t = useTranslations("modSystem.lists");
  return (
    <Chip
      variant="neutral"
      dot
      dotClassName={active ? "bg-text" : "bg-line-hi"}
      className={cn("border-line-hi bg-transparent", active ? "text-text" : "text-muted")}
    >
      {active ? t("active") : t("inactive")}
    </Chip>
  );
}

/** A toggle pill (a choice among a few, several may be on). */
export function TogglePill({
  on,
  onClick,
  children,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
        on
          ? "border-text bg-text text-bg"
          : "border-line bg-transparent text-text hover:border-line-hi",
      )}
      data-testid={testId}
    >
      {children}
    </button>
  );
}
