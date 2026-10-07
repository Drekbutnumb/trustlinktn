"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ClaimCase } from "../api";
import { decisionsFor, type DecisionId } from "../data";

/**
 * The decisions, always in reach at the bottom of the case: only those the API accepts for this
 * claim now (from data.ts `DECISIONS`), each with its key.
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
      {list.map((d) => (
        <Button
          key={d.id}
          size="sm"
          variant={d.tone === "primary" ? "primary" : "outline"}
          onClick={() => onDecide(d.id)}
          loading={d.id === "ai_checks" && aiBusy}
          data-testid={`decide-${d.id}`}
          title={t(`decisions.${d.id}.hint` as "decisions.approve.hint")}
        >
          {d.id === "ai_checks" && aiBusy ? null : <Icon name={d.icon} size={13} />}
          {t(`decisions.${d.id}.label` as "decisions.approve.label")}
          <Kbd
            className={cn("max-md:hidden", d.tone === "primary" && "border-on-red/50 text-on-red")}
          >
            {d.key.toUpperCase()}
          </Kbd>
        </Button>
      ))}
    </div>
  );
}
