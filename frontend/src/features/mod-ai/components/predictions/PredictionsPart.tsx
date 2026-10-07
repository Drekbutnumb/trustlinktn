"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { LoadMore, Skeleton, toast, useCursorPagination } from "@/components/ui";
import { shortId } from "@/lib/ids";

import { listPredictions, type AiOverview } from "../../api";
import {
  countsBy,
  isModelTask,
  isUuid,
  neighbour,
  SOURCES,
  TARGET_TYPES,
  taskChips,
  type Source,
} from "../../data";
import { ErrorLine, FilterChip, KeysLegend } from "../bits";
import { TaskName } from "../names";
import { PickHint, SplitView } from "../SplitView";
import { useAiQuery } from "../useAiQuery";
import { useListKeys } from "../useListKeys";
import { PredictionDetail } from "./PredictionDetail";
import { PredictionRow } from "./PredictionRow";

/**
 * "IA › Propositions": every AI answer, newest first, filtered by task, source or target (a link
 * from a claim can open "everything the AI said about it"). The list on the start side, the
 * opened answer on the end side.
 */
export function PredictionsPart({
  overview,
  round,
  onTry,
}: {
  overview: AiOverview | null;
  round: number;
  onTry: (model: string, text: string) => void;
}) {
  const t = useTranslations("modAi.predictions");
  const sources = useTranslations("modAi.sources");
  const targets = useTranslations("modAi.targets");
  const common = useTranslations("modAi.common");
  const q = useAiQuery();
  const task = q.get("task");
  const rawSource = q.get("source");
  const source = (SOURCES as readonly string[]).includes(rawSource ?? "")
    ? (rawSource as Source)
    : null;
  const targetType = q.get("target_type");
  const targetId = q.get("target_id");
  const id = q.get("id");
  const filters = {
    task,
    source,
    target_type: targetType,
    target_id: isUuid(targetId) ? targetId : null,
  };
  const list = useCursorPagination((cursor, signal) => listPredictions(filters, cursor, signal), {
    key: `${JSON.stringify(filters)}|${round}`,
  });
  const items = list.items;
  const ids = items.map((p) => p.id);
  const current = items.find((p) => p.id === id) ?? null;
  const [focus, setFocus] = useState<string | null>(null);
  const [lookFor, setLookFor] = useState(targetId ?? "");
  const [bad, setBad] = useState(false);

  const rows = overview?.predictions_24h ?? [];
  const byTask = countsBy(rows, (r) => r.task);
  const bySource = countsBy(rows, (r) => r.source);
  const open = (next: string | null) => {
    setFocus(next);
    q.set({ id: next });
  };
  const move = (step: number) => {
    const next = neighbour(ids, focus ?? id, step);
    setFocus(next);
    if (next) document.getElementById(`ai-pred-${next}`)?.scrollIntoView({ block: "nearest" });
  };
  const tryCurrent = () => {
    if (current && isModelTask(current.task) && current.input_preview)
      onTry(current.task, current.input_preview);
  };
  useListKeys("predictions", {
    next: () => move(1),
    prev: () => move(-1),
    open: () => open(focus ?? ids[0] ?? null),
    close: () => open(null),
    try: tryCurrent,
    copy: () => {
      if (!current) return;
      void navigator.clipboard
        .writeText(current.id)
        .then(() => toast.success(common("copied"), { description: current.id }));
    },
  });
  const setFilter = (patch: Record<string, string | null>) => q.set({ ...patch, id: null });

  const listSide = (
    <>
      <div className="flex flex-col gap-2 border-b border-line2 p-3">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const v = lookFor.trim();
            if (v && !isUuid(v)) return setBad(true);
            setBad(false);
            setFilter({ target_id: v || null });
          }}
          className="flex h-9 items-center gap-2 rounded-md border border-line bg-input px-2.5 focus-within:border-line-hi"
        >
          <input
            value={lookFor}
            onChange={(e) => {
              setLookFor(e.target.value);
              setBad(false);
            }}
            placeholder={t("targetPh")}
            aria-label={t("targetAria")}
            aria-invalid={bad || undefined}
            className="min-w-0 flex-1 border-0 bg-transparent font-mono text-[12px] text-text outline-none placeholder:font-sans placeholder:text-muted"
            data-testid="ai-target-search"
          />
          <button
            type="submit"
            className="h-6 rounded-sm border-0 bg-panel2 px-2 text-[11.5px] font-bold text-text"
          >
            {t("find")}
          </button>
        </form>
        {bad ? <p className="m-0 text-[12px] text-red-text">{t("badId")}</p> : null}
        <p className="m-0 text-[11.5px] text-faint">{t("count24h")}</p>
      </div>
      {list.status === "error" ? (
        <div className="p-3">
          <ErrorLine error={list.error} onRetry={() => void list.reload()} />
        </div>
      ) : null}
      <ul
        className="m-0 list-none p-0"
        data-testid="ai-predictions-list"
        aria-label={t("listAria")}
      >
        {list.loading && !items.length
          ? [0, 1, 2, 3].map((i) => (
              <li key={i} className="border-b border-line2 px-3.5 py-3">
                <Skeleton className="h-12 w-full" />
              </li>
            ))
          : null}
        {list.status === "ready" && !items.length ? (
          <li
            className="px-4 py-10 text-center text-[13px] text-muted"
            data-testid="ai-predictions-empty"
          >
            {t("empty")}
          </li>
        ) : null}
        {items.map((p) => (
          <PredictionRow
            key={p.id}
            p={p}
            open={p.id === id}
            focused={p.id === focus}
            onOpen={() => open(p.id)}
          />
        ))}
      </ul>
      <div className="p-3">
        <LoadMore
          pagination={list}
          label={common("more")}
          loadingLabel={common("loading")}
          errorLabel={common("failed")}
          retryLabel={common("retry")}
        />
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-3" data-testid="ai-predictions">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("tasksAria")}>
        <FilterChip active={!task} onClick={() => setFilter({ task: null })} testId="ai-task-all">
          {t("allTasks")}
        </FilterChip>
        {taskChips(byTask, task).map((k) => (
          <FilterChip
            key={k}
            active={task === k}
            onClick={() => setFilter({ task: task === k ? null : k })}
            count={byTask[k] ?? null}
            testId={`ai-task-${k}`}
          >
            <TaskName task={k} />
          </FilterChip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("sourcesAria")}>
        {SOURCES.map((s) => (
          <FilterChip
            key={s}
            active={source === s}
            onClick={() => setFilter({ source: source === s ? null : s })}
            count={bySource[s] ?? null}
            testId={`ai-source-${s}`}
          >
            {sources(s)}
          </FilterChip>
        ))}
        <span aria-hidden className="mx-1 h-[18px] w-px bg-line" />
        {TARGET_TYPES.map((tt) => (
          <FilterChip
            key={tt}
            active={targetType === tt}
            onClick={() => setFilter({ target_type: targetType === tt ? null : tt })}
            testId={`ai-target-type-${tt}`}
          >
            {targets(tt)}
          </FilterChip>
        ))}
        {filters.target_id ? (
          <FilterChip
            active
            onClick={() => {
              setLookFor("");
              setFilter({ target_id: null, target_type: null });
            }}
            testId="ai-target-clear"
          >
            {t("targetChip", { id: shortId(filters.target_id) })} ×
          </FilterChip>
        ) : null}
      </div>
      <KeysLegend part="predictions" />
      <SplitView
        testId="ai-predictions-split"
        open={!!id}
        onBack={() => open(null)}
        backLabel={t("back")}
        list={listSide}
        detail={
          current ? (
            <PredictionDetail
              key={current.id}
              p={current}
              onTry={onTry}
              onTarget={(type, tid) => {
                setLookFor(tid);
                q.set({ target_type: type, target_id: tid, task: null, source: null });
              }}
            />
          ) : id && list.status === "ready" ? (
            <PickHint>{t("notInList")}</PickHint>
          ) : (
            <PickHint>{t("pick")}</PickHint>
          )
        }
      />
    </div>
  );
}
