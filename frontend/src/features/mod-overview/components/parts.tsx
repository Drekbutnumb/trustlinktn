"use client";

import { useLocale, useTranslations } from "next-intl";
import { createContext, useContext } from "react";

import { CornerBrackets } from "@/components/brand";
import { Button, Icon, type IconName, Kbd, Mono, toast } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import type { ApiError } from "@/lib/api";
import { isTransient } from "@/lib/load";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import {
  AGE_TONE,
  ageHours,
  ageLevel,
  ageParts,
  known,
  type Line,
  shortId,
  textIn,
  type WaitingItem,
  WATCHER_KINDS,
} from "../data";

export function RedPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-[6px] font-mono text-[10.5px] font-bold whitespace-nowrap text-on-red">
      {children}
    </span>
  );
}

export function EmptyCase({
  icon,
  title,
  text,
  action,
  keys,
  testId,
  className,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void; testId?: string } | null;
  keys?: readonly { keys: readonly string[]; label: string }[];
  testId?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex min-h-[320px] flex-col items-center justify-center gap-4 rounded-xl border border-line bg-panel p-8 text-center",
        className,
      )}
      data-testid={testId}
    >
      <CornerBrackets state="locked" />
      <span className="grid size-12 place-items-center rounded-tile bg-panel2 text-muted">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <p className="m-0 font-display text-[24px] font-bold tracking-[-0.01em]">{title}</p>
        {text ? (
          <p className="m-0 mt-1 max-w-[440px] text-[13.5px] leading-normal text-muted">{text}</p>
        ) : null}
      </div>
      {action ? (
        <Button onClick={action.onClick} data-testid={action.testId}>
          {action.label}
          <Kbd className="border-on-red/50 text-on-red">↵</Kbd>
        </Button>
      ) : null}
      {keys?.length ? (
        <ul className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted">
          {keys.map((k) => (
            <li key={k.label} className="inline-flex items-center gap-1.5">
              {k.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
              {k.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function SectionHead({
  id,
  label,
  count,
  color,
  children,
}: {
  id?: string;
  label: string;
  count?: React.ReactNode;
  color?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="size-[7px] shrink-0 rounded-full"
        style={{ background: color ?? "var(--tint)" }}
      />
      <h2 id={id} className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {label}
      </h2>
      {count != null ? (
        <span className="font-mono text-[10.5px] font-bold text-text">{count}</span>
      ) : null}
      <span className="h-px flex-1 bg-line2" aria-hidden />
      {children}
    </div>
  );
}

export function AgeChip({
  at,
  now,
  warnH,
  lateH,
  neutral = false,
}: {
  at: string;
  now: number;
  warnH: number;
  lateH: number;
  neutral?: boolean;
}) {
  const t = useTranslations("modOverview.age");
  const format = useFormatter();
  if (!at) return null;
  const hours = ageHours(at, now);
  const level = neutral ? "fresh" : ageLevel(hours, { warnH, lateH });
  const { unit, n } = ageParts(hours);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-bold whitespace-nowrap",
        AGE_TONE[level],
      )}
      title={format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
      data-age={level}
    >
      <Icon name="clock" size={12} />
      <span className="sr-only">{t("since")} </span>
      {t(unit, { n })}
    </span>
  );
}

export function CopyId({ id, className }: { id: string; className?: string }) {
  const t = useTranslations("modOverview");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(t("copied"), { description: id });
    } catch {
      toast.error(t("copyFailed"));
    }
  };
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <Mono className="text-[11px] text-faint" title={id}>
        #{shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={t("copyId", { id: shortId(id) })}
        className="grid size-5 place-items-center rounded-xs border-0 bg-transparent text-faint hover:bg-panel2 hover:text-text"
        data-testid="copy-id"
      >
        <Icon name="copy" size={11} />
      </button>
    </span>
  );
}

export const RetryContext = createContext<(() => void) | null>(null);

export function ErrorLine({ error, className }: { error: ApiError; className?: string }) {
  const t = useTranslations("modOverview");
  const errors = useTranslations("errors.codes");
  const actions = useTranslations("common.actions");
  const retry = useContext(RetryContext);
  const text =
    error.status === 403
      ? t("restricted")
      : errors.has(error.code as never)
        ? errors(error.code as never)
        : t("failed");
  return (
    <p
      className={cn("m-0 flex items-center gap-1.5 text-[12.5px] text-muted", className)}
      role={error.status === 403 ? undefined : "alert"}
      data-testid={error.status === 403 ? "restricted" : "load-error"}
    >
      <Icon name={error.status === 403 ? "padlock" : "alert"} size={13} />
      {text}
      {retry && isTransient(error) ? (
        <Button size="sm" variant="outline" className="ms-1" onClick={retry}>
          {actions("retry")}
        </Button>
      ) : null}
    </p>
  );
}

export function useItemTitle(): (item: WaitingItem) => string {
  const locale = useLocale();
  const words = useLookupWords();
  const tiers = useTranslations("tiers");
  const t = useTranslations("modOverview");
  return (item) => {
    const raw = textIn(item.title, locale);
    if (item.titleKind === "evidence") return words.kind(raw) ?? raw.replace(/_/g, " ");
    if (item.titleKind === "tier")
      return tiers.has(`${raw}.label` as never) ? tiers(`${raw}.label` as "resolved.label") : raw;
    if (item.titleKind === "watcher")
      return known(WATCHER_KINDS, raw) ? t(`watcherKinds.${raw}`) : raw.replace(/_/g, " ");
    return raw;
  };
}

export function LineText({ line }: { line: Line | null | undefined }) {
  const t = useTranslations("modOverview.sub");
  const locale = useLocale();
  if (line == null) return null;
  if (typeof line === "string" || !("msg" in line)) return <>{textIn(line, locale)}</>;
  return <>{t(line.msg, line.values as never)}</>;
}

export function ItemLinks({ item }: { item: WaitingItem }) {
  const t = useTranslations("modOverview.links");
  if (!item.links?.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {item.links.map((l) =>
        l.external ? (
          <a
            key={l.key + l.href}
            href={l.href}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted no-underline hover:text-text"
          >
            {t(l.key)} <Icon name="share" size={11} />
          </a>
        ) : (
          <LinkTo key={l.key + l.href} href={l.href}>
            {t(l.key)}
          </LinkTo>
        ),
      )}
    </span>
  );
}

function LinkTo({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-[12px] font-semibold text-muted no-underline hover:text-text">
      {children} ›
    </Link>
  );
}
