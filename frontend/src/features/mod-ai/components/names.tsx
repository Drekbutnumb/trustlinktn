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

export function useModelTitle() {
  const t = useTranslations("modAi.models");
  return (name: string, apiTitle?: string | null) =>
    (MODEL_NAMES as readonly string[]).includes(name)
      ? t(`${name}.title` as "claim_type.title")
      : (apiTitle ?? name);
}

export function useModelText() {
  const t = useTranslations("modAi.models");
  return (name: string, apiText?: string | null) =>
    (MODEL_NAMES as readonly string[]).includes(name)
      ? t(`${name}.text` as "claim_type.text")
      : (apiText ?? "");
}

export function useAnswerSummary() {
  const t = useTranslations("modAi.predictions.summary");
  return (task: string, output: Record<string, unknown>): string | null => {
    const s = answerSummary(task, output);
    if (!s) return null;
    return s.key === "brief" ? t("brief", s.values) : t("masks", s.values);
  };
}

export function useLabelWords() {
  const t = useTranslations("modAi.labels");
  return (model: string, label: string): string | null => {
    const group = labelWordsGroup(model, label);
    return group ? t(`${group}.${label}` as never) : null;
  };
}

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

export function useKindTitle() {
  const t = useTranslations("modAi.watcher.kinds");
  return (kind: string) =>
    alertKindLook(kind) ? t(`${kind}.title` as "claim_spike.title") : kind.replace(/_/g, " ");
}

export function useCategoryName() {
  const t = useTranslations("modAi.glossary.categories");
  return (code: string | null | undefined) => {
    if (!code) return t("none");
    if (!(TERM_CATEGORIES as readonly string[]).includes(code)) return code;
    const key = code as (typeof TERM_CATEGORIES)[number];
    return t(key);
  };
}
