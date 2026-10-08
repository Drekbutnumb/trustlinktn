"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Kbd, Mono, toast } from "@/components/ui";
import { wordIn } from "@/lib/lookups";

import { saveWordRow, type WordRow } from "../../api";
import {
  canSwitch,
  LIMITS,
  wordRowDraft,
  wordRowPatch,
  wordRowProblems,
  type WordListId,
  type WordListRules,
  type WordRowDraft,
} from "../../data";
import { ErrorLine, Switch } from "../common";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";
import { ActiveChip, WordsFields } from "./parts";

/**
 * A row of the other lists (report reasons, platforms, roles...): its name in fr / ar / en, its
 * description where the list has one, "active" where the list can be switched (never a code the
 * app needs on). Its code never changes; a new row comes with the code.
 */
export function WordRowEditor({
  list,
  rules,
  row,
  onSaved,
}: {
  list: WordListId;
  rules: WordListRules;
  row: WordRow;
  onSaved: (saved: WordRow) => void;
}) {
  const t = useTranslations("modSystem.lists");
  const locale = useLocale();
  const before = wordRowDraft(row, rules);
  const [d, setD] = useState<WordRowDraft>(() => before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const patch = wordRowPatch(before, d);
  const problems = wordRowProblems(d);
  const dirty = Object.keys(patch).length > 0;
  const ready = dirty && problems.length === 0;
  const kept = rules.switchable && !canSwitch(rules, row.code);

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveWordRow(list, row.code, patch);
      toast.success(t("savedRow", { code: saved.code }));
      onSaved(saved);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const label = wordIn(row.name, locale);
  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      data-testid="word-row-editor"
      data-list={list}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      <DetailHead
        label={t(`${list}.one`)}
        title={label ?? row.code}
        aside={d.active !== null ? <ActiveChip active={d.active} /> : null}
      >
        <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
          <Mono className="text-[12px] text-text">{row.code}</Mono>
          <span>{t("codeFixed")}</span>
        </p>
      </DetailHead>
      <div className="flex flex-col gap-5 px-4 py-4">
        <WordsFields
          idPrefix={`word-${list}`}
          name={d.name}
          descriptions={d.descriptions}
          onName={(lang, v) => setD((x) => ({ ...x, name: { ...x.name, [lang]: v } }))}
          onDescriptions={(lang, v) =>
            setD((x) =>
              x.descriptions ? { ...x, descriptions: { ...x.descriptions, [lang]: v } } : x,
            )
          }
          maxDescription={LIMITS.lookupDescription}
          hint={rules.descriptions ? t("wordsHint") : t("namesHint")}
        />
        {d.active !== null ? (
          <div className="flex items-center gap-3">
            <Switch
              checked={d.active}
              onChange={(v) => setD((x) => ({ ...x, active: v }))}
              label={t("fields.active")}
              disabled={kept}
              testId="word-row-active"
            />
            <span className="text-[13px]">
              <strong>{d.active ? t("active") : t("inactive")}</strong>{" "}
              <span className="text-muted">
                {/* every list that can be switched has its hint */}
                {kept ? t("keptActive") : t(`${list}.activeHint` as "platforms.activeHint")}
              </span>
            </span>
          </div>
        ) : (
          <p className="m-0 text-[12.5px] text-muted" data-testid="word-row-no-flag">
            {list === "roles" ? t("rolesWordsOnly") : t("noFlag")}
          </p>
        )}
        {dirty && problems.length ? (
          <p className="m-0 text-[12.5px] text-warn-text" data-testid="word-row-problems">
            {problems.map((p) => t(`problems.${p}` as "problems.description")).join(" · ")}
          </p>
        ) : null}
        {error ? <ErrorLine error={error} /> : null}
      </div>
      <ActionBar>
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={!ready}
          loading={busy}
          data-testid="word-row-save"
        >
          {t("save")}
          <Kbd className={KBD_ON_RED}>Ctrl ↵</Kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!dirty || busy}
          onClick={() => {
            setD(before);
            setError(null);
          }}
        >
          {t("undo")}
        </Button>
      </ActionBar>
    </div>
  );
}
