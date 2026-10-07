"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode, RefObject } from "react";

import { Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * The list column of a queue (the Messages page's list, in a panel): the part's filters, a filter
 * over the loaded rows (the API has no search here), the rows, a footer. Sticky on a wide screen so
 * the list stays in view while a long case scrolls.
 */
export function QueuePanel({
  label,
  toolbar,
  q,
  onQ,
  inputRef,
  note,
  children,
  footer,
  className,
  testId,
}: {
  label: string;
  toolbar?: ReactNode;
  q: string;
  onQ: (q: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  note?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  testId?: string;
}) {
  const t = useTranslations("modMarket.list");
  return (
    <section
      aria-label={label}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel lg:sticky lg:top-4 lg:max-h-[calc(100dvh-32px)]",
        className,
      )}
      data-testid={testId}
    >
      <div className="flex flex-col gap-2.5 border-b border-line2 px-3.5 pt-3.5 pb-3">
        {toolbar}
        <label className="relative block">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            ref={inputRef}
            type="search"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onQ("");
                e.currentTarget.blur();
              }
            }}
            placeholder={t("filter")}
            aria-label={t("filterAria")}
            className="h-[38px] w-full rounded-md border border-line bg-input ps-9 pe-10 text-[13.5px] text-text outline-none placeholder:text-muted focus:border-line-hi"
            data-testid="queue-filter"
          />
          <Kbd className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 px-1 py-0">
            /
          </Kbd>
        </label>
        {note ? <div className="text-[12px] text-muted">{note}</div> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer}
    </section>
  );
}

/** One row of a queue: the kind's colour on its edge, opened = filled, the keyboard's cursor = ringed. */
export function QueueRow({
  color,
  active,
  cursor,
  onOpen,
  children,
  testId,
}: {
  color: string;
  active: boolean;
  cursor: boolean;
  onOpen: () => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <li className="border-b border-line2 last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? "true" : undefined}
        data-cursor={cursor ? "true" : undefined}
        className={cn(
          "relative block w-full border-0 bg-transparent px-4 py-3 text-start text-text",
          "outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-red",
          active ? "bg-panel2" : "hover:bg-panel2",
          cursor && "outline-2 outline-(--tint)",
        )}
        style={{ "--rc": color } as CSSProperties}
        data-testid={testId}
      >
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-0 start-0 w-[3px] bg-(--rc)",
            active ? "opacity-100" : "opacity-50",
          )}
        />
        {children}
      </button>
    </li>
  );
}

/** A chip-like filter button with its count (the Messages filters). */
export function FilterChip({
  on,
  onClick,
  children,
  count,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: string | null;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
        on
          ? "border-text bg-text text-bg"
          : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
      )}
      data-testid={testId}
    >
      {children}
      {count ? <span className="font-mono text-[10.5px] opacity-70">{count}</span> : null}
    </button>
  );
}
