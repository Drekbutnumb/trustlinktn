"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon } from "@/components/ui";
import { ModerationFrame } from "@/features/staff-console";

import { getOverview, listAlerts } from "../api";
import { AI_PARTS, partOf, type AiPart } from "../data";
import { GlossaryPart } from "./glossary/GlossaryPart";
import { ModelsPart } from "./models/ModelsPart";
import { OverviewPart } from "./overview/OverviewPart";
import { PredictionsPart } from "./predictions/PredictionsPart";
import { RouterPart } from "./router/RouterPart";
import { useAiQuery } from "./useAiQuery";
import { useLoad } from "./useLoad";
import { WatcherPart } from "./watcher/WatcherPart";

export interface Handoff {
  model: string;
  text: string;
}

export function AiScreen() {
  const t = useTranslations("modAi");
  const q = useAiQuery();
  const part = partOf(q.get("part"));
  const [round, setRound] = useState(0);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const overview = useLoad("overview", (s) => getOverview(s));
  const open = useLoad("open-alerts", (s) => listAlerts({ status: "open" }, null, s, 200));
  const refresh = () => {
    setRound((n) => n + 1);
    overview.reload();
    open.reload();
  };

  const o = overview.data;
  const openCount = open.data ? open.data.items.length : undefined;
  const counts: Partial<Record<AiPart, number | undefined>> = {
    predictions: o?.predictions_24h.reduce((n, r) => n + r.count, 0),
    models: o?.models.length,
    watcher: openCount,
    glossary: o?.glossary.suggested || undefined,
  };
  const subs = AI_PARTS.map((id) => ({ id, label: t(`parts.${id}`), count: counts[id] }));
  const go = (next: AiPart, extra: Record<string, string | null> = {}) =>
    q.set({ part: next === "overview" ? null : next, ...extra }, true);

  return (
    <ModerationFrame
      section="ai"
      subs={subs}
      sub={part}
      onSub={(id) => go(partOf(id))}
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={refresh}
          className="h-10 gap-1.5"
          data-testid="ai-refresh"
        >
          <Icon name="refresh" size={14} />
          {t("common.refresh")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4" data-testid={`ai-part-${part}`}>
        {part === "overview" ? (
          <OverviewPart
            overview={o}
            error={overview.error}
            round={round}
            onRetry={overview.reload}
            go={go}
          />
        ) : null}
        {part === "predictions" ? (
          <PredictionsPart
            overview={o}
            round={round}
            onTry={(model, text) => {
              setHandoff({ model, text });
              go("models", { id: model, tab: "try" });
            }}
          />
        ) : null}
        {part === "models" ? (
          <ModelsPart round={round} handoff={handoff} onChanged={refresh} />
        ) : null}
        {part === "watcher" ? <WatcherPart round={round} onChanged={refresh} /> : null}
        {part === "glossary" ? (
          <GlossaryPart overview={o} round={round} onChanged={refresh} />
        ) : null}
        {part === "router" ? <RouterPart round={round} /> : null}
      </div>
    </ModerationFrame>
  );
}
