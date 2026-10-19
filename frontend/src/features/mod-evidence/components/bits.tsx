"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Kbd, Mono, toast } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { ageLevel, keyLabel, keyOf, shortId, type ShortcutAction } from "../data";

export function Eyebrow({
  children,
  dot = true,
  className,
  id,
}: {
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {dot ? <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" /> : null}
      <h3 id={id} className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {children}
      </h3>
      <span aria-hidden className="h-px flex-1 bg-line2" />
    </div>
  );
}

export function CopyId({ id, className }: { id: string; className?: string }) {
  const t = useTranslations("modEvidence.common");
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <span className="text-[11.5px] whitespace-nowrap text-muted" title={id}>
        {t("ref")} <Mono>{shortId(id)}</Mono>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void navigator.clipboard?.writeText(id).then(
            () => toast.success(t("copied"), { description: id }),
            () => toast.error(t("copyFailed")),
          );
        }}
        aria-label={t("copyId", { id })}
        title={t("copyId", { id })}
        className="inline-grid size-6 place-items-center rounded-tag border-0 bg-transparent text-faint hover:bg-panel2 hover:text-text"
        data-testid="copy-id"
      >
        <Copy size={12} aria-hidden />
      </button>
    </span>
  );
}

export function Since({ at, aged = false }: { at: string | null | undefined; aged?: boolean }) {
  const format = useFormatter();
  const t = useTranslations("modEvidence.common");
  const [now] = useState(() => Date.now());
  if (!at) return <span className="font-mono text-[11px] text-faint">—</span>;
  const d = new Date(at);
  const late = aged && ageLevel(at, now) === "late";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {late ? (
        <span
          className="font-mono text-[10px] font-bold tracking-[0.06em] text-red-text uppercase"
          data-testid="evidence-late"
        >
          {t("late")}
        </span>
      ) : null}
      <time
        dateTime={at}
        title={format.dateTime(d, { dateStyle: "medium", timeStyle: "short" })}
        className="font-mono text-[11px] text-muted"
      >
        {format.relativeTime(d, now)}
      </time>
    </span>
  );
}

const DOT = {
  idle: "bg-faint",
  todo: "bg-warn-text",
  done: "bg-green",
} as const;
export type DotTone = keyof typeof DOT;

export function StatusChip({
  tone = "idle",
  children,
  className,
  ...props
}: React.ComponentProps<"span"> & { tone?: DotTone }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-xs border border-line-hi bg-transparent px-2 text-[11px] leading-none font-bold whitespace-nowrap text-text",
        className,
      )}
      {...props}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} />
      {children}
    </span>
  );
}

export function useSize() {
  const format = useFormatter();
  return (bytes: number) =>
    bytes >= 1_000_000
      ? format.number(bytes / 1_000_000, {
          style: "unit",
          unit: "megabyte",
          maximumFractionDigits: 1,
        })
      : format.number(bytes / 1_000, {
          style: "unit",
          unit: "kilobyte",
          maximumFractionDigits: 1,
        });
}

export function KeyHint({ action, className }: { action: ShortcutAction; className?: string }) {
  return <Kbd className={cn("px-1 py-0 text-[10px]", className)}>{keyLabel(keyOf(action))}</Kbd>;
}

export function Out({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className={cn("font-semibold text-text underline-offset-2 hover:underline", className)}
    >
      {children}
    </a>
  );
}

export function Refused({ text }: { text: string }) {
  return (
    <p
      className="m-0 rounded-lg border border-line bg-panel2 px-3 py-2 text-[13px] text-muted"
      role="status"
      data-testid="evidence-refused"
    >
      {text}
    </p>
  );
}
