"use client";

import { useTranslations } from "next-intl";
import { forwardRef, type ReactNode } from "react";

import { CornerBrackets } from "@/components/brand";
import { Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import { shortcutsFor, type PartId } from "../data";

/**
 * The split view of every moderator queue: the list on the start side, the opened item on the
 * other (desktop); on a phone the list, then the item with a back button.
 */
export function SplitView({
  list,
  detail,
  opened,
  onBack,
  listWidth = "w340",
  testId,
}: {
  list: ReactNode;
  detail: ReactNode;
  opened: boolean;
  onBack: () => void;
  listWidth?: "w300" | "w340" | "w380";
  testId?: string;
}) {
  const t = useTranslations("modSystem.common");
  return (
    <div
      className={cn(
        "grid min-h-[560px] overflow-clip rounded-xl border border-line bg-panel max-[860px]:grid-cols-1",
        listWidth === "w300" && "grid-cols-[300px_minmax(0,1fr)]",
        listWidth === "w340" && "grid-cols-[340px_minmax(0,1fr)]",
        listWidth === "w380" && "grid-cols-[380px_minmax(0,1fr)]",
      )}
      data-testid={testId}
    >
      <div
        className={cn(
          "flex min-w-0 flex-col border-e border-line2 max-[860px]:border-e-0",
          opened && "max-[860px]:hidden",
        )}
      >
        {list}
      </div>
      <div className={cn("flex min-w-0 flex-col", !opened && "max-[860px]:hidden")}>
        {opened ? (
          <button
            type="button"
            onClick={onBack}
            className="hidden h-10 items-center gap-1.5 border-0 border-b border-line2 bg-transparent px-4 text-start text-[13px] font-bold text-text max-[860px]:flex"
          >
            <Icon name="arrowLeft" size={14} className="rtl:rotate-180" />
            {t("back")}
          </button>
        ) : null}
        {detail}
      </div>
    </div>
  );
}

/**
 * The empty right side, in the one empty state of the moderator pages (as on "Réclamations"): the
 * viewfinder corners, a 24 px title, what opens here, the keys of the list.
 */
export function PickHint({ text }: { text: ReactNode }) {
  const t = useTranslations("modSystem.common");
  const keys = useTranslations("modSystem.keys");
  return (
    <div
      className="relative flex min-h-[420px] flex-1 flex-col items-center justify-center gap-4 p-8 text-center"
      data-testid="system-pick"
    >
      <CornerBrackets state="locked" />
      <span className="grid size-12 place-items-center rounded-tile bg-panel2 text-muted">
        <Icon name="arrowLeft" size={22} className="rtl:rotate-180" />
      </span>
      <div>
        <p className="m-0 font-display text-[24px] font-bold tracking-[-0.01em]">
          {t("pickTitle")}
        </p>
        <p className="m-0 mt-1 max-w-[440px] text-[13.5px] leading-normal text-muted">{text}</p>
      </div>
      <ul className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted">
        <li className="inline-flex items-center gap-1.5">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          {keys("move")}
        </li>
        <li className="inline-flex items-center gap-1.5">
          <Kbd>↵</Kbd>
          {keys("open")}
        </li>
      </ul>
    </div>
  );
}

/** A row of a list: a real button, the opened one marked, the keyboard cursor ringed. */
export function ListRow({
  active,
  cursor,
  onClick,
  children,
  testId,
  dimmed,
}: {
  active: boolean;
  cursor: boolean;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
  dimmed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-current={active ? "true" : undefined}
      onClick={onClick}
      ref={(el) => {
        if (cursor && el) el.scrollIntoView({ block: "nearest" });
      }}
      className={cn(
        "relative flex w-full items-start gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
        active ? "bg-panel2" : "hover:bg-panel2/60",
        cursor && !active && "bg-panel2/40",
        dimmed && "opacity-60",
      )}
      data-testid={testId}
      data-cursor={cursor ? "true" : undefined}
    >
      {active || cursor ? (
        <span
          aria-hidden
          className={cn("absolute inset-y-0 start-0 w-[3px]", active ? "bg-red" : "bg-line-hi")}
        />
      ) : null}
      {children}
    </button>
  );
}

/** The search field of a list ("/" puts the cursor in it). */
export const SearchField = forwardRef<
  HTMLInputElement,
  { value: string; onChange: (v: string) => void; placeholder: string; testId?: string }
>(function SearchField({ value, onChange, placeholder, testId }, ref) {
  return (
    <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-input px-2.5 focus-within:border-line-hi">
      <Icon name="search" size={14} className="shrink-0 text-muted" />
      <span className="sr-only">{placeholder}</span>
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-faint"
        data-testid={testId}
      />
      <Kbd className="max-sm:hidden">/</Kbd>
    </label>
  );
});

/** The keys of a part, as <Kbd>, under its list. */
export function ShortcutBar({ part }: { part: PartId }) {
  const t = useTranslations("modSystem.keys");
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-muted max-[860px]:hidden"
      aria-label={t("aria")}
      data-testid="system-keys"
    >
      {shortcutsFor(part).map((s) => (
        <span key={s.action} className="inline-flex items-center gap-1">
          {s.keys.map((k) => (
            <Kbd key={k}>{k === "Enter" ? "↵" : k}</Kbd>
          ))}
          <span className="ms-0.5">{t(s.action)}</span>
        </span>
      ))}
    </div>
  );
}

/** A key hint inside a primary (red) button. */
export const KBD_ON_RED = "ms-1 border-on-red/40 text-on-red max-sm:hidden";

/** The sticky bar at the bottom of an opened item, with its main actions. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center gap-2 border-t border-line2 bg-panel/95 px-4 py-3 backdrop-blur-sm">
      {children}
    </div>
  );
}

/** The head of an opened item: kind label, title, facts on the side. */
export function DetailHead({
  label,
  title,
  aside,
  children,
}: {
  label: ReactNode;
  title: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start gap-3 border-b border-line2 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {label}
        </p>
        <h2 className="m-0 mt-0.5 font-display text-[19px] font-bold tracking-[-0.01em] [overflow-wrap:anywhere]">
          {title}
        </h2>
        {children}
      </div>
      {aside ? <div className="flex shrink-0 flex-wrap items-center gap-2">{aside}</div> : null}
    </div>
  );
}
