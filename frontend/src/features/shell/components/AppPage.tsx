"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { FramePart, STILL_PARTS } from "@/components/motion";
import { ThemeToggle } from "@/components/theme";
import { LanguageSwitch } from "@/i18n";
import { cn } from "@/lib/utils";

import { useFrame } from "./AppFrame";
import { Bell } from "./Bell";

export interface AppPageProps {
  /** The page's title (h1). */
  title: string;
  /** Before the title (the new-store page: the store's logo). */
  titleLead?: ReactNode;
  /** Small words next to the title (e.g. the live label of the home). */
  titleExtra?: ReactNode;
  /** The page has its own `h1` (a profile's or a store's name in its hero): the row keeps only the
   * lead, the extra and the controls. `title` still names the page for the browser's tab. */
  titleHidden?: boolean;
  /** The right column (home: "Mes litiges", stores to follow, communities). None = one wide column. */
  aside?: ReactNode;
  /** Width of the main column when there is no right column (Vérifier, a thread: 960px). */
  narrow?: boolean;
  children?: ReactNode;
}

/** The faint page rule beside a column: it fades in and out before the page's top and bottom. */
const RULE =
  "before:pointer-events-none before:absolute before:inset-y-0 before:-start-[18px] before:w-px before:bg-[linear-gradient(180deg,transparent_0,var(--line)_120px,var(--line)_calc(100%-160px),transparent_100%)] max-[1180px]:before:-start-3.5 max-[900px]:before:-start-[9px] max-[640px]:before:hidden";

/** The bottom line of a title row, faded at both ends. */
const ROW_LINE =
  "bg-[linear-gradient(90deg,transparent,var(--line)_12%,var(--line)_88%,transparent)] bg-[length:100%_1px] bg-bottom bg-no-repeat";

/**
 * One app page inside the frame (home-desktop `.hm-main` + `.hm-right`): the title row, the
 * main column (`<main id="main">`, the skip link's target) and, when given, the right column.
 * The language pill, the theme switch and the bell sit at the end of the title row, or at the
 * top of the right column when there is one (as drawn: same height, same line).
 */
export function AppPage({
  title,
  titleLead,
  titleExtra,
  titleHidden,
  aside,
  narrow,
  children,
}: AppPageProps) {
  const t = useTranslations("shell.controls");
  const frame = useFrame();
  const controls = (
    <div className="flex shrink-0 items-center justify-end gap-2.5">
      <LanguageSwitch className="bg-panel" />
      <ThemeToggle label={t("theme")} className="size-10 bg-panel" />
      {frame.account ? (
        <Bell unread={frame.counters?.notifications_unread ?? 0} onChanged={frame.reloadCounters} />
      ) : null}
    </div>
  );

  // The title row and the controls stay still while the page under them changes (parts of the
  // frame for the eye: globals.css ".tl-still").
  const titleRow = (
    <FramePart name={STILL_PARTS.titleBar}>
      <header className="pt-[26px]">
        <div
          className={cn(
            // from 641px the controls keep the top right: a long title row wraps inside its own group
            "flex min-h-10 flex-wrap items-center justify-between gap-4 pb-3.5 min-[641px]:flex-nowrap",
            ROW_LINE,
          )}
        >
          {/* a long extra (the store chip of Ma boutique) goes under the title on a phone */}
          <div
            className={cn(
              "flex min-w-0 flex-wrap gap-x-3 gap-y-2 min-[641px]:flex-1",
              titleLead ? "items-center" : "items-baseline",
            )}
          >
            {titleLead}
            {titleHidden ? null : (
              <h1 className="m-0 font-display text-[24px] font-bold tracking-[-0.02em]">{title}</h1>
            )}
            {titleExtra}
          </div>
          {/* With a right column the controls live on top of it (hidden under 1180px). One named
              copy per page, the one a wide screen shows: between a page with a right column and
              one without, the controls move at once, never fade twice. */}
          {aside ? (
            <div className="shrink-0 min-[1181px]:hidden">{controls}</div>
          ) : (
            <FramePart name={STILL_PARTS.controls}>{controls}</FramePart>
          )}
        </div>
      </header>
    </FramePart>
  );

  if (!aside) {
    return (
      <main id="main" className={cn("relative min-w-0 pb-24", narrow && "max-w-[960px]", RULE)}>
        {titleRow}
        {children}
      </main>
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_336px] gap-9 max-[1180px]:grid-cols-[minmax(0,1fr)]">
      <main
        id="main"
        className={cn(
          "relative min-w-0 pb-24 after:pointer-events-none after:absolute after:inset-y-0 after:-end-[18px] after:w-px after:bg-[linear-gradient(180deg,transparent_0,var(--line)_120px,var(--line)_calc(100%-160px),transparent_100%)] max-[1180px]:after:hidden",
          RULE,
        )}
      >
        {titleRow}
        {children}
      </main>
      <aside className="sticky top-0 box-border flex max-h-svh min-w-0 flex-col gap-4 self-start pt-[26px] max-[1180px]:hidden">
        <FramePart name={STILL_PARTS.controls}>
          <div className={cn("min-h-10 pb-3.5", ROW_LINE)}>{controls}</div>
        </FramePart>
        <div className="-mx-2.5 flex min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--line-hi)_transparent] flex-col gap-4 overflow-x-hidden overflow-y-auto px-2.5 pt-[3px] pb-10 [&>*]:shrink-0">
          {aside}
        </div>
      </aside>
    </div>
  );
}
