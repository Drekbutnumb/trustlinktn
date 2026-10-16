"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Chip, Icon, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import {
  briefLogCode,
  CLAIM_CHECKS,
  checksOf,
  FACT_KEYS,
  restOf,
  teacherReasons,
  type Score,
} from "../../data";
import { Meter } from "../bits";
import { LabelName, useLabelWords } from "../names";

/** A brief code of a `claim_brief` row in words (BRIEF_LOG_CODES), else null (the code shows). */
export function useBriefCodeWords(task: string) {
  const t = useTranslations("modAi.predictions.briefCodes");
  return (code: string): string | null => {
    const known = briefLogCode(task, code);
    return known ? t(known as "no_answer") : null;
  };
}

/**
 * Why the external AI left a claim to the moderator (a `fast_track` answer), in words; a reason
 * logged before the codes keeps the API's text, marked as such.
 */
export function TeacherReasons({
  task,
  output,
}: {
  task: string;
  output: Record<string, unknown>;
}) {
  const t = useTranslations("modAi.predictions");
  const labelWords = useLabelWords();
  const reasons = teacherReasons(task, output);
  if (!reasons.length) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]" data-testid="ai-ft-reasons">
      {reasons.map((r, i) => (
        <li key={i} className="flex items-start gap-2">
          <Icon name="info" size={13} className="mt-0.5 shrink-0 text-muted" />
          {r.key ? (
            <span>
              {t(`ftReasons.${r.key}` as "ftReasons.teacher_reads_type", {
                count: r.count,
                type: r.type ? (labelWords("claim_type", r.type) ?? r.type) : "",
              })}
            </span>
          ) : (
            <span className="text-muted">
              <span className="me-1.5 font-mono text-[10px] tracking-[0.08em] uppercase">
                {t("apiText")}
              </span>
              <span lang="en">{r.text}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One block of a case: a small title, then its content. */
export function Block({
  title,
  children,
  testId,
  trailing,
}: {
  title: ReactNode;
  children: ReactNode;
  testId?: string;
  trailing?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex items-center gap-2">
        <h4 className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {title}
        </h4>
        <span className="h-px flex-1 bg-line2" aria-hidden />
        {trailing}
      </div>
      {children}
    </section>
  );
}

/** The scores of every class, highest first (the first one is what the model proposed). */
export function ScoreBars({ scores, model }: { scores: Score[]; model: string }) {
  if (!scores.length) return null;
  const top = scores[0]!.score;
  return (
    <ol className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="ai-scores">
      {scores.slice(0, 8).map((s) => (
        <li key={s.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <LabelName
            model={model}
            label={s.label}
            className={cn("truncate text-[13px]", s.score === top ? "font-bold" : "text-muted")}
          />
          <Meter value={s.score} color={s.score === top ? "var(--tint)" : "var(--faint)"} wide />
        </li>
      ))}
    </ol>
  );
}

/**
 * The words that drove the answer (as the model gives them). `wordOf`: a code the page has words
 * for (the brief's codes), shown in words with the code as its title.
 */
export function Words({
  words,
  wordOf,
}: {
  words: readonly string[];
  wordOf?: (code: string) => string | null;
}) {
  if (!words.length) return null;
  return (
    <p className="m-0 flex flex-wrap gap-1.5" data-testid="ai-words">
      {words.map((w, i) => {
        const named = wordOf?.(w) ?? null;
        return (
          <Chip
            key={`${w}-${i}`}
            variant="strong"
            size="md"
            className={named ? "text-[12px]" : "font-mono text-[12px]"}
            title={named ? w : undefined}
          >
            {named ?? w}
          </Chip>
        );
      })}
    </p>
  );
}

/** The automatic checks of a claim: passed, not passed, not run. */
export function ChecksList({ value }: { value: unknown }) {
  const t = useTranslations("modAi.checks");
  const rows = checksOf(value);
  if (!rows.length) return null;
  const ran = rows.filter((r) => r.passed !== null);
  return (
    <div className="flex flex-col gap-2" data-testid="ai-checks">
      <p className="m-0 text-[12.5px] text-muted">
        {t("passed", { n: ran.filter((r) => r.passed).length, all: ran.length })}
      </p>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1.5 p-0 max-[700px]:grid-cols-1">
        {rows.map((r) => (
          <li key={r.code} className="flex items-start gap-2 text-[13px]">
            <span
              aria-hidden
              className={cn(
                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full",
                r.passed === true && "bg-green-bg text-green",
                r.passed === false && "bg-warn-bg text-warn-text",
                r.passed === null && "bg-panel2 text-faint",
              )}
            >
              <Icon
                name={r.passed === true ? "check" : r.passed === false ? "minus" : "circleDash"}
                size={10}
                strokeWidth={3}
              />
            </span>
            <span className="min-w-0">
              {(CLAIM_CHECKS as readonly string[]).includes(r.code)
                ? t(`code.${r.code}` as "code.no_edit_signs")
                : r.code}
              <span className="ms-1.5 text-[11.5px] text-faint">
                {r.passed === true ? t("yes") : r.passed === false ? t("no") : t("notRun")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The type the checks propose for a claim (from the claim_type model), with its confidence. */
export function TypeSuggestion({ value }: { value: unknown }) {
  const t = useTranslations("modAi.predictions");
  if (!value || typeof value !== "object") return null;
  const v = value as {
    code?: unknown;
    model?: unknown;
    confidence?: unknown;
    explanation?: unknown;
  };
  if (typeof v.code !== "string") return null;
  return (
    <div className="flex flex-col gap-2" data-testid="ai-type-suggestion">
      <div className="flex flex-wrap items-center gap-3">
        <LabelName model="claim_type" label={v.code} className="text-[14px] font-bold" />
        <Meter value={typeof v.confidence === "number" ? v.confidence : null} />
        {typeof v.model === "string" ? (
          <Mono className="text-[11.5px] text-faint">{v.model}</Mono>
        ) : null}
      </div>
      {Array.isArray(v.explanation) ? (
        <Words words={v.explanation.filter((w): w is string => typeof w === "string")} />
      ) : null}
      <p className="m-0 text-[12px] text-faint">{t("typeNote")}</p>
    </div>
  );
}

/** Every other fact of the output, as the API gives it (the brief's codes in words). */
export function RestFacts({ output, task }: { output: Record<string, unknown>; task: string }) {
  const facts = useTranslations("modAi.predictions.facts");
  const wordOf = useBriefCodeWords(task);
  const rest = restOf(output);
  if (!rest.length) return null;
  return (
    <dl className="m-0 flex flex-col divide-y divide-line2" data-testid="ai-output-rest">
      {rest.map(([k, v]) => (
        <div
          key={k}
          className="grid grid-cols-[160px_minmax(0,1fr)] gap-3 py-2 max-[600px]:grid-cols-1"
        >
          <dt className="flex flex-col">
            {(FACT_KEYS as readonly string[]).includes(k) ? (
              <span className="text-[12.5px] font-bold">{facts(k as never)}</span>
            ) : null}
            <Mono className="text-[11px] text-muted">{k}</Mono>
          </dt>
          <dd className="m-0 min-w-0">
            <Value value={v} wordOf={wordOf} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Value({ value, wordOf }: { value: unknown; wordOf: (code: string) => string | null }) {
  const format = useFormatter();
  if (value === null || value === undefined) return <span className="text-faint">—</span>;
  if (typeof value === "boolean")
    return <Mono className="text-[12.5px]">{value ? "true" : "false"}</Mono>;
  if (typeof value === "number")
    return (
      <Mono className="text-[12.5px]">{format.number(value, { maximumFractionDigits: 4 })}</Mono>
    );
  if (typeof value === "string")
    return <span className="text-[13px] [overflow-wrap:anywhere]">{value}</span>;
  if (Array.isArray(value) && value.every((v) => typeof v !== "object" || v === null))
    return (
      <span className="flex flex-wrap gap-1">
        {value.map((v, i) => {
          const named = typeof v === "string" ? wordOf(v) : null;
          return named ? (
            <Chip key={i} variant="neutral" title={String(v)}>
              {named}
            </Chip>
          ) : (
            <Chip key={i} variant="neutral" className="font-mono">
              {String(v)}
            </Chip>
          );
        })}
      </span>
    );
  return (
    <pre className="m-0 max-h-64 overflow-auto rounded-md border border-line2 bg-input p-2.5 font-mono text-[11.5px] leading-normal text-muted">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
