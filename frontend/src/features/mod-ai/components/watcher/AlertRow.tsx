"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { WatcherAlert } from "../../api";
import { AGE_CLASS, AGE_HOURS, ageTone, alertKindLook, alertValues } from "../../data";
import { When } from "../bits";
import { useKindTitle } from "../names";

/** One finding in the list: severity, kind, what it is about, its age (coloured once it waits). */
export function AlertRow({
  a,
  open,
  focused,
  onOpen,
}: {
  a: WatcherAlert;
  open: boolean;
  focused: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("modAi.watcher");
  const kindTitle = useKindTitle();
  const [now] = useState(() => Date.now());
  const look = alertKindLook(a.kind);
  const v = alertValues(a);
  const done = !!a.resolved_at;
  const tone = done ? "fresh" : ageTone(a.created_at, now);
  return (
    <li id={`ai-alert-${a.id}`}>
      <button
        type="button"
        aria-current={open ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "flex w-full items-start gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
          open ? "bg-panel2" : "hover:bg-panel2/60",
          done && !open && "opacity-70",
          focused &&
            !open &&
            "shadow-[inset_3px_0_0_var(--tint)] rtl:shadow-[inset_-3px_0_0_var(--tint)]",
        )}
        data-testid="ai-alert-row"
        data-kind={a.kind}
      >
        <span
          aria-hidden
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-full border-2 border-line2",
            a.severity === "attention" ? "text-red-text" : "text-muted",
          )}
        >
          <Icon name={look?.icon ?? "alert"} size={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <strong className="truncate text-[13.5px]">{kindTitle(a.kind)}</strong>
            <span className="flex-1" />
            <When at={a.created_at} className={AGE_CLASS[tone]} />
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] text-muted">
            {v.target !== "—"
              ? v.target
              : v.waiting
                ? t("waitingShort", { n: v.waiting })
                : v.jobs
                  ? t("jobsShort", { n: v.jobs })
                  : v.accounts
                    ? t("accountsShort", { n: v.accounts })
                    : (a.subject_type ?? "—")}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Chip variant={a.severity === "attention" ? "accent" : "neutral"}>
              {a.severity === "attention" ? t("severity.attention") : t("severity.info")}
            </Chip>
            {done ? (
              <Chip variant="green">{a.auto_resolved ? t("auto") : t("done")}</Chip>
            ) : tone !== "fresh" ? (
              <span className={cn("text-[11px] font-semibold", AGE_CLASS[tone])}>
                {t("ageOver", { h: AGE_HOURS[tone] })}
              </span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}
