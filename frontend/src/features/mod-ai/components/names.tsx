"use client";

import { useTranslations } from "next-intl";

import { Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";

import {
  alertKindLook,
  answerSummary,
  labelWordsGroup,
  MODEL_NAMES,
  TASKS,
  TERM_CATEGORIES,
  versionNote,
} from "../data";

/**
 * A version's note (or a retrain's reason) in the reader's language: what started the training,
 * then what it decided with the macro-F1 values. Null when the page has no words for its code (the
 * caller shows the API's English text then).
 */
export function useNoteWords() {
  const t = useTranslations("modAi.models.note");
  const format = useFormatter();
  return (
    code: string | null | undefined,
    params: Record<string, unknown> | null | undefined,
  ): string | null => {
    const n = versionNote(code, params);
    if (!n) return null;
    const pct = (v: number | null) =>
      v == null ? "—" : format.number(v, { style: "percent", maximumFractionDigits: 1 });
    const note = t(`codes.${n.code}` as "codes.activated", {
      new: pct(n.f1),
      old: pct(n.before),
      v: n.version ?? "—",
    });
    const event = n.event ? t(`events.${n.event}`) : n.rawEvent;
    return event ? t("withEvent", { event, note }) : note;
  };
}

/** A task in words when it has some (TASKS), else its code. */
export function TaskName({ task, withCode }: { task: string; withCode?: boolean }) {
  const t = useTranslations("modAi.tasks");
  const known = (TASKS as readonly string[]).includes(task);
  if (!known) return <Mono className="text-[12.5px]">{task}</Mono>;
  const key = task as (typeof TASKS)[number];
  return (
    <>
      {t(key)}
      {withCode ? <Mono className="ms-1.5 text-[11px] font-normal text-faint">{task}</Mono> : null}
    </>
  );
}

/** A model's title in the reader's language (the API's English title for a model added later). */
export function useModelTitle() {
  const t = useTranslations("modAi.models");
  return (name: string, apiTitle?: string | null) =>
    (MODEL_NAMES as readonly string[]).includes(name)
      ? t(`${name}.title` as "claim_type.title")
      : (apiTitle ?? name);
}

/** A model's job in the reader's language (else the API's description). */
export function useModelText() {
  const t = useTranslations("modAi.models");
  return (name: string, apiText?: string | null) =>
    (MODEL_NAMES as readonly string[]).includes(name)
      ? t(`${name}.text` as "claim_type.text")
      : (apiText ?? "");
}

/** The one-line summary of an answer without a class (the brief, the name masks), else null. */
export function useAnswerSummary() {
  const t = useTranslations("modAi.predictions.summary");
  return (task: string, output: Record<string, unknown>): string | null => {
    const s = answerSummary(task, output);
    if (!s) return null;
    return s.key === "brief" ? t("brief", s.values) : t("masks", s.values);
  };
}

/** A class in words (MODEL_LABELS: the models' classes, the codes other tasks answer), else null. */
export function useLabelWords() {
  const t = useTranslations("modAi.labels");
  return (model: string, label: string): string | null => {
    const group = labelWordsGroup(model, label);
    return group ? t(`${group}.${label}` as never) : null;
  };
}

/**
 * A model's class in words when it has some, else the code. The code always stays visible in mono
 * (it is what the model answered).
 */
export function LabelName({
  model,
  label,
  className,
}: {
  model: string;
  label: string;
  className?: string;
}) {
  const words = useLabelWords()(model, label);
  return (
    <span className={className}>
      {words ? <span className="me-1.5">{words}</span> : null}
      <Mono className={words ? "text-[11px] text-faint" : "text-[12.5px]"}>{label}</Mono>
    </span>
  );
}

/** A watcher kind in words (ALERT_KINDS), else its code. */
export function useKindTitle() {
  const t = useTranslations("modAi.watcher.kinds");
  return (kind: string) =>
    alertKindLook(kind) ? t(`${kind}.title` as "claim_spike.title") : kind.replace(/_/g, " ");
}

/** A glossary category in words (TERM_CATEGORIES), else its code. */
export function useCategoryName() {
  const t = useTranslations("modAi.glossary.categories");
  return (code: string | null | undefined) => {
    if (!code) return t("none");
    if (!(TERM_CATEGORIES as readonly string[]).includes(code)) return code;
    const key = code as (typeof TERM_CATEGORIES)[number];
    return t(key);
  };
}
