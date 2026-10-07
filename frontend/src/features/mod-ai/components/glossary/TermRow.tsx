"use client";

import { useTranslations } from "next-intl";

import { Button, Chip, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { AiTerm } from "../../api";
import { useCategoryName } from "../names";

/** One word: as people write it → the canonical word, its meaning, category and state. */
export function TermRow({
  x,
  open,
  focused,
  onOpen,
  onConfirm,
  confirming,
}: {
  x: AiTerm;
  open: boolean;
  focused: boolean;
  onOpen: () => void;
  onConfirm: () => void;
  confirming: boolean;
}) {
  const t = useTranslations("modAi.glossary");
  const categoryName = useCategoryName();
  return (
    <li
      id={`ai-term-${x.term}`}
      className={cn(
        "flex items-start gap-2 border-b border-line2 px-3.5 py-2.5",
        open ? "bg-panel2" : "hover:bg-panel2/60",
        focused &&
          !open &&
          "shadow-[inset_3px_0_0_var(--tint)] rtl:shadow-[inset_-3px_0_0_var(--tint)]",
      )}
      data-testid="ai-term-row"
      data-active={x.active ? "true" : "false"}
    >
      <button
        type="button"
        aria-current={open ? "true" : undefined}
        onClick={onOpen}
        className="flex min-w-0 flex-1 flex-col gap-0.5 border-0 bg-transparent p-0 text-start text-text"
      >
        <span className="flex flex-wrap items-baseline gap-x-1.5">
          <Mono className="text-[13.5px] font-bold">{x.term}</Mono>
          <span aria-hidden className="inline-block text-faint rtl:-scale-x-100">
            →
          </span>
          <Mono className="text-[13px] text-text">{x.normalized}</Mono>
        </span>
        {x.meaning ? <span className="truncate text-[12px] text-muted">{x.meaning}</span> : null}
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <Chip variant="neutral">{categoryName(x.category)}</Chip>
          {!x.active ? <Chip variant="warn">{t("suggestion")}</Chip> : null}
          {x.added_by ? <Chip variant="strong">{t("byStaff")}</Chip> : null}
        </span>
      </button>
      {!x.active ? (
        <Button
          size="sm"
          variant="secondary"
          loading={confirming}
          onClick={onConfirm}
          className="h-7 shrink-0 px-2 text-[11.5px]"
          data-testid="ai-term-confirm"
        >
          {t("confirm")}
        </Button>
      ) : null}
    </li>
  );
}
