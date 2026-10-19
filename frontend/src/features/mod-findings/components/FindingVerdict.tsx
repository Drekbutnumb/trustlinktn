"use client";

import { useTranslations } from "next-intl";

import { Icon, toast } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import type { FindingRef } from "../api";
import type { Pressed } from "../data";
import { judge, useFindingVerdict } from "../store";

const BUTTONS = [
  { verdict: "right", icon: "check", on: "border-line-hi bg-green-bg text-green" },
  { verdict: "wrong", icon: "close", on: "border-line-hi bg-warn-bg text-warn-text" },
] as const;

export function FindingVerdict({
  claimId,
  finding,
  className,
}: {
  claimId: string;
  finding: FindingRef;
  className?: string;
}) {
  const t = useTranslations("modFindings");
  const { verdict, busy, ready, absent } = useFindingVerdict(claimId, finding);

  const press = (pressed: Pressed) => {
    judge(claimId, finding, pressed).catch((e: unknown) => {
      const code = e instanceof ApiError ? e.code : null;
      toast.error(
        code === "finding_not_found"
          ? t("errors.gone")
          : code === "forbidden" || code === "conflict_of_interest"
            ? t("errors.forbidden")
            : t("errors.failed"),
      );
    });
  };

  if (absent) return null;

  return (
    <span
      role="group"
      aria-label={t("group")}
      className={cn("inline-flex shrink-0 items-center gap-1 align-middle", className)}
      data-testid="finding-verdict"
      data-verdict={verdict ?? "none"}
    >
      {BUTTONS.map((b) => {
        const on = verdict === b.verdict;
        return (
          <button
            key={b.verdict}
            type="button"
            aria-pressed={on}
            disabled={busy || !ready}
            title={t(`${b.verdict}Title`)}
            onClick={() => press(b.verdict)}
            data-testid={`finding-verdict-${b.verdict}`}
            className={cn(
              "inline-flex h-[22px] items-center gap-1 rounded-full border px-2 font-mono text-[10.5px] font-bold transition-colors duration-150 disabled:opacity-60 motion-reduce:transition-none",
              on ? b.on : "border-line2 bg-transparent text-muted hover:bg-panel2 hover:text-text",
            )}
          >
            <Icon name={b.icon} size={10} />
            {t(b.verdict)}
          </button>
        );
      })}
    </span>
  );
}
