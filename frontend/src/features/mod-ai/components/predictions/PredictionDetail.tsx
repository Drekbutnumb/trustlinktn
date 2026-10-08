"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button, Chip, Icon, Kbd, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import type { AiPredictionLog } from "../../api";
import {
  evidenceIdsOf,
  isModelTask,
  scoresOf,
  SOURCE_LOOK,
  TARGET_TYPES,
  targetHref,
  teacherReasons,
  type Source,
} from "../../data";
import { CopyId, Meter, When } from "../bits";
import { LabelName, TaskName, useAnswerSummary } from "../names";
import { ActionBar } from "../SplitView";
import {
  Block,
  ChecksList,
  RestFacts,
  ScoreBars,
  TeacherReasons,
  TypeSuggestion,
  useBriefCodeWords,
  Words,
} from "./OutputView";

/**
 * One AI answer as logged: what it proposed and how sure it was, the words behind it, the evidence
 * it cites and its target. Information for the moderator, never a decision.
 */
export function PredictionDetail({
  p,
  onTry,
  onTarget,
}: {
  p: AiPredictionLog;
  onTry: (model: string, text: string) => void;
  onTarget: (type: string | null, id: string) => void;
}) {
  const t = useTranslations("modAi.predictions");
  const sources = useTranslations("modAi.sources");
  const targets = useTranslations("modAi.targets");
  const format = useFormatter();
  const output = (p.output ?? {}) as Record<string, unknown>;
  const scores = scoresOf(output.scores);
  const evidence = evidenceIdsOf(output);
  if (p.target_type === "evidence" && p.target_id && !evidence.includes(p.target_id))
    evidence.unshift(p.target_id);
  const href = targetHref(p.target_type, p.target_id);
  const canTry = isModelTask(p.task) && !!p.input_preview;
  const targetName = p.target_type
    ? (TARGET_TYPES as readonly string[]).includes(p.target_type)
      ? targets(p.target_type as "claim")
      : p.target_type
    : null;
  const code = typeof output.code === "string" ? output.code : null;
  const summary = useAnswerSummary()(p.task, output);
  const briefWord = useBriefCodeWords(p.task);
  const teacherReasonsShown = teacherReasons(p.task, output).length > 0;

  return (
    <article className="flex min-h-full flex-1 flex-col" data-testid="ai-prediction">
      <header className="flex flex-col gap-2 border-b border-line2 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden
            className="size-2 rounded-full"
            style={{ background: SOURCE_LOOK[p.source as Source]?.color ?? "var(--faint)" }}
          />
          <span className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-muted uppercase">
            {sources.has(p.source as "rules") ? sources(p.source as "rules") : p.source}
          </span>
          <span className="flex-1" />
          <When at={p.created_at} />
          <CopyId id={p.id} testId="ai-prediction-id" />
        </div>
        <h2 className="m-0 font-display text-[22px] leading-tight font-bold">
          <TaskName task={p.task} withCode />
        </h2>
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
          <Mono className="text-text">{p.model}</Mono>
          <span>
            {format.dateTime(new Date(p.created_at), { dateStyle: "medium", timeStyle: "medium" })}
          </span>
          {p.latency_ms != null ? <span>{t("latency", { n: p.latency_ms })}</span> : null}
        </p>
        <p className="m-0 flex items-start gap-2 rounded-md bg-panel2 px-3 py-2 text-[12.5px] leading-snug text-muted">
          <Icon name="info" size={14} className="mt-px shrink-0" />
          {t("informs")}
        </p>
      </header>

      <div className="flex flex-col gap-5 px-5 py-5">
        <Block title={t("answer")} testId="ai-answer">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {p.label ? (
              <LabelName model={p.task} label={p.label} className="text-[17px] font-bold" />
            ) : code ? (
              <LabelName model={p.task} label={code} className="text-[17px] font-bold" />
            ) : summary ? (
              <span className="text-[15px] font-bold" data-testid="ai-answer-summary">
                {summary}
              </span>
            ) : (
              <span className="text-[14px] text-muted">{t("noLabel")}</span>
            )}
            <span className="inline-flex items-center gap-2 text-[12.5px] text-muted">
              {t("confidence")} <Meter value={p.confidence} wide testId="ai-confidence" />
            </span>
          </div>
        </Block>

        {scores.length ? (
          <Block title={t("scores")}>
            <ScoreBars scores={scores} model={p.task} />
          </Block>
        ) : null}

        {p.explanation.length ? (
          <Block title={t("words")}>
            <Words words={p.explanation} wordOf={briefWord} />
          </Block>
        ) : null}

        {teacherReasonsShown ? (
          <Block title={t("ftReasonsTitle")}>
            <TeacherReasons task={p.task} output={output} />
          </Block>
        ) : null}

        {p.input_preview ? (
          <Block title={t("read")}>
            <blockquote className="m-0 rounded-md border-s-2 border-line-hi bg-input px-3 py-2 text-[13.5px] leading-normal [overflow-wrap:anywhere]">
              {p.input_preview}
            </blockquote>
            <p className="m-0 text-[11.5px] text-faint">{t("readNote")}</p>
          </Block>
        ) : null}

        {output.checks ? (
          <Block title={t("checks")}>
            <ChecksList value={output.checks} />
          </Block>
        ) : null}

        {output.type_suggestion ? (
          <Block title={t("type")}>
            <TypeSuggestion value={output.type_suggestion} />
          </Block>
        ) : null}

        <Block title={t("evidence", { n: evidence.length })} testId="ai-evidence">
          {evidence.length ? (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {evidence.map((id) => (
                <li
                  key={id}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-input ps-2.5"
                >
                  <Link
                    href={moderationHref("evidence", id)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-bold text-text no-underline hover:underline"
                  >
                    <Icon name="image" size={13} />
                    {t("evidenceOpen")}
                  </Link>
                  <CopyId id={id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-[12.5px] text-muted">{t("noEvidence")}</p>
          )}
        </Block>

        <Block title={t("target")} testId="ai-target">
          {p.target_id ? (
            <div className="flex flex-wrap items-center gap-2">
              {targetName ? <Chip variant="strong">{targetName}</Chip> : null}
              <CopyId id={p.target_id} />
              {href ? (
                <Link
                  href={href}
                  className="text-[12.5px] font-bold text-text no-underline hover:underline"
                  data-testid="ai-target-open"
                >
                  {t("targetOpen")}
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => onTarget(p.target_type, p.target_id!)}
                className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted hover:text-text hover:underline"
                data-testid="ai-target-related"
              >
                {t("targetAll")}
              </button>
            </div>
          ) : (
            <p className="m-0 text-[12.5px] text-muted">
              {targetName ? targetName : t("noTarget")}
            </p>
          )}
        </Block>

        <Block title={t("rest")}>
          <RestFacts output={output} task={p.task} />
          <details className="text-[12px] text-muted">
            <summary className="cursor-pointer font-bold">{t("raw")}</summary>
            <pre className="m-0 mt-2 max-h-80 overflow-auto rounded-md border border-line2 bg-input p-2.5 font-mono text-[11.5px] leading-normal">
              {JSON.stringify(p.output, null, 2)}
            </pre>
          </details>
        </Block>
      </div>

      {canTry || href ? (
        <ActionBar testId="ai-prediction-actions">
          {canTry ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onTry(p.task, p.input_preview!)}
              className="gap-1.5"
              data-testid="ai-try-text"
            >
              {t("try")} <Kbd className="ms-1">T</Kbd>
            </Button>
          ) : null}
          {href ? (
            <Button asChild size="sm">
              <Link href={href}>{t("targetOpen")}</Link>
            </Button>
          ) : null}
        </ActionBar>
      ) : null}
    </article>
  );
}
