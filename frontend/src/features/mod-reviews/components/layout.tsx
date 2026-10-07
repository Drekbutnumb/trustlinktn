"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button, Chip, EmptyState, Icon, type IconName } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { DecisionId, Part } from "../data";
import { Age } from "./bits";

/**
 * The split view of a queue, as on Messages: the list on the start side, the opened case on the
 * other; on a phone the list, then the case with a way back.
 */
export function Split({
  list,
  view,
  hasSelection,
  testId,
}: {
  list: ReactNode;
  view: ReactNode;
  hasSelection: boolean;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        "grid overflow-hidden rounded-xl border border-line-hi bg-panel shadow-lg",
        "h-[calc(100dvh-150px)] min-h-[600px] grid-cols-[minmax(0,392px)_minmax(0,1fr)]",
        "max-[960px]:h-auto max-[960px]:min-h-0 max-[960px]:grid-cols-1",
      )}
      data-has-selection={hasSelection ? "true" : "false"}
      data-testid={testId}
    >
      <section
        className={cn(
          "flex min-h-0 flex-col border-e border-line2",
          hasSelection && "max-[960px]:hidden",
        )}
      >
        {list}
      </section>
      <section
        className={cn(
          "relative flex min-h-0 min-w-0 flex-col",
          !hasSelection && "max-[960px]:hidden",
        )}
      >
        {view}
      </section>
    </div>
  );
}

/** One fact of the line above a queue. */
export interface QueueFact {
  icon: IconName;
  label: string;
  value: ReactNode;
  tone?: "warn" | "red" | "green";
  testId?: string;
}

