"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Icon, toast } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { upsertTerm, type AiTerm } from "../../api";
import { CATEGORY_PATTERN, MEANING_MAX, TERM_MAX } from "../../data";
import { CopyId, DateTime, ErrorLine, useErrorText } from "../bits";
import { useCategoryName } from "../names";
import { ActionBar } from "../SplitView";

const OTHER = "__other";

/**
 * Add a word, or correct / confirm / deactivate one (the API keys a word by how people write it).
 * A word kept inactive stays as a suggestion and is not applied.
 */
export function TermForm({
  term,
  categories,
  presetCategory,
  onSaved,
}: {
  term: AiTerm | null;
  categories: readonly string[];
  presetCategory: string | null;
  onSaved: (term: AiTerm) => void;
}) {
  const t = useTranslations("modAi.glossary.form");
  const categoryName = useCategoryName();
  const errorText = useErrorText();
  const editing = term !== null;
  const startCategory = term?.category ?? presetCategory ?? "";
  const known = !startCategory || categories.includes(startCategory);
  const [word, setWord] = useState(() => term?.term ?? "");
  const [normalized, setNormalized] = useState(() => term?.normalized ?? "");
  const [meaning, setMeaning] = useState(() => term?.meaning ?? "");
  const [category, setCategory] = useState(() => (known ? startCategory : OTHER));
  const [otherCategory, setOtherCategory] = useState(() => (known ? "" : startCategory));
  const [active, setActive] = useState(() => term?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const cat = category === OTHER ? otherCategory.trim() : category;
  const catOk = !cat || CATEGORY_PATTERN.test(cat);
  const valid = word.trim().length > 0 && normalized.trim().length > 0 && catOk;

  const save = async (nextActive = active) => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await upsertTerm({
        term: word.trim(),
        normalized: normalized.trim(),
        meaning: meaning.trim() || null,
        category: cat || null,
        active: nextActive,
      });
      toast.success(
        r.active
          ? t("savedActive", { term: r.term, normalized: r.normalized })
          : t("savedSuggestion", { term: r.term }),
      );
      setActive(r.active);
      onSaved(r);
    } catch (e) {
      setError(e);
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const input =
    "h-10 w-full rounded-md border border-line bg-input px-3 text-[13.5px] text-text disabled:opacity-60";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex min-h-full flex-1 flex-col"
      data-testid="ai-term-form"
    >
      <header className="flex flex-col gap-1.5 border-b border-line2 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <Chip variant={term.active ? "green" : "warn"} dot>
              {term.active ? t("applied") : t("suggestion")}
            </Chip>
          ) : (
            <Chip variant="neutral">{t("newChip")}</Chip>
          )}
          <span className="flex-1" />
          {editing ? (
            <span className="text-[12px] text-muted">
              {term.added_by ? (
                <span className="inline-flex items-center gap-1.5">
                  <Link
                    href={moderationHref("users", term.added_by)}
                    className="font-bold text-text no-underline hover:underline"
                  >
                    {t("addedByStaff")}
                  </Link>
                  <CopyId id={term.added_by} />
                </span>
              ) : (
                t("starter")
              )}
            </span>
          ) : null}
        </div>
        <h2 className="m-0 font-display text-[22px] font-bold">
          {editing ? term.term : t("newTitle")}
        </h2>
        <p className="m-0 text-[13px] leading-normal text-muted">{t("text")}</p>
      </header>

      <div className="flex flex-col gap-4 px-5 py-5">
        <div className="grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold">{t("term")}</span>
            <input
              value={word}
              onChange={(e) => setWord(e.target.value)}
              disabled={editing}
              maxLength={TERM_MAX}
              placeholder={t("termPh")}
              dir="auto"
              className={cn(input, "font-mono")}
              data-testid="ai-term-word"
            />
            <span className="text-[11.5px] text-faint">
              {editing ? t("termLocked") : t("termHint")}
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold">{t("normalized")}</span>
            <input
              value={normalized}
              onChange={(e) => setNormalized(e.target.value)}
              maxLength={TERM_MAX}
              placeholder={t("normalizedPh")}
              dir="auto"
              className={cn(input, "font-mono")}
              data-testid="ai-term-normalized"
            />
            <span className="text-[11.5px] text-faint">{t("normalizedHint")}</span>
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-bold">{t("meaning")}</span>
          <textarea
            rows={2}
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            maxLength={MEANING_MAX}
            placeholder={t("meaningPh")}
            className="w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text"
            data-testid="ai-term-meaning"
          />
        </label>
        <div className="grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold">{t("category")}</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={input}
              data-testid="ai-term-category"
            >
              <option value="">{categoryName(null)}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryName(c)}
                </option>
              ))}
              <option value={OTHER}>{t("otherCategory")}</option>
            </select>
          </label>
          {category === OTHER ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-bold">{t("newCategory")}</span>
              <input
                value={otherCategory}
                onChange={(e) => setOtherCategory(e.target.value.toLowerCase())}
                maxLength={32}
                placeholder={t("newCategoryPh")}
                aria-invalid={!catOk || undefined}
                className={cn(input, "font-mono")}
              />
              <span className={cn("text-[11.5px]", catOk ? "text-faint" : "text-red-text")}>
                {t("categoryRule")}
              </span>
            </label>
          ) : null}
        </div>
        <label className="flex items-start gap-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="mt-0.5 size-4 accent-(--tint)"
            data-testid="ai-term-active"
          />
          <span>
            <strong>{t("active")}</strong>
            <span className="block text-[12px] text-muted">{t("activeHint")}</span>
          </span>
        </label>
        {editing ? (
          <p className="m-0 text-[12px] text-faint">
            {t("createdAt")} <DateTime at={term.created_at} />
          </p>
        ) : null}
        {error ? <ErrorLine error={error} /> : null}
      </div>

      <ActionBar testId="ai-term-actions">
        <Button type="submit" size="sm" loading={busy} disabled={!valid} data-testid="ai-term-save">
          <Icon name="check" size={14} />
          {editing && !term.active && active ? t("confirmSave") : t("save")}
        </Button>
        {editing && term.active ? (
          <Button
            type="button"
            size="sm"
            variant="subtle"
            disabled={busy}
            onClick={() => void save(false)}
            data-testid="ai-term-deactivate"
          >
            {t("deactivate")}
          </Button>
        ) : null}
        <span className="text-[11.5px] text-faint">{t("nextTraining")}</span>
      </ActionBar>
    </form>
  );
}
