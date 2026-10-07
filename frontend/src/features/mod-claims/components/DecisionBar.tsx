"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Kbd, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ClaimCase } from "../api";
import { decisionsFor, type DecisionId } from "../data";

/**
 * The decisions, always in reach at the bottom of the case: only those the API accepts for this
 * claim now (from data.ts `DECISIONS`), each with its key. The decisions that move the claim on
 * are written out; the tools that keep it here (classify, publish, checks, note) are compact
 * icon buttons with their words in the tooltip, so the bar stays one or two lines high.
 */
export function DecisionBar({
  c,
  aiBusy,
  onDecide,
}: {
  c: ClaimCase;
  aiBusy: boolean;
  onDecide: (id: DecisionId) => void;
}) {
  const t = useTranslations("modClaims");
  const list = decisionsFor(c.claim);
  const main = list.filter((d) => d.leavesQueue);
  const tools = list.filter((d) => !d.leavesQueue);
  const label = (id: DecisionId) => t(`decisions.${id}.label` as "decisions.approve.label");
  const hint = (id: DecisionId) => t(`decisions.${id}.hint` as "decisions.approve.hint");
  return (
    <div
      role="toolbar"
      aria-label={t("decisionsAria")}
      className={cn(
        "sticky bottom-[calc(var(--assistant-offset,0px)+12px)] z-20 flex flex-wrap items-center gap-2 rounded-xl border border-line-hi bg-pop px-3 py-2.5 shadow-lg backdrop-blur-md",
        "pe-20 max-sm:pe-3",
      )}
      data-testid="mod-claim-decisions"
    >
      <span className="me-1 font-mono text-[10px] tracking-[0.12em] text-muted uppercase max-md:hidden">
        {t("decide")}
      </span>
      {main.map((d) => (
        <Button
          key={d.id}
          size="sm"
          variant={d.tone === "primary" ? "primary" : "outline"}
          onClick={() => onDecide(d.id)}
          data-testid={`decide-${d.id}`}
          title={hint(d.id)}
        >
          <Icon name={d.icon} size={13} />
          {label(d.id)}
          <Kbd
            className={cn("max-md:hidden", d.tone === "primary" && "border-on-red/50 text-on-red")}
          >
            {d.key.toUpperCase()}
          </Kbd>
        </Button>
      ))}
      {main.length && tools.length ? (
        <span aria-hidden className="mx-0.5 h-6 w-px bg-line2" />
      ) : null}
      {tools.map((d) => (
        <Tooltip key={d.id} content={`${label(d.id)} · ${d.key.toUpperCase()}`}>
          <Button
            size="sm"
            variant="outline"
            className="w-8 px-0"
            onClick={() => onDecide(d.id)}
            loading={d.id === "ai_checks" && aiBusy}
            aria-label={label(d.id)}
            aria-keyshortcuts={d.key.toUpperCase()}
            data-testid={`decide-${d.id}`}
          >
            {d.id === "ai_checks" && aiBusy ? null : <Icon name={d.icon} size={14} />}
          </Button>
        </Tooltip>
      ))}
    </div>
  );
}
