"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, Mono, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";

import { listModels } from "../../api";
import { modelTabOf, neighbour } from "../../data";
import type { Handoff } from "../AiScreen";
import { ErrorLine, KeysLegend, Meter } from "../bits";
import { useModelTitle } from "../names";
import { PickHint, SplitView } from "../SplitView";
import { useAiQuery } from "../useAiQuery";
import { useListKeys } from "../useListKeys";
import { useLoad } from "../useLoad";
import { ModelDetail } from "./ModelDetail";

/**
 * "IA › Modèles": the internal models that learn from moderators' decisions. Each one with its
 * versions and their metrics, a place to try a text, the examples staff taught it; retraining and
 * activating a version are admin decisions (confirmed).
 */
export function ModelsPart({
  round,
  handoff,
  onChanged,
}: {
  round: number;
  handoff: Handoff | null;
  onChanged: () => void;
}) {
  const t = useTranslations("modAi.models");
  const title = useModelTitle();
  const q = useAiQuery();
  const models = useLoad("models", (s) => listModels(s), round);
  const list = models.data ?? [];
  const names = list.map((m) => m.name);
  const id = q.get("id");
  const tab = modelTabOf(q.get("tab"));
  // desktop: the first model is open when none is named; a phone shows the list first
  const shown = id && names.includes(id) ? id : (names[0] ?? null);
  const [focus, setFocus] = useState<string | null>(null);
  const open = (name: string | null) => {
    setFocus(name);
    q.set({ id: name, tab: null });
  };
  useListKeys("models", {
    next: () => setFocus(neighbour(names, focus ?? shown, 1)),
    prev: () => setFocus(neighbour(names, focus ?? shown, -1)),
    open: () => open(focus ?? shown),
    close: () => open(null),
    versions: () => q.set({ id: shown, tab: null }),
    try: () => q.set({ id: shown, tab: "try" }),
    examples: () => q.set({ id: shown, tab: "examples" }),
  });

  const listSide = (
    <>
      {models.error ? (
        <div className="p-3">
          <ErrorLine error={models.error} onRetry={models.reload} />
        </div>
      ) : null}
      <ul className="m-0 list-none p-0" data-testid="ai-models-list">
        {!models.data && models.loading
          ? [0, 1, 2].map((i) => (
              <li key={i} className="border-b border-line2 px-3.5 py-3">
                <Skeleton className="h-14 w-full" />
              </li>
            ))
          : null}
        {list.map((m) => (
          <li key={m.name}>
            <button
              type="button"
              aria-current={m.name === shown ? "true" : undefined}
              onClick={() => open(m.name)}
              className={cn(
                "flex w-full flex-col gap-1 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
                m.name === shown ? "bg-panel2" : "hover:bg-panel2/60",
                m.name === focus &&
                  m.name !== shown &&
                  "shadow-[inset_3px_0_0_var(--tint)] rtl:shadow-[inset_-3px_0_0_var(--tint)]",
              )}
              data-testid="ai-model-row"
            >
              <span className="flex items-center gap-2">
                <strong className="min-w-0 flex-1 truncate text-[14px]">
                  {title(m.name, m.title)}
                </strong>
                <Chip variant={m.status === "active" ? "green" : "warn"} dot>
                  {m.status === "active" ? t("active") : t("notTrained")}
                </Chip>
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                <Mono className="text-text">{m.active?.tag ?? m.name}</Mono>
                <span className="inline-flex items-center gap-1.5">
                  {t("f1")} <Meter value={m.active?.metrics.macro_f1 ?? null} />
                </span>
              </span>
              <span className="text-[11.5px] text-faint">
                {t("rowFacts", {
                  versions: m.versions,
                  real: m.real_labels,
                  today: m.predictions_24h,
                })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-auto p-3">
        <KeysLegend part="models" />
      </div>
    </>
  );

  return (
    <SplitView
      testId="ai-models"
      listWidth="320px"
      open={!!id}
      onBack={() => open(null)}
      backLabel={t("back")}
      list={listSide}
      detail={
        shown ? (
          <ModelDetail
            key={shown}
            name={shown}
            tab={tab}
            onTab={(next) => q.set({ id: shown, tab: next === "versions" ? null : next })}
            round={round}
            handoff={handoff?.model === shown ? handoff.text : null}
            onChanged={onChanged}
          />
        ) : (
          <PickHint>{models.loading ? "…" : t("pick")}</PickHint>
        )
      }
    />
  );
}
