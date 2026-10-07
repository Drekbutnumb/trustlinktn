"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { CaseFacts, DecisionDef } from "../data";

/**
 * The case's decisions, sticky at the bottom while the case scrolls (above the phone's tab bar):
 * one button per decision open on this case, each with its key. Nothing to decide says why.
 */
export function DecisionBar({
  facts,
  defs,
  onPick,
}: {
  facts: CaseFacts | null;
  defs: readonly DecisionDef[];
  onPick: (def: DecisionDef) => void;
}) {
  const t = useTranslations("modMarket");
  const why = !facts
    ? null
    : !facts.canDecide
      ? t("bar.own")
      : defs.length === 0
        ? t("bar.nothing")
        : null;
  return (
    <div
      className="sticky bottom-0 z-10 -mx-px flex flex-wrap items-center gap-2 rounded-xl border border-line-hi bg-panel px-4 py-3 shadow-lg tl-glass max-[640px]:bottom-16"
      role="toolbar"
      aria-label={t("bar.aria")}
      data-testid="decision-bar"
    >
      {defs.map((d) => (
        <Button
          key={d.id}
          type="button"
          size="sm"
          variant={d.variant}
          onClick={() => onPick(d)}
          aria-keyshortcuts={d.key.toUpperCase()}
          data-testid={`decide-${d.id}`}
        >
          <Icon name={d.icon} size={14} />
          {t(`decisions.${d.id}.label`)}
          <Kbd
            className={cn(
              "ms-1 px-1 py-0 text-[10px]",
              d.variant === "primary" && "border-current text-current",
            )}
          >
            {d.key.toUpperCase()}
          </Kbd>
        </Button>
      ))}
      {why ? <p className="m-0 text-[13px] text-muted">{why}</p> : null}
      <span className="flex-1" />
      <span className="hidden items-center gap-1 text-[12px] text-muted min-[1600px]:inline-flex">
        <Kbd>J</Kbd>
        <Kbd>K</Kbd>
        {t("bar.move")}
        <span className="mx-1">·</span>
        <Kbd>?</Kbd>
        {t("bar.keys")}
      </span>
    </div>
  );
}
