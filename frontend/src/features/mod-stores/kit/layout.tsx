"use client";

import { Icon, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";

import { ROW_ATTR } from "./hooks";

/**
 * The queue's layout: on a desktop the list on the start side and the opened case beside it; on a
 * phone the list, then the case with a way back (`open` says which one shows).
 */
export function SplitView({
  list,
  detail,
  open,
  testId,
}: {
  list: React.ReactNode;
  detail: React.ReactNode;
  /** A case is opened by the URL (on a phone the list hides). */
  open: boolean;
  testId?: string;
}) {
  return (
    <div
      className="grid grid-cols-[340px_minmax(0,1fr)] items-start gap-4 max-[1100px]:grid-cols-[290px_minmax(0,1fr)] max-[900px]:grid-cols-1"
      data-testid={testId}
      data-open={open ? "true" : "false"}
    >
      <section
        className={cn(
          "sticky top-4 flex max-h-[calc(100dvh-32px)] min-h-[420px] flex-col overflow-clip rounded-xl border border-line-hi bg-panel shadow-md max-[900px]:static max-[900px]:max-h-none max-[900px]:min-h-0",
          open && "max-[900px]:hidden",
        )}
      >
        {list}
      </section>
      <div className={cn("min-w-0", !open && "max-[900px]:hidden")}>{detail}</div>
    </div>
  );
}

/** The head of the list column: filters, search, what the list holds. */
export function ListHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 border-b border-line2 px-3.5 pt-3.5 pb-3">{children}</div>
  );
}

/** The scrolling body of the list column. */
export function ListBody({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <ul
      className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0"
      aria-label={label}
      data-testid="queue-list"
    >
      {children}
    </ul>
  );
}

/** One row of a queue: a real button, focusable by J / K, marked when it is the open case. */
export function QueueRow({
  id,
  open,
  onOpen,
  children,
  edge,
  muted,
}: {
  id: string;
  open: boolean;
  onOpen: (id: string) => void;
  children: React.ReactNode;
  /** The colour of the start edge (a token var), e.g. the kind of the item. */
  edge?: string;
  muted?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        {...{ [ROW_ATTR]: id }}
        aria-current={open ? "true" : undefined}
        onClick={() => onOpen(id)}
        className={cn(
          "relative flex w-full items-start gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red",
          open ? "bg-panel2" : "hover:bg-panel2/60",
          muted && !open && "opacity-70",
        )}
        style={edge ? ({ "--edge": edge } as React.CSSProperties) : undefined}
        data-testid="queue-row"
      >
        {edge ? (
          <span
            aria-hidden
            className={cn(
              "absolute inset-y-0 start-0 w-[3px] bg-(--edge)",
              open ? "opacity-100" : "opacity-50",
            )}
          />
        ) : null}
        {children}
      </button>
    </li>
  );
}

/** Rows that wait while the list loads. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 p-3.5" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-2.5">
          <Skeleton className="size-8 shrink-0 rounded-tile" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A case that waits for its answer. */
export function CaseSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-panel p-5" aria-hidden>
      <Skeleton className="h-6 w-2/5" />
      <Skeleton className="h-4 w-3/5" />
      <div className="grid grid-cols-2 gap-4 max-[700px]:grid-cols-1">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

/** The case's card: the head (title, chips, ids) and the body. */
export function CaseCard({
  head,
  children,
  footer,
  onBack,
  backLabel,
  testId,
}: {
  head: React.ReactNode;
  children: React.ReactNode;
  /** The `ActionBar` (sticky at the bottom of the card). */
  footer?: React.ReactNode;
  onBack?: () => void;
  backLabel: string;
  testId?: string;
}) {
  return (
    <article
      className="flex flex-col rounded-xl border border-line-hi bg-panel shadow-md"
      data-testid={testId}
    >
      <header className="flex flex-col gap-2 border-b border-line2 px-5 pt-4 pb-3.5 max-[640px]:px-4">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex w-fit items-center gap-1 border-0 bg-transparent p-0 text-[12.5px] font-bold text-muted hover:text-text min-[901px]:hidden"
            data-testid="case-back"
          >
            <Icon name="arrowLeft" size={14} className="rtl:-scale-x-100" />
            {backLabel}
          </button>
        ) : null}
        {head}
      </header>
      <div className="flex flex-col gap-5 px-5 py-4 max-[640px]:px-4">{children}</div>
      {footer}
    </article>
  );
}

/**
 * The decisions of a case, always in reach: sticks to the bottom of the screen while the case
 * scrolls (above the phone's tab bar).
 */
export function ActionBar({
  children,
  hints,
}: {
  children: React.ReactNode;
  hints?: React.ReactNode;
}) {
  return (
    <div
      className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-line-hi bg-panel/95 px-5 py-3 tl-glass max-[640px]:bottom-16 max-[640px]:px-4"
      data-testid="action-bar"
    >
      {children}
      <span className="flex-1" />
      {hints}
    </div>
  );
}