/** The facts of a queue in one line: what waits, the oldest, what is late, what was decided here. */
export function QueueFacts({ facts }: { facts: QueueFact[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="queue-facts">
      {facts.map((f) => (
        <li
          key={f.label}
          className="inline-flex h-9 items-center gap-2 rounded-tile border border-line bg-panel px-3 text-[12.5px]"
          data-testid={f.testId}
        >
          <Icon
            name={f.icon}
            size={14}
            className={
              f.tone === "warn"
                ? "text-warn-text"
                : f.tone === "red"
                  ? "text-red-text"
                  : f.tone === "green"
                    ? "text-green"
                    : "text-muted"
            }
          />
          <span className="text-muted">{f.label}</span>
          <strong className="font-mono text-[12.5px]">{f.value}</strong>
        </li>
      ))}
    </ul>
  );
}

/** A decision taken on this page (kept while the page is open; the API keeps the audit). */
export interface LogEntry {
  key: string;
  part: Part;
  decision: DecisionId;
  label: string;
  reason: string | null;
  at: string;
  href?: string | null;
  external?: boolean;
}

/** "Décidé ici": the decisions of this visit, newest first, with their reason. */
export function SessionLog({ entries, now }: { entries: LogEntry[]; now: number }) {
  const t = useTranslations("modReviews");
  const format = useFormatter();
  if (entries.length === 0) return null;
  return (
    <details className="group border-t border-line2" data-testid="session-log">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-[12.5px] font-bold text-text [&::-webkit-details-marker]:hidden">
        <Icon name="list" size={14} className="text-muted" />
        {t("log.title")}
        <span className="font-mono text-[11px] text-muted">{entries.length}</span>
        <span className="flex-1" />
        <Icon
          name="chevronDown"
          size={14}
          className="text-muted group-open:rotate-180 motion-safe:transition-transform"
        />
      </summary>
      <ul
        className="m-0 flex max-h-[220px] list-none flex-col overflow-y-auto p-0 px-3.5 pb-3"
        data-lenis-prevent=""
      >
        {entries.map((e) => (
          <li key={`${e.key}-${e.at}`} className="flex flex-col gap-0.5 border-t border-line2 py-2">
            <span className="flex items-center gap-2">
              <Chip
                variant={e.decision === "show" || e.decision === "publish" ? "green" : "neutral"}
              >
                {t(`log.${e.decision}` as "log.show")}
              </Chip>
              {e.href ? (
                e.external ? (
                  <a
                    href={e.href}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 truncate text-[12.5px] font-bold text-text"
                  >
                    {e.label}
                  </a>
                ) : (
                  <Link
                    href={e.href}
                    className="min-w-0 truncate text-[12.5px] font-bold text-text"
                  >
                    {e.label}
                  </Link>
                )
              ) : (
                <span className="min-w-0 truncate text-[12.5px] font-bold">{e.label}</span>
              )}
              <span className="flex-1" />
              <time
                dateTime={e.at}
                className="font-mono text-[10.5px] text-faint"
                title={format.dateTime(new Date(e.at), { timeStyle: "medium" })}
              >
                {format.relativeTime(new Date(e.at), Math.max(now, new Date(e.at).getTime()))}
              </time>
            </span>
            {e.reason ? (
              <span className="line-clamp-2 text-[12px] text-muted">« {e.reason} »</span>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The opened case's head: a back link on a phone, the kicker, the title, chips, links. */
export function CaseHead({
  kicker,
  title,
  chips,
  links,
  onBack,
}: {
  kicker: ReactNode;
  title: ReactNode;
  chips?: ReactNode;
  links?: ReactNode;
  onBack: () => void;
}) {
  const t = useTranslations("modReviews");
  return (
    <header className="flex flex-col gap-2 border-b border-line2 bg-input px-5 py-3.5">
      <button
        type="button"
        onClick={onBack}
        className="hidden h-7 w-fit items-center gap-1 rounded-md border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted max-[960px]:inline-flex"
        data-testid="case-back"
      >
        <Icon name="arrowLeft" size={14} className="rtl:-scale-x-100" /> {t("back")}
      </button>
      <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-(--tint) uppercase">
        {kicker}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="m-0 min-w-0 font-display text-[20px] leading-tight font-bold tracking-[-0.02em]">
          {title}
        </h2>
        {chips}
      </div>
      {links ? <div className="flex flex-wrap items-center gap-x-4 gap-y-1">{links}</div> : null}
    </header>
  );
}

/** A link of the case head (internal route or another site). */
export function HeadLink({
  href,
  children,
  external,
  icon,
  testId,
}: {
  href: string;
  children: ReactNode;
  external?: boolean;
  icon: IconName;
  testId?: string;
}) {
  const cls =
    "inline-flex h-7 items-center gap-1.5 text-[12.5px] font-bold text-muted no-underline hover:text-text";
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls} data-testid={testId}>
      <Icon name={icon} size={13} /> {children} ↗
    </a>
  ) : (
    <Link href={href} className={cls} data-testid={testId}>
      <Icon name={icon} size={13} /> {children}
    </Link>
  );
}

/** The sticky bar of decisions at the bottom of the case. */
export function ActionBar({ children, note }: { children: ReactNode; note: ReactNode }) {
  return (
    <div
      className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-line-hi bg-panel/95 px-5 py-3 backdrop-blur-[14px]"
      data-testid="action-bar"
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[11.5px] text-muted">
        <Icon name="lock" size={12} /> {note}
      </span>
      {children}
    </div>
  );
}

/** "Il y a" with the age colour, for the facts line. */
export function OldestFact({ at, now }: { at: string; now: number }) {
  return <Age at={at} now={now} className="text-[12.5px]" />;
}

/** The case when the id in the address no longer waits (decided by someone, or a wrong link). */
export function GoneCase({
  onFirst,
  onBack,
}: {
  onFirst: (() => void) | null;
  onBack: () => void;
}) {
  const t = useTranslations("modReviews");
  return (
    <div className="flex flex-1 flex-col gap-3 p-5">
      <button
        type="button"
        onClick={onBack}
        className="hidden h-7 w-fit items-center gap-1 border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted max-[960px]:inline-flex"
      >
        <Icon name="arrowLeft" size={14} className="rtl:-scale-x-100" /> {t("back")}
      </button>
      <EmptyState
        icon={<Icon name="check" size={18} />}
        title={t("gone.title")}
        text={t("gone.text")}
        action={
          onFirst ? (
            <Button variant="outline" size="sm" onClick={onFirst}>
              {t("gone.first")}
            </Button>
          ) : undefined
        }
        data-testid="case-gone"
      />
    </div>
  );
}

/** Nothing opened yet (desktop with an empty queue). */
export function NoCase({ text }: { text: string }) {
  return (
    <div className="grid flex-1 place-items-center p-8 text-center text-[13px] text-muted">
      <span className="inline-flex flex-col items-center gap-2">
        <Icon name="check" size={20} className="text-green" />
        {text}
      </span>
    </div>
  );
}
