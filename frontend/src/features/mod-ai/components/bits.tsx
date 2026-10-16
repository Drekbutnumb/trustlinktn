"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Icon, Kbd, Mono, toast } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { AI_ERROR_CODES, isForbidden, SHORTCUTS, shortId, type AiPart } from "../data";

/** The small section title of the app (dot, mono uppercase words, a hairline to the end). */
export function Kicker({
  children,
  id,
  trailing,
  className,
}: {
  children: ReactNode;
  id?: string;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <h3 id={id} className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {children}
      </h3>
      <span className="h-px flex-1 bg-line2" aria-hidden />
      {trailing}
    </div>
  );
}

/** A filter chip with its count (the inbox's pills). */
export function FilterChip({
  active,
  onClick,
  children,
  count,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number | string | null;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold whitespace-nowrap",
        active
          ? "border-text bg-text text-bg"
          : "border-line bg-transparent text-text hover:border-line-hi",
      )}
      data-testid={testId}
    >
      {children}
      {count != null && count !== "" ? (
        <span className="font-mono text-[11px] font-medium opacity-75">{count}</span>
      ) : null}
    </button>
  );
}

/** A share (0..1) as a bar and a percentage: the AI's confidence, a metric, a share of calls. */
export function Meter({
  value,
  color = "var(--text)",
  wide,
  testId,
}: {
  value: number | null | undefined;
  color?: string;
  wide?: boolean;
  testId?: string;
}) {
  const format = useFormatter();
  if (value == null) return <span className="font-mono text-[12px] text-faint">—</span>;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="inline-flex items-center gap-2" data-testid={testId}>
      <span
        aria-hidden
        className={cn(
          "relative h-1.5 overflow-hidden rounded-bar bg-line2",
          wide ? "w-28" : "w-14",
        )}
      >
        <span
          className="absolute inset-y-0 start-0 rounded-bar"
          style={{ width: `${Math.round(v * 100)}%`, background: color }}
        />
      </span>
      <Mono className="text-[12px] font-semibold text-text">
        {format.number(v, { style: "percent", maximumFractionDigits: 1 })}
      </Mono>
    </span>
  );
}

/** "il y a 3 h", with the full date on hover. */
export function When({ at, className }: { at: string | null | undefined; className?: string }) {
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  if (!at) return <span className="text-faint">—</span>;
  const d = new Date(at);
  return (
    <time
      dateTime={at}
      title={format.dateTime(d, { dateStyle: "medium", timeStyle: "short" })}
      className={cn("font-mono text-[11px] whitespace-nowrap", className ?? "text-faint")}
    >
      {format.relativeTime(d, now)}
    </time>
  );
}

/** A full date and time (decisions, trainings). */
export function DateTime({ at }: { at: string | null | undefined }) {
  const format = useFormatter();
  if (!at) return <span className="text-faint">—</span>;
  return (
    <Mono className="text-[12.5px]">
      {format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
    </Mono>
  );
}

/** An id: short in mono, the full one copied. */
export function CopyId({ id, testId }: { id: string; testId?: string }) {
  const t = useTranslations("modAi.common");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(t("copied"), { description: id });
    } catch {
      toast.error(t("copyFailed"));
    }
  };
  return (
    <span className="inline-flex items-center gap-1" data-testid={testId}>
      {/* the short reference only; the whole id is one click away (copy) or on hover */}
      <Mono className="text-[12px] text-muted" title={id}>
        {shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={t("copyId")}
        className="grid size-6 place-items-center rounded-sm border-0 bg-transparent text-faint hover:bg-panel2 hover:text-text"
      >
        <Icon name="copy" size={12} />
      </button>
    </span>
  );
}

/** The keys of a part, as small hints. */
export function KeysLegend({ part }: { part: AiPart }) {
  const t = useTranslations("modAi.keys");
  const keys = SHORTCUTS[part];
  if (!keys.length) return null;
  return (
    <p
      className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-faint max-[900px]:hidden"
      data-testid="ai-keys"
    >
      {keys.map((k) => (
        <span key={k.key} className="inline-flex items-center gap-1">
          <Kbd>{k.label}</Kbd>
          {t(k.action)}
        </span>
      ))}
    </p>
  );
}

/** The words of an error: one line for a refusal (403), the app's words for a known code. */
export function useErrorText() {
  const t = useTranslations("modAi.common");
  const own = useTranslations("modAi.common.apiCodes");
  const codes = useTranslations("errors.codes");
  return (e: unknown): string => {
    if (isForbidden(e)) return t("adminOnly");
    if (e instanceof ApiError) {
      if (codes.has(e.code as never)) return codes(e.code as never);
      if (e.isNetworkError) return t("network");
      if ((AI_ERROR_CODES as readonly string[]).includes(e.code)) {
        const key = e.code as (typeof AI_ERROR_CODES)[number];
        return own(key);
      }
    }
    return t("failed");
  };
}

/** An error in place of a part (the API's envelope, a 403 as one line). */
export function ErrorLine({
  error,
  onRetry,
  testId = "ai-error",
}: {
  error: unknown;
  onRetry?: () => void;
  testId?: string;
}) {
  const t = useTranslations("modAi.common");
  const text = useErrorText();
  const forbidden = isForbidden(error);
  return (
    <p
      role={forbidden ? "status" : "alert"}
      className={cn(
        "m-0 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-[13px]",
        forbidden ? "border-line text-muted" : "border-red-line bg-red-bg text-red-text",
      )}
      data-testid={forbidden ? "ai-forbidden" : testId}
    >
      <Icon name={forbidden ? "padlock" : "alert"} size={14} />
      <span className="min-w-0 flex-1">{text(error)}</span>
      {onRetry && !forbidden ? (
        <button
          type="button"
          onClick={onRetry}
          className="h-7 rounded-md border border-line bg-transparent px-2.5 text-[12px] font-bold text-text"
        >
          {t("retry")}
        </button>
      ) : null}
    </p>
  );
}

/** A row of numbers (the dashboard's tiles). */
export function Tiles({
  items,
  testId,
}: {
  items: readonly { k: string; label: ReactNode; value: ReactNode; sub?: ReactNode }[];
  testId?: string;
}) {
  return (
    <dl
      className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2"
      data-testid={testId}
    >
      {items.map((x) => (
        <div key={x.k} className="border-e border-line2 px-4 py-3.5 last:border-e-0">
          <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {x.label}
          </dt>
          <dd className="m-0 mt-1 font-display text-[26px] font-bold" data-testid={`tile-${x.k}`}>
            {x.value}
          </dd>
          {x.sub ? (
            <dd className="m-0 mt-0.5 text-[12px] leading-snug text-muted">{x.sub}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** A card of the app (rounded panel). */
export function Panel({
  children,
  className,
  testId,
  labelledBy,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
  labelledBy?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={cn("rounded-xl border border-line bg-panel p-4", className)}
      data-testid={testId}
    >
      {children}
    </section>
  );
}
