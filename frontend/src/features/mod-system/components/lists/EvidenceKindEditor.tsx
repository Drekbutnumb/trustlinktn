"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Kbd, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";

import { saveEvidenceKind, type EvidenceKind } from "../../api";
import {
  changedFields,
  CODE_PATTERN,
  LIMITS,
  trimWords,
  wordsDraft,
  wordsProblems,
  type WordsDraft,
} from "../../data";
import { ErrorLine, Label, Switch } from "../common";
import { ActionBar, DetailHead, KBD_ON_RED } from "../layout";
import { ActiveChip, CodeField, TogglePill, useAppLabel, WordsFields } from "./parts";

interface KindDraft {
  name: WordsDraft;
  descriptions: WordsDraft;
  active: boolean;
}

function toDraft(kind: EvidenceKind | null): KindDraft {
  return {
    name: wordsDraft(kind?.name),
    descriptions: wordsDraft(
      kind ? { ...kind.descriptions, en: kind.descriptions?.en ?? kind.description } : null,
    ),
    active: kind?.active ?? true,
  };
}

/**
 * An evidence kind, opened or new: its name and description in fr / ar / en and active; the
 * claim types that ask for it (each opens that type).
 */
export function EvidenceKindEditor({
  kind,
  codes,
  usedBy,
  onSaved,
  onOpenType,
}: {
  kind: EvidenceKind | null;
  codes: readonly string[];
  usedBy: readonly string[];
  onSaved: (saved: EvidenceKind) => void;
  onOpenType: (code: string) => void;
}) {
  const t = useTranslations("modSystem.lists");
  const label = useAppLabel("evidenceKinds");
  const typeLabel = useAppLabel("claimTypes");
  const isNew = !kind;
  const before = toDraft(kind);
  const [code, setCode] = useState("");
  const [d, setD] = useState<KindDraft>(() => before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const codeOk = CODE_PATTERN.test(code);
  const taken = isNew && codes.includes(code);
  const clean = { ...d, name: trimWords(d.name), descriptions: trimWords(d.descriptions) };
  const patch = isNew ? clean : changedFields(before, clean);
  const problems = wordsProblems(d);
  const dirty = isNew
    ? [...Object.values(d.name), ...Object.values(d.descriptions)].some((w) => w.trim() !== "")
    : Object.keys(patch).length > 0;
  const ready = dirty && problems.length === 0 && (!isNew || (codeOk && !taken));

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveEvidenceKind(isNew ? code : kind.code, patch);
      toast.success(
        isNew ? t("created", { code: saved.code }) : t("savedKind", { code: saved.code }),
      );
      refreshModCounts();
      onSaved(saved);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const appLabel = kind ? label(kind.code, kind.name) : null;
  return (
    <div
      className="flex min-h-full flex-1 flex-col"
      data-testid="kind-editor"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void save();
        }
      }}
    >
      <DetailHead
        label={t("evidence_kinds.one")}
        title={isNew ? t("newKind") : (appLabel ?? kind.code)}
        aside={kind ? <ActiveChip active={d.active} /> : null}
      >
        {kind ? (
          <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <Mono className="text-[12px] text-text">{kind.code}</Mono>
            {appLabel ? null : <span>{t("noAppLabel")}</span>}
          </p>
        ) : null}
      </DetailHead>
      <div className="flex flex-col gap-5 px-4 py-4">
        {isNew ? <CodeField value={code} onChange={setCode} valid={codeOk} taken={taken} /> : null}
        <WordsFields
          idPrefix="kind"
          name={d.name}
          descriptions={d.descriptions}
          onName={(lang, v) => setD((x) => ({ ...x, name: { ...x.name, [lang]: v } }))}
          onDescriptions={(lang, v) =>
            setD((x) => ({ ...x, descriptions: { ...x.descriptions, [lang]: v } }))
          }
          maxDescription={LIMITS.kindDescription}
        />
        <div className="flex items-center gap-3">
          <Switch
            checked={d.active}
            onChange={(v) => setD((x) => ({ ...x, active: v }))}
            label={t("fields.active")}
            testId="kind-active"
          />
          <span className="text-[13px]">
            <strong>{d.active ? t("active") : t("inactive")}</strong>{" "}
            <span className="text-muted">{t("activeKindHint")}</span>
          </span>
        </div>
        {kind ? (
          <section className="flex flex-col gap-2" data-testid="kind-used-by">
            <Label>{t("usedBy", { n: usedBy.length })}</Label>
            {usedBy.length ? (
              <div className="flex flex-wrap gap-1.5">
                {usedBy.map((c) => (
                  <TogglePill key={c} on={false} onClick={() => onOpenType(c)}>
                    {typeLabel(c) ?? c}
                  </TogglePill>
                ))}
              </div>
            ) : (
              <p className="m-0 text-[12.5px] text-muted">{t("usedByNone")}</p>
            )}
          </section>
        ) : null}
        {dirty && problems.length ? (
          <p className="m-0 text-[12.5px] text-warn-text" data-testid="kind-problems">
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
          data-testid="kind-save"
        >
          {isNew ? t("create") : t("save")}
          <Kbd className={KBD_ON_RED}>Ctrl ↵</Kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!dirty || busy || isNew}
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
