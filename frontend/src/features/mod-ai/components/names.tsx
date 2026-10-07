"use client";

import { useTranslations } from "next-intl";

import { Mono } from "@/components/ui";

import { alertKindLook, MODEL_NAMES, TASKS, TERM_CATEGORIES } from "../data";

/** A task in words when it has some (TASKS), else its code. */
export function TaskName({ task, withCode }: { task: string; withCode?: boolean }) {
  const t = useTranslations("modAi.tasks");
  const known = (TASKS as readonly string[]).includes(task);
  if (!known) return <Mono className="text-[12.5px]">{task}</Mono>;
  return (
    <>
      {t(task as "claim_type")}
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

/**
 * A model's class: a claim type in the app's words (claimTypes), else the code. The code always
 * stays visible in mono (it is what the model answered).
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
  const types = useTranslations("claimTypes");
  const words =
    model.startsWith("claim_type") && types.has(label as "other") ? types(label as "other") : null;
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
  return (code: string | null | undefined) =>
    !code
      ? t("none")
      : (TERM_CATEGORIES as readonly string[]).includes(code)
        ? t(code as "payment")
        : code;
}
