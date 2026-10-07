"use client";

import { useTranslations } from "next-intl";

import { Mono } from "@/components/ui";
import { shortId } from "@/lib/ids";
import { cn } from "@/lib/utils";

import type { AiPredictionLog } from "../../api";
import { checksOf, evidenceIdsOf, SOURCE_LOOK, TARGET_TYPES, type Source } from "../../data";
import { Meter, When } from "../bits";
import { LabelName, TaskName, useAnswerSummary } from "../names";

/** One answer in the list: task, what it proposed, how sure, its target, when. */
export function PredictionRow({
  p,
  open,
  focused,
  onOpen,
}: {
  p: AiPredictionLog;
  open: boolean;
  focused: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("modAi.predictions");
  const targets = useTranslations("modAi.targets");
  const output = (p.output ?? {}) as Record<string, unknown>;
  const checks = checksOf(output.checks).filter((c) => c.passed !== null);
  const cited = evidenceIdsOf(output).length;
  const code = typeof output.code === "string" ? output.code : null;
  const summary = useAnswerSummary()(p.task, output);
  return (
    <li id={`ai-pred-${p.id}`}>
      <button
        type="button"
        aria-current={open ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "flex w-full flex-col gap-1 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
          open ? "bg-panel2" : "hover:bg-panel2/60",
          focused &&
            !open &&
            "shadow-[inset_3px_0_0_var(--tint)] rtl:shadow-[inset_-3px_0_0_var(--tint)]",
        )}
        data-testid="ai-prediction-row"
      >
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-[7px] shrink-0 rounded-full"
            style={{ background: SOURCE_LOOK[p.source as Source]?.color ?? "var(--faint)" }}
          />
          <span className="truncate font-mono text-[10px] font-bold tracking-[0.1em] text-muted uppercase">
            <TaskName task={p.task} />
          </span>
          <span className="flex-1" />
          <When at={p.created_at} />
        </span>
        <span className="truncate text-[13.5px] font-bold">
          {p.label ? (
            <LabelName model={p.task} label={p.label} />
          ) : checks.length ? (
            t("checksShort", { n: checks.filter((c) => c.passed).length, all: checks.length })
          ) : code ? (
            <LabelName model={p.task} label={code} />
          ) : summary ? (
            <span className="font-semibold">{summary}</span>
          ) : (
            <span className="font-normal text-muted">{t("noLabel")}</span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
          <Meter value={p.confidence} />
          {p.target_type ? (
            <span>
              {(TARGET_TYPES as readonly string[]).includes(p.target_type)
                ? targets(p.target_type as "claim")
                : p.target_type}
              {p.target_id ? (
                <Mono className="ms-1 text-faint">{shortId(p.target_id)}</Mono>
              ) : null}
            </span>
          ) : null}
          {cited ? <span>{t("citesShort", { n: cited })}</span> : null}
        </span>
      </button>
    </li>
  );
}
