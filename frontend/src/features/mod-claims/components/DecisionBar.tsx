"use client";

import { useTranslations } from "next-intl";

import { Button, Icon, Kbd, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ClaimCase } from "../api";
import { decisionsFor, targetNounOf, type DecisionDef, type DecisionId } from "../data";

/**
 * The decisions, always in reach at the bottom of the case, in one row: only those the API
 * accepts for this claim now (data.ts `DECISIONS`), each with its key. Approving needs the
 * moderator's confirmation that the reported number / store appears in the evidence (hard rule):
 * the box sits right before "Approuver", which stays disabled until it is ticked (pre-ticked
 * when the automatic check read the target; the window asks again). The main decision is written
 * out; the others are compact buttons with their icon and their key in a box (the words in the
 * tooltip), written out too when there is no main decision.
 */
export function DecisionBar({
  c,
  aiBusy,
  onDecide,
  targetOk,
  onTargetOk,
  targetRef,
}: {
  c: ClaimCase;
  aiBusy: boolean;
  onDecide: (id: DecisionId) => void;
  targetOk: boolean;
  onTargetOk: (ok: boolean) => void;
  targetRef: React.Ref<HTMLInputElement>;
}) {
  const t = useTranslations("modClaims");
  const list = decisionsFor(c.claim);
  const primary = list.filter((d) => d.tone === "primary");
  const main = list.filter((d) => d.leavesQueue && d.tone !== "primary");
  const tools = list.filter((d) => !d.leavesQueue);
  const canApprove = list.some((d) => d.id === "approve");
  const label = (id: DecisionId) => t(`decisions.${id}.label` as "decisions.approve.label");
  const hint = (id: DecisionId) => t(`decisions.${id}.hint` as "decisions.approve.hint");
  const compact = (d: DecisionDef) => (
    <Tooltip key={d.id} content={`${label(d.id)} · ${d.key.toUpperCase()}`}>
      <Button
        size="sm"
        variant="outline"
        className="h-9 w-9 flex-col gap-0.5 px-0"
        onClick={() => onDecide(d.id)}
        loading={d.id === "ai_checks" && aiBusy}
        aria-label={label(d.id)}
        aria-keyshortcuts={d.key.toUpperCase()}
        data-testid={`decide-${d.id}`}
      >
        {d.id === "ai_checks" && aiBusy ? null : (
          <>
            <Icon name={d.icon} size={14} />
            <KeyBox>{d.key}</KeyBox>
          </>
        )}
      </Button>
    </Tooltip>
  );
  return (
    <div
      role="toolbar"
      aria-label={t("decisionsAria")}
      className={cn(
        "sticky bottom-[calc(var(--assistant-offset,0px)+12px)] z-20 flex min-h-14 flex-wrap items-center gap-1.5 rounded-xl border border-line-hi bg-pop px-3 py-2.5 shadow-lg backdrop-blur-md",
        // the help button floats at the bottom-right below 1440 px: keep the bar's end clear
        "pe-20 max-md:pe-3 min-[1440px]:pe-3",
      )}
      data-testid="mod-claim-decisions"
    >
      {canApprove ? (
        <label
          className={cn(
            "inline-flex min-h-9 max-w-[10rem] shrink-0 cursor-pointer items-center gap-2 rounded-md border px-2 py-0.5 text-[11px] leading-tight font-semibold",
            targetOk ? "border-line-hi text-text" : "border-dashed border-line-hi text-muted",
          )}
          title={
            c.suggested_target_confirmed
              ? t("dialogs.approve.suggested")
              : t("dialogs.approve.notSuggested")
          }
          data-testid="mod-claim-target-inline"
          data-suggested={c.suggested_target_confirmed ? "true" : "false"}
        >
          <input
            ref={targetRef}
            type="checkbox"
            checked={targetOk}
            onChange={(e) => onTargetOk(e.target.checked)}
            className="size-4 shrink-0 accent-(--text)"
          />
          <span>{t("bar.target", { target: targetNounOf(c) })}</span>
        </label>
      ) : null}
      {primary.map((d) => (
        <Button
          key={d.id}
          size="sm"
          className="h-9"
          onClick={() => onDecide(d.id)}
          disabled={d.id === "approve" && !targetOk}
          data-testid={`decide-${d.id}`}
          title={d.id === "approve" && !targetOk ? t("bar.confirmFirst") : hint(d.id)}
          aria-keyshortcuts={d.key.toUpperCase()}
        >
          <Icon name={d.icon} size={13} />
          {label(d.id)}
          <Kbd className="border-on-red/50 px-1 py-0 text-[10px] text-on-red max-md:hidden">
            {d.key.toUpperCase()}
          </Kbd>
        </Button>
      ))}
      {primary.length
        ? main.map(compact)
        : main.map((d) => (
            <Button
              key={d.id}
              size="sm"
              variant="outline"
              className="h-9"
              onClick={() => onDecide(d.id)}
              data-testid={`decide-${d.id}`}
              title={hint(d.id)}
              aria-keyshortcuts={d.key.toUpperCase()}
            >
              <Icon name={d.icon} size={13} />
              {label(d.id)}
              <Kbd className="px-1 py-0 text-[10px] max-md:hidden">{d.key.toUpperCase()}</Kbd>
            </Button>
          ))}
      {(primary.length || main.length) && tools.length ? (
        <span aria-hidden className="mx-1 h-6 w-px bg-line2" />
      ) : null}
      {tools.map(compact)}
    </div>
  );
}

/** The key of a compact button, in a small box under its icon. */
function KeyBox({ children }: { children: string }) {
  return (
    <span
      aria-hidden
      className="rounded-bar border border-line px-[3px] font-mono text-[9px] leading-[11px] font-medium text-muted uppercase"
    >
      {children}
    </span>
  );
}
